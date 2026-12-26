/**
 * rendered-pages.mjs — the config's `rendered` block, as `observe` opens it
 * and as `audit` reads back what `observe` saved (ADR-007). One module, so
 * both agree on which components are named and when a saved one is out of date.
 */

import * as nodeFs from "node:fs"
import { dirname, join, resolve } from "node:path"

import { resolvePaths } from "../core/config.mjs"
import { collectFilesSorted, toPosixRelative } from "../core/paths.mjs"
import { hashJson } from "../core/state.mjs"
import { compareStrings, formatList } from "../core/text.mjs"
import { createImportResolver, importsIn } from "../sources/imports.mjs"
import {
  RENDERED_FILE,
  validateRenderedStyles,
} from "../sources/rendered/snapshot.mjs"
import { readDesignSnapshot } from "./design-snapshot.mjs"

const OBSERVE = "run `design-delta observe`"

// Every language a stylesheet is written in: this only asks whether the file
// changed, so nothing here has to parse it.
const STYLESHEETS = [".css", ".scss", ".sass", ".less", ".styl"]

// `_` keys are comments, as everywhere in the config.
const named = block =>
  Object.entries(block)
    .filter(([key]) => !key.startsWith("_"))
    .sort(([a], [b]) => compareStrings(a, b))

/**
 * The components the config names, sorted by id, each with its contract when
 * one is loaded.
 *
 * @returns {Array<{id: string, url: string, selectors: Record<string, string>, contract?: object}>}
 */
export function renderedTargets(config, contracts) {
  const byId = new Map(contracts.map(({ id, contract }) => [id, contract]))
  return named(config.rendered.components).map(([id, { url, elements }]) => ({
    id,
    url,
    selectors: Object.fromEntries(named(elements)),
    contract: byId.get(id),
  }))
}

/** The attributes that turn the pages' dark theme on, when there is one. */
export const darkTheme = config =>
  config.rendered.dark && Object.fromEntries(named(config.rendered.dark))

/** Why a named component has nothing to compare, or undefined. */
export const missingContract = ({ id, contract }) =>
  contract ? undefined : `no valid contract has the id "${id}"`

// A file's text, or null when it is missing or cannot be read: the census
// that reads it for the audit reports why.
export const textOf = (fs, file) => {
  try {
    return fs.readFileSync(file, "utf8")
  } catch {
    return null
  }
}

/** The component's own files, hashed: its code and its named stylesheet. */
export function sourceHash(root, contract, fs = nodeFs) {
  const { path, styles } = contract.sources?.code ?? {}
  return hashJson(
    [path, styles].map(file => (file ? textOf(fs, join(root, file)) : null)),
  )
}

// What a component's styles can come from: not an image or a font it imports.
const STYLES_COME_FROM = /\.(?:[cm]?[jt]sx?|json|css|scss|sass|less|styl)$/

// `import "./theme"`, which names nothing it takes.
const BARE_IMPORT = /^[ \t]*import\s*["']([^"']+)["']/gm

// `import { type A, type B } from`, which takes nothing that runs.
const TYPES_ONLY =
  /^[ \t]*(?:import|export)\s*\{\s*type\s[^,}]*(?:,\s*type\s[^,}]*)*,?\s*\}/

/**
 * The project files each component's code imports, directly or through one
 * another, and each one's hash. A package's files are not the project's, an
 * import of types alone takes no style, and what `held` names is hashed
 * already.
 *
 * @param {string} root
 * @param {Array<{id: string, contract?: object}>} targets
 * @param {Record<string, string>} held `sharedStyleHashes`'s answer
 * @returns {{imported: Record<string, string>, importsOf: Map<string, string[]>}}
 *   `importsOf` is keyed by component id; every path is from the root, sorted
 */
export function importedFiles(root, targets, held) {
  const resolvers = new Map()
  const texts = new Map()
  const direct = new Map()
  const read = file => {
    if (!texts.has(file)) texts.set(file, textOf(nodeFs, join(root, file)))
    return texts.get(file)
  }
  const importsOfFile = file => {
    const text = read(file) ?? ""
    const from = join(root, file)
    const dir = dirname(from)
    if (!resolvers.has(dir))
      resolvers.set(dir, createImportResolver(dir, nodeFs, root))
    return [
      ...importsIn(text)
        .filter(({ index }) => !TYPES_ONLY.test(text.slice(index)))
        .map(({ specifier }) => specifier),
      ...[...text.matchAll(BARE_IMPORT)].map(match => match[1]),
    ]
      .map(specifier => resolvers.get(dir)(from, specifier))
      .filter(path => path && STYLES_COME_FROM.test(path))
      .map(path => toPosixRelative(root, path))
      .filter(path => !path.includes("node_modules/"))
  }

  const importsOf = new Map()
  for (const { id, contract } of targets) {
    const { path, styles } = contract?.sources?.code ?? {}
    // A set takes in what is added while it is walked.
    const reached = new Set(path ? [path] : [])
    for (const file of reached) {
      if (!direct.has(file)) direct.set(file, importsOfFile(file))
      for (const next of direct.get(file)) reached.add(next)
    }
    importsOf.set(
      id,
      [...reached]
        .filter(
          file =>
            file !== path && file !== styles && !Object.hasOwn(held, file),
        )
        .sort(compareStrings),
    )
  }
  const files = [...new Set([...importsOf.values()].flat())]
  return {
    imported: Object.fromEntries(
      files.sort(compareStrings).map(file => [file, hashJson(read(file))]),
    ),
    importsOf,
  }
}

