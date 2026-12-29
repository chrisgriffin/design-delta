/**
 * scaffold.mjs — `design-delta scaffold <Component>` (roadmap item, split
 * from #217/2026-08-12): draft a `*.contract.json` from a component's props
 * census, rather than requiring hand-authoring from scratch.
 *
 *   design-delta scaffold <Component> [--json] [--config <path>]
 *   design-delta scaffold --uncontracted [--json] [--config <path>]
 *
 * `--uncontracted` (issue #263) drafts a contract for EVERY code component
 * with no contract, instead of hand-driving one invocation per component.
 * The worklist is derived from the same census `coverage/uncontracted-
 * component` uses (`modules/components.mjs`): every confirmed component plus
 * every confirmed-but-unreadable-props file, minus whatever `sources.code.
 * path` an already-loaded contract claims. A per-component refusal (props
 * unreadable, a contract already at the target path) skips only that
 * component — reason on stderr — and never aborts the pass; the run still
 * exits `0` once it completes, including when nothing was uncontracted.
 * `<Component>` and `--uncontracted` are mutually exclusive — the flag
 * derives its own worklist, so a positional name alongside it is a flag
 * error, not a filter.
 *
 * Scope is `id`, `title`, `sources.code.path`, `props`, (#235) `anatomy`, and
 * (#236) `styles`. `sources.design` and `codegen` are omitted entirely, not
 * placeholdered: the active design provider's own model-builder already
 * substitutes a placeholder when `sources.design` is absent, so scaffold
 * doesn't need to guess at it too.
 *
 * Refuses (clear error, no partial file) rather than silently emitting an
 * empty shell whenever the props census could not actually read the
 * component — no TypeScript install, no matching file, an ambiguous name
 * match, or a confirmed component whose props extraction failed.
 *
 * `anatomy` (issue #235) drafts from the SAME file's structural census
 * (`sources/react/jsx.mjs`) once props extraction has already confirmed the
 * component is readable. Unlike props, anatomy is never a refusal reason —
 * a component whose render shape the adapter declines (a `.map()`, a
 * conditional root, …) still gets a props-only contract, exactly like
 * before this issue; scaffold only omits `anatomy` for it, matching how
 * `sources.design`/`codegen` are already omitted rather than guessed. The one
 * decline that still drafts is `divergent-roots` (issue #431): it CARRIES the
 * trees it renders (ADR-002 D5), so `spec/scaffold.mjs`'s
 * `buildScaffoldAnatomyVariants` drafts them as a base anatomy plus
 * `$variants` — omitting there would discard a census, not refuse a guess.
 *
 * `styles` (issue #236) drafts once `anatomy` exists — `styles` keys must
 * name a declared `anatomy` element (schema-enforced), so with no anatomy
 * there is nothing to key a `styles` block off. It reads the component's
 * style file at `<component-basename><conventions.stylesSuffix>` (the same
 * co-location convention this repo's own fixtures use; with several
 * suffixes, the first listed whose file reads), maps each anatomy
 * element to a selector via `modules/styles.mjs`'s OWN
 * `locateElementSelector`/`locateVariantSelector` — the same mapping rule
 * `styles/element-unmapped` enforces, reused rather than reimplemented so a
 * scaffolded contract can never disagree with its own check about what
 * "mapped" means, `isSharedSelector` included: a class two props could own
 * drafts no variant — and drafts each mapped element's `base`/`variants` via
 * `spec/scaffold.mjs`'s pure `draftStyleProps`. Absent `conventions.
 * stylesSuffix`, no style file on disk, or no anatomy element mapping to a
 * selector all mean `styles` is simply omitted — never a refusal reason.
 *
 * A `var(--x)` declaration (issue #261) resolves to a token binding
 * (`{token: "<id>"}`) when its name matches exactly one token in the
 * project's own `tokens.json` census — built once per run via `sources/
 * code.mjs`'s `censusTokens` and `modules/tokens.mjs`'s own
 * `candidateVarNames` (the same hypothesis `tokens/token-untracked` already
 * runs, reused rather than reimplemented for the same "never disagree with
 * the check" reason as the element→selector mapping above). `spec/` may not
 * import `modules/` (`__tests__/layering.test.js`), so this module builds the
 * var-name→token-id(s) lookup and passes it down, the way `resolveDef`
 * already is. No `tokens.json`, a census that fails to parse, or a var
 * matching zero/2+ tokens all still surface as a `_scaffold: {todo: "…"}`
 * note — never a guess, never a refusal reason.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"

import {
  listStylesSuffixes,
  resolveConventions,
  resolvePaths,
  resolveRunConfig,
} from "../../core/config.mjs"
import { componentLookup } from "../../core/component-lookup.mjs"
import { kebabCase } from "../../core/text.mjs"
import {
  buildFileIndex,
  isSharedSelector,
  locateElementSelector,
  locateVariantSelector,
  PROPERTY_DEFS,
  resolveCssFinest,
  styledNodes,
} from "../../modules/styles.mjs"
import { candidateVarNames } from "../../modules/tokens.mjs"
import {
  ANATOMY_VARIANTS_KEY,
  anatomyNodes,
  findContractFiles,
  loadContracts,
  stripCommentKeys,
  validateContract,
} from "../../spec/contracts.mjs"
import {
  buildScaffoldAnatomy,
  buildScaffoldAnatomyVariants,
  buildScaffoldContract,
  draftStyleProps,
} from "../../spec/scaffold.mjs"
import { resolveFramework } from "../../sources/frameworks.mjs"
import { censusTokens } from "../../sources/code.mjs"
import { censusStyles } from "../../sources/styles.mjs"
import { componentTitles } from "../component-titles.mjs"
import { parseCommandFlags } from "../flags.mjs"
import { toPosixRelative } from "../../core/paths.mjs"

/** @public read by a dynamic import in __tests__/skills.test.js */
export const FLAG_SPEC = {
  boolean: ["--json", "--uncontracted"],
  value: [],
  positional: true,
}

