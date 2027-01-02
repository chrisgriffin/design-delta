/**
 * extract.mjs — the code-side prop/API census (ADR-001 D10/D13, Phase 1,
 * issue #98): reads each component's exported props type directly off the
 * **TypeScript compiler API**, per `docs/spikes/prop-extraction.md`.
 *
 * That spike ran `react-docgen-typescript` against a real design system and
 * rejected it: it silently drops `children` even when declared first-party,
 * which would turn the very first contract that carries a `children` prop
 * into a false finding — disqualifying for a checker whose acceptance gate is
 * *zero* false findings. This module exists to control that one behavior
 * (and the two adjacent ones the spike also measured — enum values leaking
 * `undefined`, and first-party/`node_modules` intersection-arm filtering)
 * directly, rather than adapting someone else's undocumented heuristics.
 *
 * `typescript` is loaded LAZILY, via `createRequire` at call time, never as a
 * top-level import — it is an OPTIONAL peer dependency (same reasoning v1
 * had for the same lazy-load: importing the compiler eagerly crashed under
 * jsdom), so a consumer who never runs the components check does not need it
 * installed. A missing/unresolvable module NEVER throws: it degrades to
 * `{ok: false, …, diagnostics}` with a clear "install typescript" message,
 * the same honest-degradation rule `sources/code.mjs` and `spec/contracts.mjs`
 * both follow.
 *
 * THE INTERSECTION WALK (the spike's central finding): a component's props
 * type is commonly `{…local…} & OtherFirstPartyProps & ButtonHTMLAttributes<…>`.
 * Rather than resolving the whole type and asking the checker to flatten it
 * (which collapses to `any` — and therefore to ZERO properties — the moment
 * any arm references an unresolvable module, e.g. an uninstalled `react`),
 * this module walks the INTERSECTION'S OWN TYPE NODES itself:
 *
 *   - a `{ … }` type literal is always first-party — its members come
 *     straight from the AST, independent of any other arm's resolvability;
 *   - a named arm (`OtherFirstPartyProps`, `HTMLAttributes<…>`) is resolved
 *     via the checker to its declaration(s), and is walked ONLY when that
 *     declaration's own source file does not contain `node_modules` — the
 *     spike's explicit call: "decide first-party by the declaration's source
 *     file path, not a heuristic";
 *   - an arm that cannot be resolved at all (an uninstalled peer) is treated
 *     the same as a `node_modules` exclusion: nothing about it is known, so
 *     nothing about it is asserted. This is what keeps a missing `react`
 *     install from collapsing the WHOLE props type to zero properties, the
 *     failure mode the checker-based approach above would hit.
 *
 * `children` therefore falls out for free the moment it is declared in a
 * first-party arm: it is just another member of a type-literal or interface
 * this module already walks, never a name filtered out by convention.
 *
 * Determinism (the working-method gate, ADR-001): components are sorted by
 * file, each component's props sorted by name, and directory walks sort
 * their entries before recursing — no wall clock, no randomness, and nothing
 * here depends on filesystem or Map iteration order.
 *
 * `sources/` may import `core/` + node builtins + external packages and
 * NOTHING else internal (`__tests__/layering.test.js` enforces this) — never
 * `spec/`, `modules/`, or `src/lib/` (v1).
 */

import { existsSync, readdirSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, isAbsolute, join } from "node:path"

import { resolveConventions, resolvePaths } from "../../core/config.mjs"
import {
  componentMissMessage,
  exportedComponents,
  exportedNames,
  findComponent,
} from "./find.mjs"
import { createFileProgram, parseFile } from "./program.mjs"
import { loadPeer } from "../peer.mjs"
import { collectFilesSorted, toPosixRelative } from "../../core/paths.mjs"
import { compareStrings } from "../../core/text.mjs"

// The real filesystem, used unless a caller injects one. Note this backs only
// THIS module's own existence checks and directory walks — the TypeScript
// compiler's own file reads (source files, node_modules type declarations,
// its bundled lib.d.ts) always go through the real `ts.sys`, which is not
// itself injectable; "ts injectable so tests can run without the real
// compiler" (the issue's own phrasing) covers the compiler instance, not its
// internal I/O.
const defaultFs = { existsSync, readdirSync, statSync }

const requireFromHere = createRequire(import.meta.url)

// ---------------------------------------------------------------------------
// Lazy `typescript` load — see the module docblock.
// ---------------------------------------------------------------------------

/**
 * Load the `typescript` module by name, never throwing. `moduleName` is
 * overridable so tests can exercise the "not installed" path deterministically
 * (pointing at a module name that cannot possibly resolve) without needing to
 * actually uninstall the real dependency.
 *
 * With a `root`, the PROJECT's own install is tried first (issue #130): the
 * engine reads the project's types, so it has to read them with the
 * project's compiler. Resolving only from the engine's own install meant an
 * `npx` or global run found no compiler at all, or a different major than
 * the project builds with. The engine's own install is the fallback.
 *
 * @param {string} [moduleName]
 * @param {{root?: string}} [options]
 * @returns {object|null}
 */
export function loadTypeScript(moduleName = "typescript", { root } = {}) {
  return loadPeer(moduleName, { root })
}

// The majors the engine's `peerDependencies` range admits, read from its own
// package.json so the range has one home. `null` when the range is not the
// `>=A... <B...` form, which admits any version rather than guess.
function supportedMajors() {
  try {
    const range = requireFromHere("../../../package.json").peerDependencies
      ?.typescript
    const match = /^>=\s*(\d+)[^<]*<\s*(\d+)/.exec(range || "")
    if (!match) return null
    return { range, min: Number(match[1]), below: Number(match[2]) }
  } catch {
    return null
  }
}

/**
 * The compiler this run reads types with, or why there is none (issue #130).
 * A `typescript` whose major falls outside the engine's peer range is not
 * used: TypeScript 7 loads, then fails on every file, and every contract read
 * as "no component found". It is a stated skip instead, which `verify`
 * fails on.
 *
 * @param {{ts?: object, tsModuleName?: string, root?: string, surface?: string}} [options]
 * @returns {{ts: object} | {ts: null, code: string, message: string}}
 */
export function resolveTypeScript({
  ts: injectedTs,
  tsModuleName,
  root,
  surface = "components",
} = {}) {
  if (injectedTs) return { ts: injectedTs }
  const ts = loadTypeScript(tsModuleName, { root })
  if (!ts)
    return {
      ts: null,
      code: "typescript-not-installed",
      message: `install typescript to run the ${surface} check (it is an optional peer dependency — "npm install --save-dev typescript")`,
    }
  const supported = supportedMajors()
  const major = Number.parseInt(String(ts.version), 10)
  if (
    supported &&
    (!Number.isInteger(major) ||
      major < supported.min ||
      major >= supported.below)
  )
    return {
      ts: null,
      code: "typescript-unsupported-version",
      message: `typescript ${ts.version} is outside the supported range ${supported.range}, so the ${surface} check did not run — install a typescript in that range in the project`,
    }
  return { ts }
}

// Read `baseUrl`/`paths` out of the project's own tsconfig.
//
// Without them a path-aliased import (`@/lib/theme`) does not resolve, the
// imported type degrades to the error type, and `classifyPropType` falls all
// the way through to its default. Measured against a real design system, 107
// props came back "slot" — including every `theme` prop, whose type is a plain
// string union one file away.
//
// ONLY these two fields are taken. The rest of a consumer's tsconfig must not
// leak in: this program exists to read types, not to reproduce the project's
// build, and inheriting `strict` would change what an optional prop's type
// even is — the engine's answer must not depend on how the consumer compiles.
function projectPathOptions(ts, root) {
  try {
    const configPath = ts.findConfigFile(
      root,
      ts.sys.fileExists,
      "tsconfig.json",
    )
    if (!configPath) return {}
    const raw = ts.readConfigFile(configPath, ts.sys.readFile)
    if (raw.error) return {}
    // Only the options are read, so the files the config includes are never
    // listed: that walk covers the whole project, once per component.
    const parsed = ts.parseJsonConfigFileContent(
      raw.config,
      { ...ts.sys, readDirectory: () => [] },
      dirname(configPath),
    )
    const { baseUrl, paths } = parsed.options
    if (!paths && !baseUrl) return {}
    // `paths` entries are relative ("@/*" -> "./*"), and TypeScript resolves
    // them against `baseUrl` — falling back to the CURRENT WORKING DIRECTORY
    // when it is unset. The engine runs from its own directory, not the
    // consumer's, so an absent baseUrl has to be pinned to the tsconfig's own
    // location or every alias silently resolves into the wrong tree.
    return {
      baseUrl: baseUrl || dirname(configPath),
      ...(paths ? { paths } : {}),
    }
  } catch {
    // A malformed tsconfig must never break extraction. It just means aliased
    // types stay unresolved — now reported honestly rather than mislabeled.
    return {}
  }
}

