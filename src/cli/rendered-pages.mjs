/**
 * rendered-pages.mjs — the config's `rendered` block, as `observe` opens it
 * and as `audit` reads back what `observe` saved (ADR-007). One module, so
 * both agree on which components are named and when a saved one is out of date.
 */

import * as fs from "node:fs"
import { join, resolve } from "node:path"

import { resolvePaths } from "../core/config.mjs"
import { collectFilesSorted, toPosixRelative } from "../core/paths.mjs"
import { hashJson } from "../core/state.mjs"
import { compareStrings, formatList } from "../core/text.mjs"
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

/** Why a named component has nothing to compare, or undefined. */
export const missingContract = ({ id, contract }) =>
  contract ? undefined : `no valid contract has the id "${id}"`

/** The component's own files, hashed: its code and its named stylesheet. */
export function sourceHash(root, contract) {
  const { path, styles } = contract.sources?.code ?? {}
  return hashJson(
    [path, styles].map(file => {
      const absolute = file && join(root, file)
      return absolute && fs.existsSync(absolute)
        ? fs.readFileSync(absolute, "utf8")
        : null
    }),
  )
}

/**
 * The files any page can draw its styles from, hashed by path: every
 * stylesheet under `paths.componentsDir` and `paths.styleRoots`, and the
 * tokens. A stylesheet that one contract names as its own is left to that
 * component's `sourceHash`, so editing it leaves the other pages standing.
 *
 * @returns {Record<string, string>}
 */
export function sharedStyleHashes(config, { root, contracts }) {
  const { componentsDir, styleRoots, tokensFile, ignore } = resolvePaths(config)
  const named = contracts
    .map(({ contract }) => contract.sources?.code?.styles)
    .filter(Boolean)
    .map(file => resolve(root, file))
  const isOwn = file => named.filter(name => name === file).length === 1

  const tokens = tokensFile && resolve(root, tokensFile)
  const under = (dir, suffixes) =>
    collectFilesSorted(resolve(root, dir), suffixes, fs, { root, ignore })
  const files = [
    ...[componentsDir, ...styleRoots]
      .filter(Boolean)
      .flatMap(dir => under(dir, STYLESHEETS))
      .filter(file => !isOwn(file)),
    ...(!tokens || !fs.existsSync(tokens)
      ? []
      : fs.statSync(tokens).isDirectory()
        ? under(tokens, [".json"])
        : [tokens]),
  ]
  return Object.fromEntries(
    files
      .map(file => [
        toPosixRelative(root, file),
        hashJson(fs.readFileSync(file, "utf8")),
      ])
      .sort(([a], [b]) => compareStrings(a, b)),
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

// The shared files added, edited or removed since the snapshot, or undefined.
function changedStyles(saved, now) {
  const changed = [...new Set([...Object.keys(saved), ...Object.keys(now)])]
    .filter(file => saved[file] !== now[file])
    .sort(compareStrings)
  return changed.length > 0
    ? `${some(changed)} changed since it was observed — ${OBSERVE}`
    : undefined
}

// Components by the reason they are out of date, as one line.
function outOfDateLine(outOfDate) {
  const byReason = Map.groupBy(outOfDate, ({ reason }) => reason)
  return [...byReason]
    .map(([reason, all]) => `${some(all.map(({ id }) => id))}: ${reason}`)
    .join("; ")
}

/**
 * What the last `observe` saved for each component the config names now.
 *
 * @param {object} config
 * @param {{root: string, snapshotDir: string, contracts: object[]}} options
 * @returns {{skipped: string|null, outOfDate: string|null, diagnostics: object[], observations: Array<{id: string, reason?: string, variables?: string[], elements?: object[]}>}}
 *   `skipped` says what was not read, for `audit`'s `skipped`: no usable
 *   snapshot, or the pages that could not be read. A component whose code or
 *   styles were edited since is in `outOfDate` instead: the page itself was
 *   fine. Both leave the component an observation with only a `reason`.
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
  const { stylesheets } = snapshot
  const restyled =
    stylesheets &&
    changedStyles(stylesheets, sharedStyleHashes(config, { root, contracts }))
  // Why a saved entry no longer describes the component, or undefined.
  const staleReason = ({ url, selectors, contract }, entry) => {
    if (hashJson([entry.url, entry.selectors]) !== hashJson([url, selectors]))
      return `its page or selectors changed since it was observed — ${OBSERVE}`
    if (entry.sourceHash !== sourceHash(root, contract))
      return `its code changed since it was observed — ${OBSERVE}`
    return restyled
  }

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
    return { id, variables: entry.variables, elements: entry.elements }
  })
  return {
    skipped: unread.length > 0 ? unread.join("; ") : null,
    outOfDate: stale.length > 0 ? outOfDateLine(stale) : null,
    diagnostics: stylesheets
      ? []
      : [
          {
            code: "rendered-snapshot-no-stylesheets",
            file: path,
            message: `an earlier version saved it without the project's stylesheets, so an edit to one is not noticed — ${OBSERVE}`,
          },
        ],
    observations,
  }
}