// Exported: `impact.mjs` (#237) reuses both the PascalCase check and the
// file-matching convention below rather than re-deriving them, so `impact
// <Component>` and `scaffold <Component>` can never silently disagree about
// what counts as a valid/matching component name.
export const TITLE_PATTERN = /^[A-Z][A-Za-z0-9]*$/

/**
 * Every component file named for the given PascalCase title, in any of the
 * casings component files are written in: `SampleButton` matches
 * `sample-button.tsx`, `SampleButton.tsx`, `sample_button.tsx` and
 * `sampleButton.tsx`, and an `index.tsx` matches by its directory's name
 * (`SampleButton/index.tsx`) unless that directory also holds a file named
for the title, which its `index.tsx` then only re-exports. Matching kebab-case alone missed every
 * PascalCase-named file (issue #131). Returns every match rather than the
 * first, so the caller can refuse an ambiguous name instead of silently
 * picking one.
 *
 * @param {string[]} files absolute paths from `findComponentFiles`
 * @param {string} title PascalCase component name
 * @returns {string[]}
 */
export function matchComponentFiles(files, title) {
  const squash = text => text.toLowerCase().replace(/[-_]/g, "")
  const target = squash(title)
  const matched = files
    .map(file => {
      const parts = file.replace(/\\/g, "/").split("/")
      const own = parts.at(-1).replace(/\.tsx$/, "")
      const isIndex = own === "index" && parts.length > 1
      return {
        file,
        dir: parts.slice(0, -1).join("/"),
        isIndex,
        base: isIndex ? parts.at(-2) : own,
      }
    })
    .filter(entry => squash(entry.base) === target)
  // An `index.tsx` beside a file named for the title is that directory's
  // barrel (`export { Button } from "./button"`), not a second component:
  // the named file is the one (`button/button.tsx` over `button/index.tsx`).
  const namedDirs = new Set(
    matched.filter(entry => !entry.isIndex).map(entry => entry.dir),
  )
  return matched
    .filter(entry => !(entry.isIndex && namedDirs.has(entry.dir)))
    .map(entry => entry.file)
}

/**
 * The files a component name can mean: those named for it, else those that
 * export it, for a part that shares its file (`CardHeader` in `card.tsx`).
 *
 * @param {string} title PascalCase component name
 * @param {{config: object, root: string}} options
 * @returns {string[]} absolute paths
 */
export function filesForComponent(title, { config, root }) {
  const { findComponentFiles, listComponents } = resolveFramework(config)
  const { files } = findComponentFiles(config, { root })
  const named = matchComponentFiles(files, title)
  if (named.length > 0) return named
  const exporting = new Set(
    listComponents(files, { root })
      .exported.filter(({ name }) => name === title)
      .map(({ file }) => file),
  )
  return files.filter(file => exporting.has(toPosixRelative(root, file)))
}