/**
 * The lenient, source-level compiler settings both React readers share
 * (`jsx.mjs` imports this one). With a project `root`, the project's own
 * tsconfig `baseUrl` and `paths` come along, so an aliased prop type resolves.
 *
 * @param {object} ts the loaded `typescript` module
 * @param {string} [root] the project root, when path aliases should resolve
 * @returns {object}
 */
export function compilerOptions(ts, root) {
  return {
    ...(root ? projectPathOptions(ts, root) : {}),
    allowJs: false,
    checkJs: false,
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    // "Node10" is the TS5+ name for what used to be "NodeJs" — try both so
    // this runs across the TS versions the spike measured (5.9, 6.0); either
    // name resolves to the same classic Node-style resolution algorithm.
    moduleResolution:
      ts.ModuleResolutionKind.Node10 ?? ts.ModuleResolutionKind.NodeJs,
    esModuleInterop: true,
    skipLibCheck: true,
    noEmit: true,
    // Deliberately lenient: this is a best-effort extractor over whatever
    // `.tsx` a component author already shipped, not a project-wide type
    // check — turning on strict null checks here would change what an
    // OPTIONAL prop's type looks like to the checker for no benefit this
    // module needs (optionality is read from the AST's `?`, never inferred
    // from `T | undefined`).
    strict: false,
    strictNullChecks: false,
  }
}

// ---------------------------------------------------------------------------
// Small, module-local helpers. The generic ones (`compareStrings`,
// `toPosixRelative`) live in `core/` and are imported above.
// ---------------------------------------------------------------------------

function isNodeModulesPath(fileName) {
  return fileName.includes("/node_modules/")
}

function propertyName(ts, nameNode) {
  if (ts.isIdentifier(nameNode) || ts.isStringLiteral(nameNode))
    return nameNode.text
  return undefined
}

// ---------------------------------------------------------------------------
// 1. Find the exported component's typed props parameter.
// ---------------------------------------------------------------------------

// The destructuring pattern for `paramName`, when it happens in the function
// BODY rather than the parameter list:
//
//   (props, ref) => { const {size = "md"} = props; … }
//
// A wrapped component usually looks like this, because the parameter has to
// stay a plain identifier for the ref argument to sit beside it. Defaults live
// only in the destructuring pattern, so without this every default on every
// `forwardRef` component reads as absent.
function bodyBindingPattern(ts, fn, paramName) {
  if (!fn.body || !ts.isBlock(fn.body)) return null
  for (const statement of fn.body.statements) {
    if (!ts.isVariableStatement(statement)) continue
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isObjectBindingPattern(declaration.name)) continue
      const init = declaration.initializer
      if (init && ts.isIdentifier(init) && init.text === paramName)
        return declaration.name
    }
  }
  return null
}

// Find the component whose props this file describes, through the finder
// both readers share (`find.mjs`, issue #131), and read its props parameter.
//
// Returns `{param, componentConfirmed, shape, name, namedExport}`. These are
// INDEPENDENT answers to different questions, and collapsing them is what
// issue #132 was:
//
//   - `param` — could this file's props be read? (null when not)
//   - `componentConfirmed` — is there an exported component here AT ALL?
//   - `shape` — when a component was confirmed but no param came back, WHY:
//     "propless" (takes no parameter) or "untyped" (takes one with no type).
//
// A file can confirm a component and still yield no param, and the two ways
// that happens are not the same fact — which is what issues #152 and #153
// were. A component taking no parameter has no props, a complete answer about
// its API; one whose parameter is untyped accepts props that were never
// declared. Both still need a contract, so coverage must see them, but only
// the first can honestly be censused as having zero props. A file that
// declares no exported component — a re-export barrel, a constants module —
// confirms nothing, and adding it to the contract worklist would be inventing
// work.
function findComponentPropsParam(ts, sourceFile, { title }) {
  const found = findComponent(ts, sourceFile, {
    title,
    fileName: sourceFile.fileName,
  })
  if (!found) return { param: null, componentConfirmed: false, shape: null }

  const { fn, propsTypeNode, name, namedExport, wrapper, exportName } = found
  const { declaredTypeNode, built } = found
  const answer = {
    componentConfirmed: true,
    declaredTypeNode,
    name: name ?? null,
    namedExport,
    wrapper,
    exportName,
  }

  const param = fn?.parameters?.[0]
  // Made by a call that was given no function, or typed beside it in a way
  // that names no single props type: the type beside it is all there is to
  // read, never the parameter of a function that made it.
  if (!fn || (built && !propsTypeNode && declaredTypeNode))
    return {
      ...answer,
      param: {
        paramTypeNode: propsTypeNode,
        bindingPattern: param ? paramBindingPattern(ts, fn, param) : null,
      },
    }

  // No parameter at all. This is a COMPLETE answer about the component's
  // API — it has no props — not a failure to read one (issue #152).
  if (!param) return { ...answer, param: null, shape: "propless" }

  // The parameter's own annotation wins; a wrapper's type argument or a
  // `FC<P>` annotation is the fallback, since such a parameter is usually
  // bare. A parameter carrying no type anywhere accepts props that are never
  // declared (issue #153) — NOT the propless case above, and it must not
  // report zero props. A component that a call built is the other way round:
  // the type beside it is its own, the function's may be any component's.
  const paramTypeNode = built
    ? propsTypeNode || param.type
    : param.type || propsTypeNode
  if (!paramTypeNode && !wrapper && !declaredTypeNode)
    return { ...answer, param: null, shape: "untyped" }

  // Destructured in the parameter, or — for a wrapped component, whose
  // parameter must stay an identifier so `ref` can sit beside it — in the
  // body. A pattern is OPTIONAL, never a precondition (issue #154): props
  // come from `paramTypeNode`; the pattern supplies only destructuring
  // defaults.
  const bindingPattern = paramBindingPattern(ts, fn, param)

  return { ...answer, param: { node: param, paramTypeNode, bindingPattern } }
}

function paramBindingPattern(ts, fn, param) {
  return ts.isObjectBindingPattern(param.name)
    ? param.name
    : ts.isIdentifier(param.name)
      ? bodyBindingPattern(ts, fn, param.name.text)
      : null
}

// ---------------------------------------------------------------------------
// 2. Destructuring defaults — read from the CODE (the type carries no
//    defaults; `size = "md"` in the parameter's binding pattern does).
// ---------------------------------------------------------------------------

// `node` is a binding element's initializer, which the caller checks exists.
function literalValue(ts, node) {
  if (node.kind === ts.SyntaxKind.StringLiteral) return node.text
  if (node.kind === ts.SyntaxKind.NumericLiteral) return Number(node.text)
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false
  return undefined
}

function collectDefaults(ts, bindingPattern) {
  const defaults = new Map()
  // No pattern is a valid shape, not a missing one — a non-destructured
  // parameter simply carries no destructuring defaults (issue #154).
  if (!bindingPattern) return defaults
  for (const element of bindingPattern.elements) {
    if (!ts.isBindingElement(element) || !element.initializer) continue
    const nameNode = element.propertyName || element.name
    const name = propertyName(ts, nameNode)
    if (name === undefined) continue
    const value = literalValue(ts, element.initializer)
    if (value !== undefined) defaults.set(name, value)
  }
  return defaults
}