/**
 * The files any page can draw its styles from, hashed by path: every
 * stylesheet under `paths.componentsDir` and `paths.styleRoots`, and the
 * tokens. A stylesheet that one component with a page names as its own is left
 * to that component's `sourceHash`, so editing it leaves the others standing.
 * A folder or a file that cannot be read is left out and reported in
 * `diagnostics`, worded as the style census words it so `audit` says it once.
 * `fs` is injectable, as `collectFilesSorted`'s is.
 *
 * @returns {Record<string, string>}
 */
export function sharedStyleHashes(
  config,
  { root, contracts, diagnostics, fs = nodeFs },
) {
  const { componentsDir, styleRoots, tokensFile, ignore } = resolvePaths(config)
  const named = contracts
    .filter(({ id }) => Object.hasOwn(config.rendered.components, id))
    .map(({ contract }) => contract.sources?.code?.styles)
    .filter(Boolean)
    .map(file => resolve(root, file))
  const isOwn = file => named.filter(name => name === file).length === 1

  const tokens = tokensFile && resolve(root, tokensFile)
  const under = (dir, suffixes, key) =>
    collectFilesSorted(resolve(root, dir), suffixes, fs, {
      root,
      ignore,
      key,
      diagnostics,
    })
  const files = [
    ...[
      [componentsDir, "paths.componentsDir"],
      ...styleRoots.map(dir => [dir, "paths.styleRoots"]),
    ]
      .filter(([dir]) => Boolean(dir))
      .flatMap(([dir, key]) =>
        under(dir, STYLESHEETS, key)
          .filter(file => !isOwn(file))
          .map(file => [file, key]),
      ),
    ...(!tokens || !fs.existsSync(tokens)
      ? []
      : fs.statSync(tokens).isDirectory()
        ? under(tokens, [".json"], "paths.tokensFile")
        : [tokens]
    ).map(file => [file, "paths.tokensFile"]),
  ]
  const read = ([file, key]) => {
    const label = toPosixRelative(root, file)
    try {
      return [[label, hashJson(fs.readFileSync(file, "utf8"))]]
    } catch (err) {
      diagnostics.push({
        code: "read-error",
        file: label,
        key,
        message: `could not read ${label} (under ${key}): ${err.message}`,
      })
      return []
    }
  }
  return Object.fromEntries(
    files.flatMap(read).sort(([a], [b]) => compareStrings(a, b)),
  )
}

const NAMED_AT_MOST = 3

// "a, b and c", or "a, b, c and 4 more" past the first few.
const some = items =>
  formatList(
    items.length > NAMED_AT_MOST
      ? [
          ...items.slice(0, NAMED_AT_MOST),
          `${items.length - NAMED_AT_MOST} more`,
        ]
      : items,
  )

// The files added, edited or removed since the snapshot.
const changedFiles = (saved, now) =>
  [...new Set([...Object.keys(saved), ...Object.keys(now)])].filter(
    file => saved[file] !== now[file],
  )

// Components by the reason they are out of date, as one line.
function outOfDateLine(outOfDate) {
  const byReason = Map.groupBy(outOfDate, ({ reason }) => reason)
  return [...byReason]
    .map(([reason, all]) => `${some(all.map(({ id }) => id))}: ${reason}`)
    .join("; ")
}

/**
 * Every contracted component's own files, hashed. `used` is read from the
 * whole page's CSS, which a utility class in any of them can add to, so an
 * edit to any one makes every saved `used` out of date.
 */
export function pagesHash(root, contracts) {
  return hashJson(
    contracts
      .filter(({ contract }) => contract)
      .map(({ id, contract }) => [String(id), sourceHash(root, contract)])
      .sort(([a], [b]) => compareStrings(a, b)),
  )
}

/**
 * What a snapshot an earlier version saved leaves out, as diagnostics.
 *
 * @param {{stylesheets?: object, imported?: object, interactions?: string[], components: object[]}} snapshot
 * @param {string} file the snapshot's path
 * @returns {Array<{code: string, file: string, message: string}>}
 */
function olderSnapshot(snapshot, file) {
  const { stylesheets, imported, interactions, components } = snapshot
  const older = (code, what) => ({
    code,
    file,
    message: `an earlier version saved it ${what} — ${OBSERVE}`,
  })
  return [
    ...(stylesheets
      ? []
      : [
          older(
            "rendered-snapshot-no-stylesheets",
            "without the project's stylesheets, so an edit to one is not noticed",
          ),
        ]),
    ...(imported
      ? []
      : [
          older(
            "rendered-snapshot-no-imports",
            "without the files each component's code imports, so an edit to one is not noticed",
          ),
        ]),
    ...(components.some(({ elements, states }) => elements && !states)
      ? [
          older(
            "rendered-snapshot-no-states",
            "at rest only, so no other state is checked",
          ),
        ]
      : interactions
        ? []
        : [
            older(
              "rendered-snapshot-fewer-states",
              "before it read pages pressed, checked and disabled, so those are not checked",
            ),
          ]),
    ...(components.some(({ elements, narrow }) => elements && !narrow)
      ? [
          older(
            "rendered-snapshot-no-narrow",
            "without the page at a phone's width, so a style a breakpoint changes can read as another token's",
          ),
        ]
      : []),
  ]
}