// One selector's `styles` properties (`base`, or one variant's own
// overrides) — `modules/styles.mjs`'s `PROPERTY_DEFS`/`resolveCssFinest` do
// the actual CSS-to-slot resolution; `spec/scaffold.mjs`'s `draftStyleProps`
// classifies each resolved slot into a schema value, a token binding
// (issue #261), or a `_scaffold` todo.
function draftElementStyleProps(declarations, resolveTokenBinding) {
  return draftStyleProps(
    PROPERTY_DEFS,
    def =>
      resolveCssFinest(
        declarations,
        def.finestSlots,
        def.fallbacks,
        def.cssNames,
        def.shorthands,
      ),
    resolveTokenBinding,
  )
}

// The var-name→token-id(s) lookup `spec/scaffold.mjs` needs but may not build
// itself (`spec/` may not import `modules/tokens.mjs` —
// `__tests__/layering.test.js`). Built once per run from the SAME hypothesis
// `tokens/token-untracked` already runs (`candidateVarNames`), so a
// scaffolded binding can never disagree with that check about what
// "accounted for" means. A var can legitimately fold from more than one
// token (#191) — every match is kept, not just the first, so the caller can
// tell "no match" apart from "ambiguous" instead of silently guessing.
//
// @param {{tokens: object[]}} tokenCensus `sources/code.mjs`'s
//   `censusTokens` result — `tokens: []` (whether from a missing/invalid
//   `tokens.json` or a genuinely empty one) means every var resolves to zero
//   matches, the same "still a todo, never a refusal" behavior as before
//   this issue.
// @param {string} cssVarPrefix `conventions.cssVarPrefix`
// @returns {(varName: string) => string[]}
function buildTokenBindingResolver(tokenCensus, cssVarPrefix) {
  const tokenIdsByVarName = new Map()
  for (const token of tokenCensus.tokens) {
    for (const candidate of candidateVarNames(token, cssVarPrefix)) {
      if (!tokenIdsByVarName.has(candidate))
        tokenIdsByVarName.set(candidate, [])
      tokenIdsByVarName.get(candidate).push(token.id)
    }
  }
  return varName => tokenIdsByVarName.get(varName) || []
}

// The resolver above for a project, built once per run (issue #261). A
// missing/invalid `tokens.json` degrades to zero matches for every var, never
// a refusal.
async function tokenBindingResolver(config, root) {
  const { cssVarPrefix } = resolveConventions(config)
  return buildTokenBindingResolver(
    await censusTokens(config, { root }),
    cssVarPrefix,
  )
}

/**
 * Draft `styles` (issue #236) from an already-built anatomy plus the
 * component's own censused style file — see this file's docblock for why
 * the element/variant mapping is `modules/styles.mjs`'s, not reimplemented
 * here.
 *
 * @param {object} anatomy a `buildScaffoldAnatomy` result
 * @param {object} fileIndex `modules/styles.mjs`'s `buildFileIndex` result
 *   for the component's style file
 * @param {object[]} props the component's own prop census — only `enum`
 *   props (`{name, values}`) are drafted as variants; a boolean's class is
 *   looked for only to tell whether an enum shares it
 * @param {(varName: string) => string[]} resolveTokenBinding see
 *   `buildTokenBindingResolver`
 * @returns {{styles: object|null, unmappedCount: number, tokenBindingCount: number}}
 *   `styles` is `null` when no anatomy element drafted any content — omit,
 *   don't guess; `tokenBindingCount` sums every resolved token binding
 *   across every element and variant (issue #261's `--json` count)
 */