// ---------------------------------------------------------------------------
// 3. The intersection walk — see the module docblock.
// ---------------------------------------------------------------------------

function resolveAliasedSymbol(ts, checker, symbol) {
  if (!symbol) return null
  if (symbol.flags & ts.SymbolFlags.Alias)
    return checker.getAliasedSymbol(symbol)
  return symbol
}

// Record a member the FIRST time it is seen — the earliest arm in source
// order (typically the component's own local literal) wins over a same-named
// member reached later via an extended/intersected arm, which keeps output
// deterministic when a name genuinely appears more than once.
//
// Except optionality: every arm reaching this map is intersected (an
// interface's `extends` cannot loosen a base member either), and a member
// one arm requires is required in the intersection whatever the others say.
// `Partial<Base> & Base` requires Base's members; keeping the first arm's
// `?` would census them optional.
function recordMember(propsMap, name, member) {
  const existing = propsMap.get(name)
  if (!existing) propsMap.set(name, member)
  else if (existing.questionToken && !member.questionToken)
    propsMap.set(name, { ...existing, questionToken: false })
}

// A method signature (`onChange(value: string): void`) is a function prop
// as surely as `onChange: (value: string) => void` is (issue #131), so it is
// recorded with its kind already decided rather than dropped.
function collectMembersOf(ts, declarationMembers, propsMap) {
  for (const member of declarationMembers) {
    const isMethod = ts.isMethodSignature(member)
    if (!(ts.isPropertySignature(member) || isMethod) || !member.name) continue
    const name = propertyName(ts, member.name)
    if (name === undefined) continue
    recordMember(propsMap, name, {
      questionToken: Boolean(member.questionToken),
      typeNode: isMethod ? undefined : member.type,
      ...(isMethod ? { fixed: { type: "function" } } : {}),
    })
  }
}

// The first-party declarations behind a type name, or null when there are
// none: the name does not resolve (an uninstalled peer) or every declaration
// lives under node_modules (a third-party type, TypeScript's own lib.d.ts).
function firstPartyDeclarations(ts, checker, nameNode) {
  const symbol = checker.getSymbolAtLocation(nameNode)
  const resolved = resolveAliasedSymbol(ts, checker, symbol)
  const declarations = (resolved?.declarations || []).filter(
    declaration => !isNodeModulesPath(declaration.getSourceFile().fileName),
  )
  return declarations.length > 0 ? declarations : null
}

function typeNameText(ts, typeName) {
  if (ts.isIdentifier(typeName)) return typeName.text
  if (ts.isQualifiedName(typeName)) return typeName.right.text
  if (ts.isPropertyAccessExpression(typeName)) return typeName.name.text
  return undefined
}

// The string keys a `K` type argument names (`"a" | "b"`), or null when they
// are not all literal and so cannot be known.
// `typeNode` is the second type argument, which the caller checks exists.
function literalKeys(ts, checker, typeNode) {
  const type = checker.getTypeFromTypeNode(typeNode)
  const members = type.isUnion() ? type.types : [type]
  if (!members.every(member => member.isStringLiteral())) return null
  return new Set(members.map(member => member.value))
}

// `cva(base, {variants: {size: {sm: …, md: …}}})` -> the props
// `VariantProps<typeof thatCall>` gives the component: every variant key,
// optional, an enum of its option names, or a boolean when the options are
// `true`/`false`. Null when the call cannot be read that far.
function cvaVariantMembers(ts, checker, queryNode) {
  const symbol = resolveAliasedSymbol(
    ts,
    checker,
    checker.getSymbolAtLocation(queryNode.exprName),
  )
  const declaration = symbol?.valueDeclaration
  if (
    !declaration ||
    !ts.isVariableDeclaration(declaration) ||
    isNodeModulesPath(declaration.getSourceFile().fileName)
  )
    return null
  const call = declaration.initializer
  if (!call || !ts.isCallExpression(call)) return null
  const config = call.arguments[1]
  if (!config || !ts.isObjectLiteralExpression(config)) return null
  const variants = config.properties.find(
    property =>
      ts.isPropertyAssignment(property) &&
      propertyName(ts, property.name) === "variants",
  )
  if (!variants || !ts.isObjectLiteralExpression(variants.initializer))
    return null

  const members = new Map()
  for (const variant of variants.initializer.properties) {
    if (!ts.isPropertyAssignment(variant)) return null
    const name = propertyName(ts, variant.name)
    if (
      name === undefined ||
      !ts.isObjectLiteralExpression(variant.initializer)
    )
      return null
    const options = []
    for (const option of variant.initializer.properties) {
      // A numeric key (`{1: …}`) is the number literal `1` in the type
      // VariantProps gives the component — the same value `cols?: 1 | 2`
      // censuses — so it stays a number; a quoted key (`{"1": …}`) is the
      // string `"1"` there, and stays one.
      const key =
        option.name && ts.isNumericLiteral(option.name)
          ? Number(option.name.text)
          : option.name && propertyName(ts, option.name)
      if (key === undefined) return null
      options.push(key)
    }
    const boolean =
      options.length > 0 &&
      options.every(option => option === "true" || option === "false")
    members.set(name, {
      questionToken: true,
      fixed: boolean ? { type: "boolean" } : { type: "enum", values: options },
    })
  }
  return members
}

// The type helpers a props type is commonly built from (issue #131). Each
// reads its type arguments rather than the helper's own declaration, which
// lives in a library this walk deliberately does not enter. Returns true when
// it handled the reference.
function collectPropsFromHelper(
  ts,
  checker,
  name,
  typeArguments,
  propsMap,
  walk,
) {
  const args = typeArguments || []
  const inner = () => {
    // Its own visited set: the same type reached through two helpers
    // (`Pick<Base, "a"> & Partial<Pick<Base, "b">>`) is two different reads,
    // not a cycle.
    const map = new Map()
    const innerWalk = { visited: new Set(walk.visited), partial: false }
    collectPropsFromTypeNode(ts, checker, args[0], map, innerWalk)
    if (innerWalk.partial) walk.partial = true
    return map
  }
  const copy = (map, keep, optional) => {
    for (const [key, member] of map)
      if (keep(key))
        recordMember(
          propsMap,
          key,
          optional === undefined
            ? member
            : { ...member, questionToken: optional },
        )
  }

  if (name === "Omit" || name === "Pick") {
    if (args.length < 2) return false
    const keys = literalKeys(ts, checker, args[1])
    // Keys that cannot be read leave which members survive unknown: assert
    // none of them rather than keep ones the type may have removed.
    if (!keys) {
      walk.partial = true
      return true
    }
    const map = inner()
    copy(map, key => (name === "Omit" ? !keys.has(key) : keys.has(key)))
    return true
  }
  if (name === "Partial" || name === "Required" || name === "Readonly") {
    if (args.length !== 1) return false
    const optional =
      name === "Partial" ? true : name === "Required" ? false : undefined
    copy(inner(), () => true, optional)
    return true
  }
  if (name === "PropsWithChildren") {
    if (args.length > 0) copy(inner(), () => true)
    recordMember(propsMap, "children", {
      questionToken: true,
      fixed: { type: "slot" },
    })
    return true
  }
  if (name === "VariantProps") {
    const query = args[0]
    const members =
      query && ts.isTypeQueryNode(query)
        ? cvaVariantMembers(ts, checker, query)
        : null
    if (!members) walk.partial = true
    else copy(members, () => true)
    return true
  }
  return false
}

/**
 * Resolve a named type reference (`OtherFirstPartyProps`,
 * `ButtonHTMLAttributes<…>`, or an `interface`'s `extends` clause target) and
 * walk it ONLY when first-party. An arm that cannot be resolved at all (an
 * uninstalled peer) is treated the same as a `node_modules` exclusion —
 * nothing about it is known, so nothing about it is asserted; see the module
 * docblock for why this matters more than it sounds. Either way the walk is
 * marked `partial` (issue #131): props from that arm exist and were not read.
 */