/**
 * What the last `observe` saved for each component the config names now.
 *
 * @param {object} config
 * @param {{root: string, snapshotDir: string, contracts: object[]}} options
 * @returns {{skipped: string|null, outOfDate: string|null, diagnostics: object[], observations: Array<{id: string, reason?: string, variables?: string[], used?: string[], elements?: object[], narrow?: object, states?: object[], interactions?: string[]}>}}
 *   `skipped` says what was not read, for `audit`'s `skipped`: no usable
 *   snapshot, or the pages that could not be read. A component whose code or
 *   styles were edited since is in `outOfDate` instead: the page itself was
 *   fine. Both leave the component an observation with only a `reason`.
 *   An edit to another component's files, or to one it imports, drops only
 *   `used`, which is the page's; the component's own styles still stand.
 */
export function readObservations(config, { root, snapshotDir, contracts }) {
  const targets = renderedTargets(config, contracts)
  const path = join(snapshotDir, RENDERED_FILE)
  const { snapshot, reason } = readDesignSnapshot(
    join(root, path),
    validateRenderedStyles,
  )
  if (!snapshot) {
    const why = `${reason ?? `no ${path}`} — ${OBSERVE}`
    return {
      skipped: why,
      outOfDate: null,
      diagnostics: [],
      observations: targets.map(({ id }) => ({ id, reason: why })),
    }
  }

  const saved = new Map(snapshot.components.map(entry => [entry.id, entry]))
  // An earlier version read a page at rest, on hover and on focus.
  const {
    stylesheets,
    imported = {},
    interactions = ["hover", "focus"],
  } = snapshot
  const unreadable = []
  const restyled = stylesheets
    ? changedFiles(
        stylesheets,
        sharedStyleHashes(config, { root, contracts, diagnostics: unreadable }),
      )
    : []
  const edited = Object.keys(imported).filter(
    file => imported[file] !== hashJson(textOf(nodeFs, join(root, file))),
  )
  const rethemed =
    hashJson([snapshot.dark]) === hashJson([darkTheme(config)])
      ? undefined
      : `\`rendered.dark\` changed since it was observed — ${OBSERVE}`
  // Why a saved entry no longer describes the component, or undefined.
  const staleReason = ({ url, selectors, contract }, entry) => {
    if (hashJson([entry.url, entry.selectors]) !== hashJson([url, selectors]))
      return `its page or selectors changed since it was observed — ${OBSERVE}`
    if (entry.sourceHash !== sourceHash(root, contract))
      return `its code changed since it was observed — ${OBSERVE}`
    if (rethemed) return rethemed
    const changed = [
      ...restyled,
      ...edited.filter(file => entry.imports.includes(file)),
    ].sort(compareStrings)
    return changed.length > 0
      ? `${some(changed)} changed since it was observed — ${OBSERVE}`
      : undefined
  }

  const pages = pagesHash(root, contracts)
  const unread = []
  const stale = []
  const observations = targets.map(target => {
    const { id } = target
    const entry = saved.get(id)
    const failed =
      missingContract(target) ??
      (entry ? entry.reason : `it was never observed — ${OBSERVE}`)
    if (failed) {
      unread.push(`${id}: ${failed}`)
      return { id, reason: failed }
    }
    const reason = staleReason(target, entry)
    if (reason) {
      stale.push({ id, reason })
      return { id, reason }
    }
    const { variables, used, usedHash, elements, narrow, states } = entry
    return {
      id,
      variables,
      ...(used && usedHash === pages && edited.length === 0 ? { used } : {}),
      elements,
      narrow,
      states,
      interactions,
    }
  })
  return {
    skipped: unread.length > 0 ? unread.join("; ") : null,
    outOfDate: stale.length > 0 ? outOfDateLine(stale) : null,
    diagnostics: [...unreadable, ...olderSnapshot(snapshot, path)],
    observations,
  }
}

/**
 * The custom properties the observed pages use: the ones their CSS reads, and
 * the ones that move an observed style, which a value set by script may do
 * with no rule to read. A component whose saved page is out of date has only a
 * `reason`, so it proves nothing.
 *
 * @param {Array<{used?: string[], elements?: object[], states?: object[]}>} observations
 *   `readObservations`'s
 * @returns {Set<string>}
 */
export function variablesOnPages(observations) {
  return new Set(
    observations.flatMap(({ used = [], elements = [], states = [] }) => [
      ...used,
      ...[{ elements }, ...states]
        .flatMap(seen => seen.elements ?? [])
        .flatMap(({ styles }) => styles.flatMap(s => s.follows)),
    ]),
  )
}