function draftStyles(anatomy, fileIndex, props, resolveTokenBinding) {
  const enumProps = props.filter(
    prop => prop.type === "enum" && Array.isArray(prop.values),
  )
  const booleanProps = props.filter(prop => prop.type === "boolean")
  const styles = {}
  let unmappedCount = 0
  let tokenBindingCount = 0

  // Root first, as `runStylesCheck` does — a child's descendant form and a
  // child's variant under the root's modifier both resolve through it. A
  // drafted anatomy always has an object `root` (`buildScaffoldAnatomy`
  // visits it first, and a variant base is one of its results).
  const rootSelector = locateElementSelector(anatomy.root, "root", fileIndex)

  for (const elementName of Object.keys(anatomy).sort()) {
    const node = anatomy[elementName]
    if (!node || typeof node !== "object" || node.type === "instance") continue // delegated elsewhere — same skip `runStylesCheck` applies

    const elementSelector = locateElementSelector(
      node,
      elementName,
      fileIndex,
      { rootSelector },
    )
    if (elementSelector === null) {
      unmappedCount++
      continue
    }

    const locate = when => ({
      when,
      variantSelector: locateVariantSelector(elementSelector, when, fileIndex, {
        isRoot: elementName === "root",
        rootSelector,
      }),
    })
    const located = enumProps
      .flatMap(prop => prop.values.map(value => locate({ [prop.name]: value })))
      .filter(({ variantSelector }) => variantSelector !== null)
    // A boolean's variant is not drafted, but its class is not an enum's own.
    const claims = [
      ...located,
      ...booleanProps.map(prop => locate({ [prop.name]: true })),
    ]
    // An element styled only in a variant has no base to draft: the rule
    // found for it is the variant's, as in `runStylesCheck` (issue #305). A
    // shared variant is drafted for no prop, so its rule stays the base the
    // check reads (#312).
    const ownVariants = located.filter(
      variant => !isSharedSelector(variant, claims),
    )
    const onlyInVariant = ownVariants.some(
      ({ variantSelector }) => variantSelector === elementSelector,
    )

    const variants = []
    for (const variant of ownVariants) {
      // A located selector is one of `bySelector`'s own keys.
      const variantEntry = fileIndex.bySelector.get(variant.variantSelector)
      const {
        props: variantProps,
        todos: variantTodos,
        tokenBindingCount: variantTokenBindingCount,
      } = draftElementStyleProps(variantEntry.declarations, resolveTokenBinding)
      if (Object.keys(variantProps).length === 0 && variantTodos.length === 0)
        continue
      tokenBindingCount += variantTokenBindingCount
      variants.push({
        when: variant.when,
        ...variantProps,
        ...(variantTodos.length > 0
          ? { _scaffold: { todo: variantTodos.join("; ") } }
          : {}),
      })
    }

    const {
      props: base,
      todos,
      tokenBindingCount: baseTokenBindingCount,
    } = draftElementStyleProps(
      onlyInVariant
        ? new Map()
        : fileIndex.bySelector.get(elementSelector).declarations,
      resolveTokenBinding,
    )
    tokenBindingCount += baseTokenBindingCount

    const entry = {}
    if (Object.keys(base).length > 0) entry.base = base
    if (variants.length > 0) entry.variants = variants
    if (todos.length > 0) entry._scaffold = { todo: todos.join("; ") }
    if (Object.keys(entry).length > 0) styles[elementName] = entry
  }

  return {
    styles: Object.keys(styles).length > 0 ? styles : null,
    unmappedCount,
    tokenBindingCount,
  }
}

// Reverses `kebabCase`'s convention well enough to round-trip: capitalizes
// each hyphen-delimited segment of a file's basename. The FALLBACK when the
// census could not resolve the component's real exported name (issue #321) —
// a best-effort inference, not a claim about the component's "real" exported
// name (an acronym like `APIButton` round-trips as `Apibutton`, same
// ambiguity `kebabCase` itself documents).
function titleFromFile(file) {
  const base = file.slice(file.lastIndexOf("/") + 1).replace(/\.tsx$/, "")
  return base
    .split("-")
    .filter(Boolean)
    .map(seg => seg[0].toUpperCase() + seg.slice(1))
    .join("")
}

/**
 * Every id and code path an existing contract file already declares, read
 * from the raw JSON so a contract that fails to load still holds its own
 * (issue #136). Keyed to the project-relative file that declares it; a file
 * that does not parse holds nothing it could be matched on.
 *
 * @param {object} config the project's (unresolved) config
 * @param {string} root project root
 * @returns {{ids: Map<string, string>, contracts: Array<{file: string, contract: object}>}}
 */