function collectPropsFromReference(
  ts,
  checker,
  nameNode,
  typeArguments,
  propsMap,
  walk,
) {
  const declarations = firstPartyDeclarations(ts, checker, nameNode)
  if (!declarations) {
    const name = typeNameText(ts, nameNode)
    if (
      !collectPropsFromHelper(ts, checker, name, typeArguments, propsMap, walk)
    )
      walk.partial = true
    return
  }

  const visitKey = declarations
    .map(
      declaration =>
        `${declaration.getSourceFile().fileName}#${declaration.pos}`,
    )
    .join(",")
  if (walk.visited.has(visitKey)) return
  walk.visited.add(visitKey)
  collectPropsFromDeclarations(ts, checker, declarations, propsMap, walk)
}

function collectPropsFromDeclarations(
  ts,
  checker,
  declarations,
  propsMap,
  walk,
) {
  for (const declaration of declarations) {
    if (ts.isTypeAliasDeclaration(declaration)) {
      collectPropsFromTypeNode(ts, checker, declaration.type, propsMap, walk)
      continue
    }
    if (ts.isInterfaceDeclaration(declaration)) {
      collectMembersOf(ts, declaration.members, propsMap)
      for (const heritage of declaration.heritageClauses || []) {
        for (const expression of heritage.types) {
          collectPropsFromReference(
            ts,
            checker,
            expression.expression,
            expression.typeArguments,
            propsMap,
            walk,
          )
        }
      }
      continue
    }
    if (ts.isTypeLiteralNode(declaration)) {
      collectMembersOf(ts, declaration.members, propsMap)
      continue
    }
    // A class, an enum, a value: not a shape this walk reads.
    walk.partial = true
  }
}

/**
 * The type an unknown wrapper gives a component whose own parameter has none:
 * what the wrapper's signature says the function receives, or, when that is
 * `any`, what the component it returns accepts. Undefined when neither says.
 */
function wrappedPropsType(ts, checker, wrapper, param) {
  const known = type =>
    type && !(type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown))
      ? type
      : undefined
  const received = known(checker.getTypeAtLocation(param))
  if (received) return received
  const [accepted] =
    checker.getTypeAtLocation(wrapper).getCallSignatures()[0]?.parameters ?? []
  return accepted && known(checker.getTypeOfSymbolAtLocation(accepted, wrapper))
}

// The same walk from a type rather than a node, for a type nobody wrote down
// beside the component: each arm is read from where it is declared.
function collectPropsFromType(ts, checker, type, propsMap, walk) {
  if (type.isIntersection()) {
    for (const arm of type.types)
      collectPropsFromType(ts, checker, arm, propsMap, walk)
    return
  }
  const symbol = type.aliasSymbol ?? type.getSymbol()
  const declarations = (symbol?.declarations ?? []).filter(
    declaration => !isNodeModulesPath(declaration.getSourceFile().fileName),
  )
  if (declarations.length === 0) walk.partial = true
  collectPropsFromDeclarations(ts, checker, declarations, propsMap, walk)
}

/**
 * The props in the type written beside a component, `Slotted<ChipProps>` or
 * `Polymorphic<"a", ChipProps> & { Icon: … }`: those of the one type argument
 * that has any the project declares. Undefined when none does, or when two do
 * and nothing says which holds the props.
 */
function declaredProps(ts, checker, typeNode) {
  const parts = ts.isIntersectionTypeNode(typeNode)
    ? typeNode.types
    : [typeNode]
  const found = parts
    .flatMap(part => part.typeArguments ?? [])
    .map(argument => {
      const propsMap = new Map()
      const walk = { visited: new Set(), partial: false }
      collectPropsFromTypeNode(ts, checker, argument, propsMap, walk)
      return propsMap
    })
    .filter(propsMap => propsMap.size > 0)
  return found.length === 1 ? found[0] : undefined
}

/**
 * Walk a props type node — a type literal, an intersection of arms, or a
 * named reference to either — collecting every first-party member into
 * `propsMap` (name -> `{questionToken, typeNode}`). This is the whole
 * "walk intersection arms" behavior the spike decided on. `walk` carries the
 * visited set and `partial`, set whenever some arm could not be read.
 */
// `typeNode` is always present: a parameter's or alias's type, a union or
// intersection member, or a helper's first type argument its arity check kept.
function collectPropsFromTypeNode(ts, checker, typeNode, propsMap, walk) {
  // A type known by its name alone (`find.mjs`), declared or imported here.
  if (ts.isIdentifier(typeNode)) {
    collectPropsFromReference(ts, checker, typeNode, undefined, propsMap, walk)
    return
  }
  if (ts.isParenthesizedTypeNode(typeNode)) {
    collectPropsFromTypeNode(ts, checker, typeNode.type, propsMap, walk)
    return
  }
  if (ts.isIntersectionTypeNode(typeNode)) {
    for (const member of typeNode.types)
      collectPropsFromTypeNode(ts, checker, member, propsMap, walk)
    return
  }
  if (ts.isTypeLiteralNode(typeNode)) {
    collectMembersOf(ts, typeNode.members, propsMap)
    return
  }
  if (ts.isTypeReferenceNode(typeNode)) {
    collectPropsFromReference(
      ts,
      checker,
      typeNode.typeName,
      typeNode.typeArguments,
      propsMap,
      walk,
    )
    return
  }
  if (ts.isUnionTypeNode(typeNode)) {
    collectPropsFromUnion(ts, checker, typeNode, propsMap, walk)
    return
  }
  // A mapped type, an indexed access, a `typeof` query, … — beyond the shapes
  // this walk reads. Skip rather than guess at a structure, and say so.
  walk.partial = true
}

// Is every declaration behind a type reference first-party and statically
// walkable (a type alias or an interface, not under node_modules)? A union
// member that is not is a member this walk cannot see into — and one
// unseen member means the union's key set is unknown, so the whole union
// is skipped rather than half-read.
function referenceIsWalkable(ts, checker, nameNode) {
  const symbol = checker.getSymbolAtLocation(nameNode)
  const resolved = resolveAliasedSymbol(ts, checker, symbol)
  const declarations = resolved?.declarations || []
  return (
    declarations.length > 0 &&
    declarations.every(
      declaration =>
        !isNodeModulesPath(declaration.getSourceFile().fileName) &&
        (ts.isTypeAliasDeclaration(declaration) ||
          ts.isInterfaceDeclaration(declaration)),
    )
  )
}

// An arm that says a key carries nothing (`never`, `undefined`, `null`, or an
// alias of one) makes the key optional there; it is no type of its own. With
// strict null checks off, no union keeps such a member, so one type says it.
function admitsNoValue(ts, checker, typeNode) {
  if (!typeNode) return false
  const { Never, Undefined, Null, Void } = ts.TypeFlags
  return Boolean(
    checker.getTypeFromTypeNode(typeNode).flags &
    (Never | Undefined | Null | Void),
  )
}

/**
 * A discriminated union used as an intersection arm (issue #381):
 *
 *   Props = { size?: Size } & (IconProps | TextProps)
 *   IconProps = { variant: "icon"; icon: ReactNode; text?: never }
 *   TextProps = { variant: "text"; text: string; icon?: never }
 *
 * is the standard TypeScript way to say "exactly one of these prop sets",
 * and exactly what a design tool models as a variant axis — so the props
 * most likely to correspond to a design variant were the ones this census
 * could not see. The walk takes the UNION of the members' keys, the way the
 * type itself reads: a key present in every member is required as declared;
 * a key absent from some member, optional in some member, or typed `never`,
 * `undefined` or `null` in some member, is optional; a key whose members carry different types
 * (`variant: "icon"` / `variant: "text"`) keeps every alternative, and the
 * classifier merges literals into one enum. Only when EVERY member is a
 * type literal or a walkable first-party reference — one member this walk
 * cannot see into means the key set is unknown, and the union is skipped
 * whole, as before.
 */

function collectPropsFromUnion(ts, checker, unionNode, propsMap, walk) {
  const memberMaps = []
  for (const member of unionNode.types) {
    const node = ts.isParenthesizedTypeNode(member) ? member.type : member
    const walkable =
      ts.isTypeLiteralNode(node) ||
      (ts.isTypeReferenceNode(node) &&
        referenceIsWalkable(ts, checker, node.typeName))
    if (!walkable) {
      walk.partial = true
      return
    }
    const map = new Map()
    const memberWalk = { visited: new Set(walk.visited), partial: false }
    collectPropsFromTypeNode(ts, checker, node, map, memberWalk)
    if (memberWalk.partial) walk.partial = true
    memberMaps.push(map)
  }

  const names = new Set(memberMaps.flatMap(map => [...map.keys()]))
  for (const name of names) {
    const entries = memberMaps.map(map => map.get(name))
    const present = entries.filter(
      entry => entry && !admitsNoValue(ts, checker, entry.typeNode),
    )
    const optional =
      present.length < memberMaps.length ||
      present.some(entry => entry.questionToken)
    // A member whose kind is already decided (a method signature) carries no
    // type node to compare, so it stands alone rather than merging.
    const fixed = present.find(entry => entry.fixed)?.fixed
    const alternatives = present.map(entry => entry.typeNode)
    recordMember(propsMap, name, {
      questionToken: optional,
      typeNode: alternatives[0],
      ...(fixed ? { fixed } : {}),
      ...(!fixed && alternatives.length > 1 ? { alternatives } : {}),
    })
  }
}

// ---------------------------------------------------------------------------
// 4. Classify one member's type into the contract vocabulary.
// ---------------------------------------------------------------------------

// The renderable-content types a `slot` prop is written with. Read off the
// type NODE's own name first, because `react` is an optional install in the
// project being read: without it, `ReactNode` resolves to the error type and
// the checker can say nothing about it.
const SLOT_TYPE_NAMES = new Set([
  "ReactNode",
  "ReactElement",
  "ReactChild",
  "ReactPortal",
  "ReactFragment",
  "JSXElement",
])

function isSlotTypeNode(ts, typeNode) {
  if (!typeNode || !ts.isTypeReferenceNode(typeNode)) return false
  const { typeName } = typeNode
  if (ts.isQualifiedName(typeName) && typeName.right.text === "Element")
    return typeNameText(ts, typeName.left) === "JSX"
  return SLOT_TYPE_NAMES.has(typeNameText(ts, typeName))
}

// `ReactNode`, or a union of it with the plain values it already admits
// (`ReactNode | string`, `ReactElement | null`).
function isSlotNode(ts, typeNode) {
  const node =
    typeNode && ts.isParenthesizedTypeNode(typeNode) ? typeNode.type : typeNode
  if (isSlotTypeNode(ts, node)) return true
  if (!node || !ts.isUnionTypeNode(node)) return false
  const plain = new Set([
    ts.SyntaxKind.StringKeyword,
    ts.SyntaxKind.NumberKeyword,
    ts.SyntaxKind.BooleanKeyword,
    ts.SyntaxKind.UndefinedKeyword,
    ts.SyntaxKind.NullKeyword,
  ])
  const isPlain = member =>
    plain.has(member.kind) ||
    (ts.isLiteralTypeNode(member) &&
      member.literal.kind === ts.SyntaxKind.NullKeyword)
  return (
    node.types.some(member => isSlotTypeNode(ts, member)) &&
    node.types.every(member => isSlotTypeNode(ts, member) || isPlain(member))
  )
}

const isStringLike = (ts, type) =>
  Boolean(
    type.flags &
    (ts.TypeFlags.String |
      ts.TypeFlags.StringLiteral |
      ts.TypeFlags.TemplateLiteral),
  )

// Whether the checker's answer depends on something nobody told it: an
// import it could not follow, an `any`, or the component's own type parameter.
function isUndecided(ts, type) {
  const { Any, InstantiableNonPrimitive, Index } = ts.TypeFlags
  const members = type.isUnion() ? type.types : [type]
  return members.some(
    member => member.flags & (Any | InstantiableNonPrimitive | Index),
  )
}

// Whether a name the type is written with was not found. What the checker
// makes of the whole then says nothing about the code: `keyof typeof missing`
// reads as every possible key. Looks through the project's own aliases, but
// not at an object's members: it is an object whatever they are.
function namesUnfoundType(ts, checker, typeNode, seen = new Set()) {
  if (seen.has(typeNode) || ts.isTypeLiteralNode(typeNode)) return false
  seen.add(typeNode)
  const unfound = node => namesUnfoundType(ts, checker, node, seen)
  const aliases = ts.isTypeReferenceNode(typeNode)
    ? (firstPartyDeclarations(ts, checker, typeNode.typeName) ?? []).filter(
        ts.isTypeAliasDeclaration,
      )
    : []
  const isName =
    ts.isTypeReferenceNode(typeNode) ||
    ts.isTypeQueryNode(typeNode) ||
    ts.isImportTypeNode(typeNode)
  if (
    isName &&
    aliases.length === 0 &&
    checker.getTypeFromTypeNode(typeNode).flags & ts.TypeFlags.Any
  )
    return true
  return (
    aliases.some(alias => unfound(alias.type)) ||
    Boolean(ts.forEachChild(typeNode, unfound))
  )
}

// Whether the type reads, by `keyof`, the keys of an interface or class whose
// base type was not found: those are only the keys it adds itself, never
// every key it has (issue #343). Follows every alias, a package's too, with
// the arguments each use gives it; `env` maps a type parameter to its
// argument. Asked only of a type the checker read as literals.
function keysOfUnfoundBase(ts, checker, typeNode, env = new Map(), stack = []) {
  const visit = (node, nodeEnv = env, nodeStack = stack) =>
    keysOfUnfoundBase(ts, checker, node, nodeEnv, nodeStack)
  if (
    ts.isTypeOperatorNode(typeNode) &&
    typeNode.operator === ts.SyntaxKind.KeyOfKeyword
  )
    return readsUnfoundBase(ts, checker, typeNode.type, env, stack)
  const bound = boundArgument(ts, checker, typeNode, env)
  if (bound) return visit(bound.node, bound.env)
  return Boolean(
    followAliases(ts, checker, typeNode, env, stack, visit) ||
    ts.forEachChild(typeNode, child => visit(child)),
  )
}

// Whether a `keyof`'s operand is built from a type that extends, at any depth,
// one that was not found: `Ext`, `Required<Ext>`, `Fwd<Ext>`. An object
// written out is its own keys, whatever its members' types.
function readsUnfoundBase(ts, checker, typeNode, env, stack) {
  const visit = (node, nodeEnv = env, nodeStack = stack) =>
    readsUnfoundBase(ts, checker, node, nodeEnv, nodeStack)
  if (ts.isTypeLiteralNode(typeNode)) return false
  const bound = boundArgument(ts, checker, typeNode, env)
  if (bound) return visit(bound.node, bound.env)
  return Boolean(
    extendsUnfoundType(ts, checker, checker.getTypeFromTypeNode(typeNode)) ||
    followAliases(ts, checker, typeNode, env, stack, visit) ||
    ts.forEachChild(typeNode, child => visit(child)),
  )
}

const referencedDeclarations = (ts, checker, typeNode) =>
  ts.isTypeReferenceNode(typeNode)
    ? (resolveAliasedSymbol(
        ts,
        checker,
        checker.getSymbolAtLocation(typeNode.typeName),
      )?.declarations ?? [])
    : []

// The argument a reference to a bound type parameter stands for.
function boundArgument(ts, checker, typeNode, env) {
  const parameter = referencedDeclarations(ts, checker, typeNode).find(
    ts.isTypeParameterDeclaration,
  )
  return parameter ? env.get(parameter) : undefined
}

// `visit` asked of the body of each alias the node names, its parameters
// bound to the arguments given, else their defaults: one with neither is a
// type error, which the checker reads as `any`, never literals. An alias
// already being read is not read again.
function followAliases(ts, checker, typeNode, env, stack, visit) {
  return referencedDeclarations(ts, checker, typeNode)
    .filter(ts.isTypeAliasDeclaration)
    .some(alias => {
      if (stack.includes(alias)) return false
      const aliasEnv = new Map()
      for (const [index, declared] of (alias.typeParameters ?? []).entries()) {
        const given = typeNode.typeArguments?.[index]
        aliasEnv.set(declared, {
          node: given ?? declared.default,
          env: given ? env : aliasEnv,
        })
      }
      return visit(alias.type, aliasEnv, [...stack, alias])
    })
}