function takenByContracts(config, root) {
  const ids = new Map()
  const contracts = []
  for (const fileAbs of findContractFiles(config, { root }).files) {
    const file = toPosixRelative(root, fileAbs)
    let doc
    try {
      doc = JSON.parse(readFileSync(fileAbs, "utf8"))
    } catch {
      continue
    }
    if (typeof doc?.id === "string" && !ids.has(doc.id)) ids.set(doc.id, file)
    contracts.push({ file, contract: doc })
  }
  return { ids, contracts }
}

// The contract file that already claims a component, or undefined. In a file
// that exports several, a title claims the component it chooses. Any contract
// claims the only component of its file, and one with no title every one.
function claimedBy(taken, { file, title }, { absFile, config, root }) {
  const onFile = taken.contracts.filter(
    ({ contract }) => contract?.sources?.code?.path === file,
  )
  const untitled = onFile.find(
    ({ contract }) => typeof contract.title !== "string",
  )
  if (onFile.length === 0 || untitled) return untitled?.file
  const { exported } = resolveFramework(config).listComponents([absFile], {
    root,
    titles: componentTitles([
      ...onFile,
      { contract: { title, sources: { code: { path: file } } } },
    ]),
  })
  if (exported.length < 2) return onFile[0].file
  const { titles } = exported.find(row => row.titles.includes(title))
  return onFile.find(({ contract }) => titles.includes(contract.title))?.file
}

/**
 * Draft and write one component's contract — the part of `scaffold` shared
 * between the single-`<Component>` path and `--uncontracted`'s per-component
 * pass. Never overwrites; returns a refusal reason instead of throwing so
 * `--uncontracted` can skip one component without aborting the rest.
 *
 * @param {object} args
 * @param {string} args.title PascalCase component name (author-given or, for
 *   `--uncontracted`, the census's own `component.name`, falling back to
 *   `titleFromFile` when the census could not resolve one)
 * @param {string} args.absFile absolute path to the component's `.tsx` file
 * @param {{file: string, props: object[], name?: string}} args.component the
 *   confirmed props census entry for this file
 * @param {object} args.config the project's (unresolved) config
 * @param {string} args.root project root
 * @param {(varName: string) => string[]} args.resolveTokenBinding see
 *   `buildTokenBindingResolver`
 * @param {{ids: Map<string, string>, contracts: object[]}} args.taken
 *   see `takenByContracts`; a written contract is added to it
 * @returns {{ok: true, record: object, contract: object, textLine: string}|{ok: false, reason: string}}
 */