// Whether a type is, or is made of, an interface or class that extends, at
// any depth, a type that was not found, wherever it is declared.
function extendsUnfoundType(ts, checker, type, seen = new Set()) {
  const parts = type.isUnionOrIntersection() ? type.types : [type]
  return parts.some(part => {
    const symbol = part.getSymbol()
    if (!symbol?.declarations || seen.has(symbol)) return false
    seen.add(symbol)
    return symbol.declarations.some(declaration =>
      baseTypeNodes(ts, declaration).some(base => {
        const baseType = checker.getTypeAtLocation(base)
        return (
          baseType.flags & ts.TypeFlags.Any ||
          extendsUnfoundType(ts, checker, baseType, seen)
        )
      }),
    )
  })
}

// What an interface extends, or a class: a class's `implements` adds no keys.
function baseTypeNodes(ts, declaration) {
  const isClass =
    ts.isClassDeclaration(declaration) || ts.isClassExpression(declaration)
  if (!isClass && !ts.isInterfaceDeclaration(declaration)) return []
  return (declaration.heritageClauses ?? [])
    .filter(clause => !isClass || clause.token === ts.SyntaxKind.ExtendsKeyword)
    .flatMap(clause => [...clause.types])
}

// An enum of `values`, unless they are the keys of a type only partly found.
const enumOf = (ts, checker, typeNode, values) =>
  keysOfUnfoundBase(ts, checker, typeNode)
    ? { type: "unknown" }
    : { type: "enum", values }

/**
 * Map one prop's type node to the contract's vocabulary
 * (`boolean|string|number|enum|slot|function`), with `values` for a union of
 * string/number literals, or `unknown` for anything else. Deliberately built
 * from `values` that are ONLY literal types — `undefined`/`null` union members
 * (which is how an optional prop's type would carry them, were
 * `strictNullChecks` on) are filtered out structurally rather than by a
 * post-hoc "remove undefined" pass, per the spike's third finding.
 *
 * `slot` is a CLAIM — renderable content — and is made only for a type that
 * says so (`ReactNode` and its kin). A type this classifier does not know is
 * `unknown`, never `slot` (issue #131): calling `boolean | "indeterminate"`
 * a slot turned a type nobody classified into a confident
 * `prop-type-mismatch`. `uncomparable` beside it says the type WAS
 * read and the vocabulary has no word for it (a ref, a `Date`, an array, an
 * object); without it the type could not be found (issue #341).
 */
function classifyPropType(ts, checker, typeNode) {
  if (!typeNode) return { type: "unknown" }
  if (isSlotNode(ts, typeNode)) return { type: "slot" }

  const type = checker.getTypeFromTypeNode(typeNode)
  const asString = checker.typeToString(type)
  if (asString === "boolean" || type.flags & ts.TypeFlags.BooleanLiteral)
    return { type: "boolean" }
  if (asString === "string") return { type: "string" }
  if (asString === "number") return { type: "number" }
  if (type.getCallSignatures().length > 0) return { type: "function" }

  // One literal alone (`variant: "icon"` inside a union member, #381) is an
  // enum of one value — the classifier below merges the members' enums.
  if (type.isStringLiteral() || type.isNumberLiteral())
    return enumOf(ts, checker, typeNode, [type.value])
  // A template literal (`${number}px`) is a string by construction.
  if (type.flags & ts.TypeFlags.TemplateLiteral) return { type: "string" }

  if (type.isUnion()) {
    const members = type.types.filter(
      member => !(member.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)),
    )
    if (
      members.length > 0 &&
      members.every(
        member => member.isStringLiteral() || member.isNumberLiteral(),
      )
    ) {
      return enumOf(
        ts,
        checker,
        typeNode,
        members.map(member => member.value),
      )
    }
    // Literals mixed with a template literal: every member is a string, but
    // not every one can be listed.
    if (members.length > 0 && members.every(member => isStringLike(ts, member)))
      return { type: "string" }
  }

  // The checker's own answer, when `react` IS installed: `ReactNode` reaches
  // here as an alias, `ReactElement` as an interface.
  const symbolName = type.aliasSymbol?.name ?? type.getSymbol?.()?.name
  if (SLOT_TYPE_NAMES.has(symbolName)) return { type: "slot" }

  // An UNRESOLVED type — the error type TypeScript hands back when it cannot
  // resolve an import, detected by FLAGS since it prints as the alias's own
  // name — a genuine `any`, and every shape this vocabulary has no word for
  // all land here. Reported as "unknown" so the parity check declines the
  // comparison instead of inventing a finding, the same way the token and
  // style checks stay silent on what they could not resolve.
  return {
    type: "unknown",
    uncomparable:
      !isUndecided(ts, type) && !namesUnfoundType(ts, checker, typeNode),
  }
}

/**
 * A prop typed differently across union members (issue #381): every
 * alternative is classified on its own, then merged. All enums (a literal
 * per member is the discriminant) → one enum, values in member order,
 * deduplicated. All the same scalar → that scalar. Anything else is
 * `unknown` — two members disagreeing on a prop's kind is a shape this
 * vocabulary cannot express, and a parity check declines rather than picks.
 * It is `uncomparable` only when every member's own type was read.
 */
function classifyAlternatives(ts, checker, typeNodes) {
  const classified = typeNodes.map(node => classifyPropType(ts, checker, node))
  if (classified.every(c => c.type === "enum")) {
    const values = []
    for (const c of classified)
      for (const value of c.values)
        if (!values.includes(value)) values.push(value)
    return { type: "enum", values }
  }
  const kinds = new Set(classified.map(c => c.type))
  if (kinds.size === 1 && !kinds.has("unknown"))
    return { type: classified[0].type }
  return {
    type: "unknown",
    uncomparable: classified.every(c => c.type !== "unknown" || c.uncomparable),
  }
}

// ---------------------------------------------------------------------------
// 5. One component.
// ---------------------------------------------------------------------------

/**
 * Extract one component's prop census from its `.tsx` file. Never throws:
 * a missing `typescript`, a missing file, or anything the compiler itself
 * throws on all degrade to `{ok: false, component: null, diagnostics}`.
 *
 * @param {string} filePath path to a component's `.tsx` file (read by the
 *   TypeScript compiler's own I/O — always the real filesystem)
 * @param {object} [options]
 * @param {object} [options.ts] an already-loaded `typescript` module,
 *   injectable so tests can supply their own (or omit `typescript`
 *   altogether to exercise the "not installed" path)
 * @param {string} [options.tsModuleName] module name to lazily require when
 *   `ts` is not given (default `"typescript"`) — overridable so a test can
 *   exercise "not installed" without touching the real dependency
 * @param {{existsSync: Function}} [options.fs] injectable fs for this
 *   module's OWN existence check (default real `node:fs`) — see the module
 *   docblock for why the compiler's own I/O is not covered by this
 * @param {string} [options.label] what to call this file in the returned
 *   component/diagnostics — defaults to `filePath`; callers pass a
 *   repo-relative path so output matches a contract's `sources.code.path`
 * @param {string} [options.title] the PascalCase title of the contract that
 *   names this file: the export under that name is the component, never the
 *   first one in the file (issue #131, `find.mjs`)
 * @returns {{ok: boolean, componentConfirmed?: boolean, component: {file: string, props: object[], name?: string, namedExport: boolean, partialProps?: true, uncomparableProps?: string[]}|null, diagnostics: object[]}}
 *   `partialProps` is set when some arm of the props type could not be read
 *   (a third-party or unresolvable type, a mapped type), so a prop absent
 *   from `props` may still exist (issue #131)
 *   `uncomparableProps` names the `unknown` props whose type was read but is
 *   one the vocabulary has no word for (issue #341); an `unknown` prop it
 *   does not name has a type that could not be found
 *   `component.name` is the component's own exported identifier when a
 *   declaration could resolve one (issue #321) — absent when it could not,
 *   never a filename-derived guess
 *   `componentConfirmed` is present (and `true`) only on a failed result
 *   where an exported component WAS found but its props could not be —
 *   distinct from no component being found at all (issue #132); absent
 *   entirely when `ok` is `true`.
 *
 *   A component that takes NO parameter succeeds with an empty `props` list
 *   rather than failing (issue #152): having no props is an answer about its
 *   API, not a failure to read one. A component whose parameter carries no
 *   type still fails, under `untyped-props-parameter` (issue #153) — it
 *   accepts props that were simply never declared, and censusing that as zero
 *   props would assert something false.
 */
export function extractComponent(filePath, options = {}) {
  const opened = openComponentFile(filePath, options)
  return opened.failure ?? readComponent(opened, options.title)
}

// One component file ready to read, or the failed result that says why not.
function openComponentFile(
  filePath,
  { ts: injectedTs, tsModuleName, fs = defaultFs, label, root },
) {
  const file = label || filePath
  const failed = (code, message) => ({
    failure: {
      ok: false,
      component: null,
      diagnostics: [{ code, file, message }],
    },
  })
  const loaded = resolveTypeScript({ ts: injectedTs, tsModuleName, root })
  const { ts } = loaded

  if (!ts) return failed(loaded.code, loaded.message)
  if (!fs.existsSync(filePath))
    return failed("missing-component-file", `no component file at ${file}`)

  let program
  let sourceFile
  try {
    program = createFileProgram(ts, filePath, compilerOptions(ts, root), root)
    sourceFile = program.getSourceFile(filePath)
  } catch (err) {
    return failed(
      "typescript-error",
      `TypeScript could not process ${file}: ${err.message}`,
    )
  }
  return sourceFile
    ? { ts, file, program, sourceFile }
    : failed("missing-source-file", `TypeScript could not load ${file}`)
}

// The props of the component `title` chooses in an opened file.
function readComponent({ ts, file, program, sourceFile }, title) {
  const {
    param: target,
    componentConfirmed,
    shape,
    name: componentName,
    namedExport,
    wrapper,
    exportName,
    declaredTypeNode,
  } = findComponentPropsParam(ts, sourceFile, { title })
  const identity = {
    ...(componentName ? { name: componentName } : {}),
    namedExport,
    ...(exportName ? { exportName } : {}),
  }
  const untyped = () => ({
    ok: false,
    componentConfirmed: true,
    component: null,
    diagnostics: [
      {
        code: "untyped-props-parameter",
        file,
        message: declaredTypeNode
          ? `the exported component in ${file} is typed \`${declaredTypeNode.getText(sourceFile).replace(/\s+/g, " ")}\`, which names no single props type of this project's, so its API cannot be read`
          : `the exported component in ${file} takes a props parameter with no type annotation, so its API is undeclared and cannot be read`,
      },
    ],
  })
  if (!target) {
    // THREE different facts, reported three different ways — never one code
    // meaning "something went wrong here" (issues #152, #153). `no-props-type-
    // found` used to cover all of them, which read as "extraction failed" on
    // two shapes where nothing had failed at all.
    //
    // `componentConfirmed` travels on a failed result because coverage needs
    // it: a component whose props are unreadable still needs a contract, a
    // file that is not a component does not.

    if (!componentConfirmed)
      return {
        ok: false,
        componentConfirmed: false,
        component: null,
        diagnostics: [
          {
            code: "no-component-found",
            file,
            message: componentMissMessage(ts, sourceFile, file, title),
          },
        ],
      }

    // A component that takes no parameter HAS no props. That is an answer,
    // so it censuses like any other component — with an empty prop list —
    // and joins `components` rather than the unreadable pile (issue #152).
    // An unknown wrapper can still add a prop the function never takes.
    if (shape === "propless")
      return {
        ok: true,
        component: {
          file,
          props: [],
          ...identity,
          ...(wrapper ? { partialProps: true } : {}),
        },
        diagnostics: [],
      }

    // Only "untyped" is left: every path that confirms a component without
    // yielding a parameter notes one of the two shapes, so this is total by
    // construction rather than a default worth guessing at.
    //
    // Such a component accepts props this module cannot name — `({...props})`
    // spread onto an element accepts whatever that element does. Reported as
    // its own code, worded as an UNDECLARED api rather than a failed read, and
    // still unreadable, so it stays on the contract worklist instead of
    // claiming zero props (issue #153).
    return untyped()
  }

  const checker = program.getTypeChecker()
  let propsMap = new Map()
  const walk = { visited: new Set(), partial: false }
  if (target.paramTypeNode)
    collectPropsFromTypeNode(ts, checker, target.paramTypeNode, propsMap, walk)
  else {
    const type =
      wrapper &&
      target.node &&
      wrappedPropsType(ts, checker, wrapper, target.node)
    if (type) collectPropsFromType(ts, checker, type, propsMap, walk)
    else
      propsMap =
        declaredTypeNode && declaredProps(ts, checker, declaredTypeNode)
    if (!propsMap) return untyped()
    // React hands `ref` to a component beside its props; the wrapper's type
    // says so, and the component declared no such prop.
    propsMap.delete("ref")
  }
  // What an unknown wrapper, or the type around the props, adds or takes away
  // is unknown too.
  if (wrapper || !target.paramTypeNode) walk.partial = true
  const defaults = collectDefaults(ts, target.bindingPattern)

  const uncomparableProps = []
  const props = [...propsMap.entries()]
    .map(([name, member]) => {
      const classified = member.fixed
        ? member.fixed
        : member.alternatives
          ? classifyAlternatives(ts, checker, member.alternatives)
          : classifyPropType(ts, checker, member.typeNode)
      if (classified.uncomparable) uncomparableProps.push(name)
      const prop = { name, type: classified.type }
      if (classified.values) prop.values = classified.values
      if (defaults.has(name)) prop.default = defaults.get(name)
      prop.required = !member.questionToken
      return prop
    })
    .sort((a, b) => compareStrings(a.name, b.name))

  return {
    ok: true,
    component: {
      file,
      props,
      ...identity,
      // Some arm of the props type could not be read — a third-party or
      // unresolvable type, a mapped type — so a prop missing from `props`
      // may still exist (issue #131). Present only when true.
      ...(walk.partial ? { partialProps: true } : {}),
      // Beside `props` rather than in it: `props` is what `codeHash` hashes,
      // and nothing about the code differs (issue #341).
      ...(uncomparableProps.length > 0
        ? { uncomparableProps: uncomparableProps.sort(compareStrings) }
        : {}),
    },
    diagnostics: [],
  }
}

// ---------------------------------------------------------------------------
// 6. Every component.
// ---------------------------------------------------------------------------

/**
 * Extract every component in `files`. A single bad file NEVER aborts the set
 * (same rule `spec/contracts.mjs`'s `loadContracts` follows): it contributes
 * diagnostics and every other file still extracts. A missing `typescript`
 * install is different in kind — nothing in the set CAN extract — so it is
 * reported distinctly via `skipped: true`, letting a caller (the `audit`
 * command) skip the whole components check with one stated reason rather
 * than reporting a component-shaped "missing file" diagnostic per file.
 *
 * @param {string[]} files paths to component `.tsx` files, absolute or
 *   relative to `options.root`
 * @param {object} [options]
 * @param {object} [options.ts] see `extractComponent`
 * @param {string} [options.tsModuleName] see `extractComponent`
 * @param {{existsSync: Function}} [options.fs] see `extractComponent`
 * @param {string} [options.root] when given, each component's `file` label is
 *   `files`' entry made relative to this and POSIX-normalized (matching a
 *   contract's `sources.code.path` convention); omitted, the entry is used
 *   as-is
 * @param {{start?: Function, update?: Function, done?: Function, skip?: Function}} [options.onProgress]
 *   a `core/progress.mjs`-shaped bus, called if given — this module never
 *   imports a renderer itself (ADR-001 D8)
 * @param {Map<string, string|string[]>} [options.titles] the titles of the
 *   contracts naming each file, keyed by its label: each chooses its own
 *   component (issue #131); a file with none falls back to the finder's own
 *   order (`find.mjs`)
 * @returns {{ok: boolean, skipped: boolean, components: object[], exported: Array<{file: string, name: string|undefined, titles: string[]}>, unreadableProps: string[], diagnostics: object[]}}
 *   `components` holds what extracted cleanly, sorted by `file`: one entry a
 *   title, carrying it as `title`, or one entry a file with no title;
 *   `exported` lists every component every file exports, each with the titles
 *   that choose it; `unreadableProps` lists the (relative) files of CONFIRMED
 *   components whose props could not be read — present but propless,
 *   consulted so a component this module cannot read still stays on the
 *   contract worklist (issue #132) — see `findComponentPropsParam`'s
 *   `componentConfirmed`; `ok` is `diagnostics.length === 0`
 */