function draftContractForComponent({
  title,
  absFile,
  component: censused,
  config,
  root,
  resolveTokenBinding,
  taken,
}) {
  // A `_` key in a contract is a comment, so a prop named that way (`__size`)
  // cannot be declared, bound or counted.
  const component = {
    ...censused,
    props: censused.props.filter(prop => !prop.name.startsWith("_")),
  }
  const id = kebabCase(title)
  const { contractsDir } = resolvePaths(config)
  const { contractSuffix } = resolveConventions(config)
  const { extractJsxComponent } = resolveFramework(config)
  const outputAbs = resolve(root, contractsDir, `${id}${contractSuffix}`)
  const outputRel = toPosixRelative(root, outputAbs)

  const alreadyExists = {
    ok: false,
    reason: `${outputRel} already exists — remove it first, scaffold never overwrites`,
  }
  if (existsSync(outputAbs)) return alreadyExists
  // Anywhere under the contracts directory, not only at the output path: a
  // second contract with the same id or component is `duplicate-contract-id`
  // or two contracts for one component (issue #136).
  if (taken.ids.has(id)) {
    return {
      ok: false,
      reason: `id "${id}" is already declared by ${taken.ids.get(id)} — scaffold never writes a second contract for it`,
    }
  }
  const owner = claimedBy(
    taken,
    { file: component.file, title },
    { absFile, config, root },
  )
  if (owner) {
    return {
      ok: false,
      reason: `${component.file} is already claimed by ${owner} — scaffold never writes a second contract for it`,
    }
  }

  // Anatomy is never a refusal reason (see the module docblock) — a declined
  // or unreadable structural census just means `anatomy` is omitted, exactly
  // like `sources.design`/`codegen` already are. The ONE decline that still
  // drafts is a component carrying its candidate trees (`divergent-roots`,
  // ADR-002 D5): those are a variant-keyed anatomy, so omitting would discard
  // what the census read rather than refuse to guess (issue #431).
  const jsxResult = extractJsxComponent(absFile, {
    label: component.file,
    root,
    title,
  })
  const jsxComponent = jsxResult.ok ? jsxResult.component : null
  const propNames = new Set(component.props.map(prop => prop.name))
  const anatomy =
    jsxComponent?.resolvable === true
      ? buildScaffoldAnatomy(jsxComponent.root, propNames)
      : buildScaffoldAnatomyVariants(jsxComponent?.branches, propNames)
  const anatomyPartial = jsxComponent?.partial === true
  // `$variants` sits in the same map as the nodes but is NOT one (ADR-002 D2),
  // and a drafted `_scaffold` note sits beside them but is not one either, so
  // everything reading the map as a list of elements — the styles pass, the
  // reported node and variant counts — reads the anatomy as the loader will
  // (`stripCommentKeys`, then `anatomyNodes`) rather than a second definition
  // of "which keys are nodes".
  const loadedAnatomy = anatomy ? stripCommentKeys(anatomy) : null
  const anatomyNodeMap = loadedAnatomy ? anatomyNodes(loadedAnatomy) : null
  const anatomyVariants = loadedAnatomy?.[ANATOMY_VARIANTS_KEY]

  // Styles (issue #236) — see the module docblock. Never a refusal reason,
  // same as anatomy: no configured suffix, no style file on disk, or no
  // anatomy to key off all just mean `styles` is omitted.
  let stylesPath
  let styles = null
  let styleUnmappedCount = 0
  let styleTokenBindingCount = 0
  // The first suffix, in the listed order, whose file censuses (#223): a
  // directory or an unreadable file on one suffix falls through to the next.
  const styleBase = absFile.replace(/\.tsx$/, "")
  let fileCensus = null
  for (const suffix of listStylesSuffixes(config)) {
    const styleCensus = censusStyles([styleBase + suffix], { root })
    if (styleCensus.files.length === 1) {
      fileCensus = styleCensus.files[0]
      break
    }
  }
  if (fileCensus) {
    stylesPath = fileCensus.file
    if (anatomyNodeMap) {
      // The same node set the styles check compares (base plus every
      // variant-only node), or a node only one branch renders is drafted no
      // styles and the scaffolded contract fails its own first audit.
      const drafted = draftStyles(
        Object.fromEntries(styledNodes(loadedAnatomy)),
        buildFileIndex(fileCensus),
        component.props,
        resolveTokenBinding,
      )
      styles = drafted.styles
      styleUnmappedCount = drafted.unmappedCount
      styleTokenBindingCount = drafted.tokenBindingCount
    }
  }

  const contract = buildScaffoldContract({
    title,
    id,
    codePath: component.file,
    props: component.props,
    anatomy,
    stylesPath,
    styles,
  })

  // The loader's own checks, so scaffold never writes what the next
  // `contracts` run would refuse (issue #136).
  const validation = validateContract(contract, { file: outputRel })
  if (!validation.ok) {
    return {
      ok: false,
      reason: `the drafted contract does not validate, so nothing was written: ${validation.diagnostics.map(diag => diag.message).join("; ")}`,
    }
  }

  mkdirSync(dirname(outputAbs), { recursive: true })
  try {
    // `wx`: a file that appeared since the check above is never overwritten.
    writeFileSync(outputAbs, `${JSON.stringify(contract, null, 2)}\n`, {
      flag: "wx",
    })
  } catch (err) {
    if (err.code === "EEXIST") return alreadyExists
    throw err
  }
  taken.ids.set(id, outputRel)
  taken.contracts.push({ file: outputRel, contract })
  const anatomyNodeCount = anatomyNodeMap
    ? Object.keys(anatomyNodeMap).length
    : 0
  // A `_scaffold` note beside the variants is already gone from
  // `loadedAnatomy`, the same way the loader strips it out of the contract.
  const anatomyVariantCount = anatomyVariants
    ? Object.keys(anatomyVariants).length
    : 0
  const styleElementCount = styles ? Object.keys(styles).length : 0

  const anatomySuffix = anatomy
    ? `, ${anatomyNodeCount} anatomy node(s)${anatomyVariantCount > 0 ? ` + ${anatomyVariantCount} variant(s)` : ""}${anatomyPartial ? " (partial — some positions marked _scaffold for review)" : ""}`
    : ""
  const stylesSuffixMsg = stylesPath
    ? `, ${styleElementCount} style element(s)${styleUnmappedCount > 0 ? ` (${styleUnmappedCount} unmapped)` : ""} from ${stylesPath}`
    : ""

  return {
    ok: true,
    record: {
      command: "scaffold",
      id,
      title,
      file: component.file,
      output: outputRel,
      propCount: component.props.length,
      anatomyNodeCount,
      anatomyVariantCount,
      anatomyPartial,
      stylesFile: stylesPath,
      styleElementCount,
      styleUnmappedCount,
      styleTokenBindingCount,
    },
    contract,
    textLine: `wrote ${outputRel} (${component.props.length} prop(s)${anatomySuffix}${stylesSuffixMsg} from ${component.file})`,
  }
}