export function extractComponents(
  files,
  {
    ts: injectedTs,
    tsModuleName,
    fs = defaultFs,
    root,
    onProgress,
    titles,
  } = {},
) {
  // No file means nothing to parse, so `typescript` is never needed: a
  // missing or unsupported install is not a skip here (a tokens-only
  // project, or `--staged` with no component file staged).
  if (files.length === 0) {
    onProgress?.done?.("components", "0 component(s)")
    return {
      ok: true,
      skipped: false,
      components: [],
      exported: [],
      unreadableProps: [],
      diagnostics: [],
    }
  }
  const loaded = resolveTypeScript({ ts: injectedTs, tsModuleName, root })
  const { ts } = loaded
  if (!ts) {
    onProgress?.skip?.("components", loaded.message)
    return {
      ok: false,
      skipped: true,
      components: [],
      exported: [],
      unreadableProps: [],
      diagnostics: [{ code: loaded.code, message: loaded.message }],
    }
  }

  const sorted = [...files].sort(compareStrings)
  onProgress?.start?.("components", `extracting ${sorted.length} file(s)`)

  const components = []
  const exported = []
  const unreadableProps = []
  const diagnostics = []
  for (const file of sorted) {
    const label = root ? toPosixRelative(root, file) : file
    onProgress?.update?.("components", label)
    const opened = openComponentFile(file, { ts, fs, label, root })
    if (opened.failure) {
      diagnostics.push(...opened.failure.diagnostics)
      continue
    }
    const wanted = titlesOf(titles, label)
    exported.push(...exportedComponents(ts, opened.sourceFile, label, wanted))
    // One entry a contract, or one for a file no contract names.
    for (const title of wanted.length > 0 ? wanted : [undefined]) {
      const result = readComponent(opened, title)
      diagnostics.push(...result.diagnostics)
      if (result.ok)
        components.push({ ...result.component, ...(title ? { title } : {}) })
      else if (result.componentConfirmed && !unreadableProps.includes(label))
        unreadableProps.push(label)
    }
  }

  components.sort((a, b) => compareStrings(a.file, b.file))
  unreadableProps.sort(compareStrings)

  if (diagnostics.length > 0)
    onProgress?.skip?.("components", `${diagnostics.length} diagnostic(s)`)
  else onProgress?.done?.("components", `${components.length} component(s)`)

  return {
    ok: diagnostics.length === 0,
    skipped: false,
    components,
    exported,
    // Confirmed components whose props could not be read. NOT part of
    // `components` — they carry no prop list, so letting them into the parity
    // path would report every contracted prop as missing from code. Coverage
    // reads them so the contract worklist stays complete (issue #132).
    unreadableProps,
    diagnostics,
  }
}

// ---------------------------------------------------------------------------
// 7. Discovering component files under the configured componentsDir.
// ---------------------------------------------------------------------------

/** React's own file conventions — see ./adapter.mjs, which re-exports them. */
export const REACT_NON_COMPONENT_FILE_SUFFIXES = [
  ".stories.tsx",
  ".story.tsx",
  ".test.tsx",
  ".spec.tsx",
]

/** The titles that name one file, in order, whichever form a caller gave. */
export const titlesOf = (titles, label) => [titles?.get(label) ?? []].flat()

/**
 * Every component `files` export, from their syntax alone: which exist and
 * which contract chooses each, for a caller that needs no props.
 *
 * @param {string[]} files absolute paths
 * @param {{tsModuleName?: string, root: string, titles?: Map<string, string|string[]>}} options
 *   as `extractComponents` takes them
 * @returns {{skipped?: string, exported: Array<{file: string, name: string|undefined, titles: string[]}>, diagnostics: object[]}}
 *   a file that is missing or cannot be read lists nothing and adds a
 *   diagnostic, where `extractComponents` records one too
 */
export function listComponents(files, { tsModuleName, root, titles }) {
  const { ts, message } = resolveTypeScript({ tsModuleName, root })
  if (!ts) return { skipped: message, exported: [], diagnostics: [] }
  const options = compilerOptions(ts)
  const diagnostics = []
  const exported = files.flatMap(file => {
    const label = toPosixRelative(root, file)
    const sourceFile = readSyntax(ts, file, options, root)
    if (sourceFile)
      return exportedComponents(ts, sourceFile, label, titlesOf(titles, label))
    diagnostics.push({
      code: "missing-source-file",
      file: label,
      message: `TypeScript could not load ${label}`,
    })
    return []
  })
  return { exported, diagnostics }
}

/**
 * What one file exports, whatever it is: `find.mjs`'s `exportedNames`.
 *
 * @param {string} file absolute path
 * @param {{tsModuleName?: string, root: string}} options as
 *   `extractComponents` takes them
 * @returns {{names: string[], from: string[]}|null} null when it cannot be told
 */
export function listExports(file, { tsModuleName, root }) {
  const { ts } = resolveTypeScript({ tsModuleName, root })
  const sourceFile = ts && readSyntax(ts, file, compilerOptions(ts), root)
  return sourceFile ? exportedNames(ts, sourceFile) : null
}

// A file's syntax, or undefined when it is missing or cannot be read.
const readSyntax = (ts, file, options, root) =>
  defaultFs.existsSync(file) ? parseFile(ts, file, options, root) : undefined

/**
 * Every `.tsx` file under the configured `paths.componentsDir` that is not
 * excluded by `conventions.nonComponentFileSuffixes` (Storybook stories, test
 * files, Code Connect sidecars) — absolute and sorted, through the one walk
 * every census uses (`core/paths.mjs`: `node_modules`, dot-directories and
 * `paths.ignore` skipped). A missing directory is zero files, never a crash;
 * a walk problem is a diagnostic in `diagnostics`, never a throw.
 *
 * @param {object} config the project's (unresolved) config
 * @param {object} [options]
 * @param {string} [options.root] project root a relative `componentsDir`
 *   resolves against (default `process.cwd()`)
 * @param {{existsSync: Function, readdirSync: Function, statSync?: Function}} [options.fs]
 * @returns {{dir: string, files: string[], diagnostics: object[]}} `dir` is
 *   the resolved absolute components directory; `files` are absolute paths in
 *   sorted order
 */
export function findComponentFiles(
  config,
  { root = process.cwd(), fs = defaultFs } = {},
) {
  const { componentsDir, ignore } = resolvePaths(config)
  // The adapter's own default applies when the project sets none (the
  // framework-adapter change): `.tsx` conventions are React's, not the
  // engine's.
  const nonComponentFileSuffixes =
    resolveConventions(config).nonComponentFileSuffixes ??
    REACT_NON_COMPONENT_FILE_SUFFIXES
  const dir = isAbsolute(componentsDir)
    ? componentsDir
    : join(root, componentsDir)
  const diagnostics = []
  const files = collectFilesSorted(dir, [".tsx"], fs, {
    root,
    ignore,
    key: "paths.componentsDir",
    diagnostics,
  }).filter(
    file => !nonComponentFileSuffixes.some(suffix => file.endsWith(suffix)),
  )
  return { dir, files, diagnostics }
}