/**
 * Every exported component no contract chooses, under the title its contract
 * would get. An unnamed default export takes its file's name.
 *
 * @param {{config: object, root: string}} options
 * @returns {{skipped?: string, files: string[], exported: object[], uncontracted: Array<{file: string, title: string}>}}
 *   `skipped` says why nothing could be listed; `files` are absolute paths
 */
export function listUncontracted({ config, root }) {
  const { findComponentFiles, listComponents } = resolveFramework(config)
  const { files } = findComponentFiles(config, { root })
  const { contracts } = loadContracts(config, { root })
  const { skipped, exported } = listComponents(files, {
    root,
    titles: componentTitles(contracts),
  })
  const uncontracted = exported
    .filter(({ titles }) => titles.length === 0)
    .map(({ file, name }) => ({ file, title: name || titleFromFile(file) }))
  return { skipped, files, exported, uncontracted }
}

/**
 * Draft a contract for every component in a `listUncontracted` worklist —
 * the pass `scaffold --uncontracted` and `init` share. One component's
 * refusal never stops the rest.
 *
 * @param {{files: string[], uncontracted: Array<{file: string, title: string}>}} worklist
 * @param {{config: object, root: string, bus: object}} options
 * @returns {Promise<{skipped?: string, drafted: object[], refused: Array<{file: string, title: string, reason: string, unreadable?: boolean}>}>}
 *   `drafted` holds each `draftContractForComponent` success
 */
export async function draftUncontracted(
  { files, uncontracted },
  { config, root, bus },
) {
  const { extractComponents } = resolveFramework(config)
  const census = extractComponents(files, {
    root,
    onProgress: bus,
    titles: componentTitles(
      uncontracted.map(({ file, title }) => ({
        contract: { title, sources: { code: { path: file } } },
      })),
    ),
  })
  const drafted = []
  const refused = []
  if (census.skipped)
    return {
      skipped: census.diagnostics[0]?.message || "components census skipped",
      drafted,
      refused,
    }

  const resolveTokenBinding = await tokenBindingResolver(config, root)
  const componentFor = componentLookup(census.components)
  const diagnosticsByFile = new Map(
    census.diagnostics.filter(diag => diag.file).map(diag => [diag.file, diag]),
  )
  const fileByLabel = new Map(
    files.map(file => [toPosixRelative(root, file), file]),
  )
  const taken = takenByContracts(config, root)

  for (const { file, title } of uncontracted) {
    const component = componentFor({ title, sources: { code: { path: file } } })
    if (!component) {
      const reason = diagnosticsByFile.get(file)?.message || "extraction failed"
      refused.push({ file, title, reason, unreadable: true })
      continue
    }
    const result = draftContractForComponent({
      title,
      absFile: fileByLabel.get(file),
      component,
      config,
      root,
      resolveTokenBinding,
      taken,
    })
    if (result.ok) drafted.push(result)
    else refused.push({ file, title, reason: result.reason })
  }
  return { drafted, refused }
}

/**
 * `scaffold --uncontracted` — draft a contract for every code component with
 * no contract, deriving the worklist from the same census `coverage/
 * uncontracted-component` uses (issue #263, module docblock).
 *
 * @param {{opts: object, config: object, root: string, io: object, bus: object}} args
 * @returns {Promise<number>}
 */
async function runScaffoldUncontracted({ opts, config, root, io, bus }) {
  const worklist = listUncontracted({ config, root })
  const { skipped, drafted, refused } = await draftUncontracted(worklist, {
    config,
    root,
    bus,
  })
  if (skipped) {
    io.stderr.write(`design-delta scaffold: ${skipped}\n`)
    return 1
  }
  for (const { file, title, reason, unreadable } of refused)
    io.stderr.write(
      unreadable
        ? `design-delta scaffold: skipping "${title}" in "${file}" — its props could not be read (${reason})\n`
        : `design-delta scaffold: skipping "${title}" — ${reason}\n`,
    )

  // Keyed on the worklist, not on what was written: a pass where every
  // uncontracted component was skipped still has uncontracted components, and
  // claiming otherwise on stdout would be the absent-signal failure
  // `coverage/uncontracted-component` exists to prevent. The skips are on
  // stderr; stdout stays silent about them.
  if (opts.json)
    io.stdout.write(
      `${JSON.stringify(
        drafted.map(({ record }) => record),
        null,
        2,
      )}\n`,
    )
  else if (worklist.uncontracted.length === 0)
    io.stdout.write("no uncontracted components found\n")
  else for (const { textLine } of drafted) io.stdout.write(`${textLine}\n`)

  return 0
}

/**
 * Run the `scaffold` subcommand. Returns the exit code; never calls
 * `process.exit` (matches every other subcommand — see `main.mjs`).
 *
 * @param {string[]} cmdArgv this subcommand's own argv (globals already removed)
 * @param {{globalOpts: object, io: {stdout: object, stderr: object}, bus: object}} ctx
 * @returns {Promise<number>}
 */
export async function runScaffold(cmdArgv, ctx) {
  const { io, globalOpts = {}, bus } = ctx
  const opts = parseCommandFlags("scaffold", cmdArgv, FLAG_SPEC, io.stderr)
  if (!opts) return 1

  if (opts.uncontracted) {
    if (opts.positional.length !== 0) {
      io.stderr.write(
        `design-delta scaffold: --uncontracted takes no <Component> argument\n`,
      )
      return 1
    }
  } else if (opts.positional.length !== 1) {
    io.stderr.write(
      `design-delta scaffold: expected exactly one <Component> argument, got ${opts.positional.length}\n`,
    )
    return 1
  }

  const { config, root, error } = resolveRunConfig(globalOpts.config)
  if (error) {
    io.stderr.write(`design-delta scaffold: ${error}\n`)
    return 1
  }

  if (opts.uncontracted)
    return await runScaffoldUncontracted({ opts, config, root, io, bus })

  const title = opts.positional[0]
  if (!TITLE_PATTERN.test(title)) {
    io.stderr.write(
      `design-delta scaffold: "${title}" is not PascalCase (expected e.g. "SampleButton")\n`,
    )
    return 1
  }

  const { extractComponents } = resolveFramework(config)
  const matches = filesForComponent(title, { config, root })

  if (matches.length === 0) {
    io.stderr.write(
      `design-delta scaffold: no component file matches "${title}", and none exports it, under the configured componentsDir\n`,
    )
    return 1
  }
  if (matches.length > 1) {
    io.stderr.write(
      `design-delta scaffold: "${title}" matches more than one file, refusing to guess:\n`,
    )
    for (const match of matches) io.stderr.write(`  ${match}\n`)
    return 1
  }

  // The title chooses the component, so a file exporting `CardHeader` before
  // `Card` drafts Card's API under Card's title (issue #131).
  const census = extractComponents(matches, {
    root,
    onProgress: bus,
    titles: new Map([[toPosixRelative(root, matches[0]), title]]),
  })
  if (census.skipped) {
    io.stderr.write(
      `design-delta scaffold: ${census.diagnostics[0]?.message || "components census skipped"}\n`,
    )
    return 1
  }
  if (census.components.length === 0) {
    io.stderr.write(
      `design-delta scaffold: "${title}"'s props could not be read (${census.diagnostics[0]?.message || "extraction failed"}) — refusing to write a partial contract\n`,
    )
    return 1
  }

  const result = draftContractForComponent({
    title,
    absFile: matches[0],
    component: census.components[0],
    config,
    root,
    resolveTokenBinding: await tokenBindingResolver(config, root),
    taken: takenByContracts(config, root),
  })
  if (!result.ok) {
    io.stderr.write(`design-delta scaffold: ${result.reason}\n`)
    return 1
  }

  if (opts.json) io.stdout.write(`${JSON.stringify(result.record, null, 2)}\n`)
  else io.stdout.write(`${result.textLine}\n`)

  return 0
}
