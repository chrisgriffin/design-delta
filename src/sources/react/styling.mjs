/**
 * styling.mjs — how a component's file sets styling, read from its own
 * source (issue #216).
 *
 * The styles check reads the stylesheet a contract names. A component styled
 * with utility classes, inline styles or styles written in script has none,
 * and used to pass in silence. This census says which of those a file sets,
 * and which stylesheets it imports, so the check can say the styling was not
 * read.
 *
 * A caller's own value passed through is not the component's styling:
 * `className={className}` and `className={cn(className)}` count for nothing,
 * `className={cn("p-4", className)}` does. Which one a name holds is read
 * from where the name is bound, never from how it is spelled: a parameter is
 * the caller's, an import or a value computed in the file is the component's.
 *
 * Syntax only: one parse per file, no program and no types.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { compareStrings } from "../../core/text.mjs"
import { resolveTypeScript } from "./extract.mjs"
import { findReturnedCandidates } from "./jsx.mjs"

const CLASS_NAMES = "class names"
const INLINE = "inline styles"
const IN_SCRIPT = "styles written in script"

const ATTRIBUTES = new Map([
  ["class", CLASS_NAMES],
  ["className", CLASS_NAMES],
  ["style", INLINE],
  ["css", IN_SCRIPT],
  ["sx", IN_SCRIPT],
  ["tw", IN_SCRIPT],
])

// What writes styles in script: `styled.a`…``, `styled(Link)({…})`,
// `stylex.props(…)`.
const SCRIPT_STYLERS = new Set(["styled", "css", "stylex"])

// Functions whose result holds only what they are given.
const PASS_ON = new Set([
  "cn",
  "cx",
  "clsx",
  "classNames",
  "classnames",
  "twMerge",
  "twJoin",
  "useMemo",
  "useState",
])

const SETTERS = ["EqualsToken", "PlusEqualsToken"]
const VALUELESS = ["NullKeyword", "ThisKeyword", "TrueKeyword", "FalseKeyword"]

const ELEMENT_FACTORIES = new Set(["createElement", "cloneElement"])

const kindOf = name =>
  ATTRIBUTES.get(name) ?? (name.endsWith("ClassName") ? CLASS_NAMES : undefined)

// `cn` for both `cn(…)` and `utils.cn(…)`.
function calleeName(ts, call) {
  const callee = call.expression
  return ts.isPropertyAccessExpression(callee) ? callee.name.text : callee.text
}

// `styled.a`, `styled(Link).attrs(…)`, `css`: the identifier it all hangs off.
function calleeRoot(ts, node) {
  let current = node
  while (ts.isPropertyAccessExpression(current) || ts.isCallExpression(current))
    current = current.expression
  return current.text
}

// The value a bound name starts from, beside its own defaults. A parameter
// has none (the caller's), except in a `list.map(item => …)` callback, where
// it is an item of the list.
function boundValue(ts, declaration) {
  if (ts.isVariableDeclaration(declaration)) {
    const statement = declaration.parent.parent
    return ts.isForOfStatement(statement)
      ? statement.expression
      : declaration.initializer
  }
  const call = declaration.parent.parent
  return ts.isCallExpression(call) && calleeName(ts, call) === "map"
    ? call.expression.expression
    : undefined
}

/**
 * Every name the file binds: `{scope, own, values}` per binding, where `own`
 * marks an import or a declared function, and `values` are the expressions
 * the name may hold. Returns the lookup from an identifier to its binding,
 * nearest scope first; a global has none.
 */
function bindingsOf(ts, sourceFile) {
  const byName = new Map()
  const bind = (name, binding) => {
    byName.set(name, [...(byName.get(name) ?? []), binding])
    return binding
  }
  const bindPattern = (name, scope, values) => {
    if (ts.isIdentifier(name)) return bind(name.text, { scope, values })
    for (const element of name.elements)
      if (ts.isBindingElement(element))
        bindPattern(element.name, scope, [...values, element.initializer])
  }
  const bindingOf = identifier => {
    const candidates = byName.get(identifier.text) ?? []
    for (let scope = identifier; scope; scope = scope.parent) {
      const found = candidates.find(binding => binding.scope === scope)
      if (found) return found
    }
    return undefined
  }

  const assignments = []
  const visit = (node, scope) => {
    if (ts.isVariableDeclaration(node) || ts.isParameter(node))
      bindPattern(node.name, scope, [boundValue(ts, node), node.initializer])
    else if (
      ts.isImportClause(node) ||
      ts.isImportSpecifier(node) ||
      ts.isNamespaceImport(node) ||
      ts.isFunctionDeclaration(node) ||
      ts.isClassDeclaration(node) ||
      ts.isEnumDeclaration(node)
    ) {
      if (node.name) bind(node.name.text, { scope, own: true, values: [] })
    } else if (
      ts.isBinaryExpression(node) &&
      SETTERS.some(kind => node.operatorToken.kind === ts.SyntaxKind[kind]) &&
      ts.isIdentifier(node.left)
    )
      assignments.push(node)
    const inner =
      ts.isFunctionLike(node) || ts.isBlock(node) || ts.isForOfStatement(node)
        ? node
        : scope
    ts.forEachChild(node, child => visit(child, inner))
  }
  visit(sourceFile, sourceFile)
  // `let className` set later holds whatever it is set to.
  for (const { left, right } of assignments) bindingOf(left)?.values.push(right)
  return bindingOf
}

// Whether an expression holds a value of the component's own, rather than
// only one its caller passed in. `seen` stops a name bound to itself.
function holdsOwnValue(ts, node, bindingOf, seen = new Set()) {
  const any = nodes =>
    nodes.some(child => child && holdsOwnValue(ts, child, bindingOf, seen))
  if (ts.isStringLiteralLike(node)) return node.text.trim() !== ""
  if (ts.isIdentifier(node)) {
    const binding = bindingOf(node)
    if (!binding || seen.has(binding)) return false
    seen.add(binding)
    return binding.own === true || any(binding.values)
  }
  if (ts.isConditionalExpression(node))
    return any([node.whenTrue, node.whenFalse])
  if (ts.isBinaryExpression(node))
    return node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
      ? any([node.right])
      : any([node.left, node.right])
  if (ts.isObjectLiteralExpression(node))
    return node.properties.some(
      property =>
        !ts.isSpreadAssignment(property) || any([property.expression]),
    )
  if (ts.isArrayLiteralExpression(node)) return any([...node.elements])
  if (ts.isFunctionLike(node)) return any(findReturnedCandidates(ts, node))
  if (ts.isCallExpression(node))
    return PASS_ON.has(calleeName(ts, node))
      ? any([...node.arguments])
      : any([node.expression, ...node.arguments])
  if (ts.isTemplateExpression(node))
    return (
      [node.head, ...node.templateSpans.map(span => span.literal)].some(
        part => part.text.trim() !== "",
      ) || any(node.templateSpans.map(span => span.expression))
    )
  // `props.className`, `s[size]`, `(x as string)!`, `...inputs`: whatever
  // the value it is read from is.
  if (node.expression) return any([node.expression])
  return !VALUELESS.some(kind => node.kind === ts.SyntaxKind[kind])
}

function attributeValue(ts, attribute) {
  const { initializer } = attribute
  return initializer && ts.isJsxExpression(initializer)
    ? initializer.expression
    : initializer
}

// The kind of styling an object's property sets: `className` in any object
// spread into an element, and every styling prop in one handed to
// `createElement` or `cloneElement`. A `style` key anywhere else means
// something else (a number format's, say).
function propertyKind(ts, property) {
  const name = property.name.text
  const call = property.parent.parent
  return name === "className" ||
    (ts.isCallExpression(call) && ELEMENT_FACTORIES.has(calleeName(ts, call)))
    ? kindOf(name ?? "")
    : undefined
}

function stylingOf(ts, sourceFile) {
  const bindingOf = bindingsOf(ts, sourceFile)
  const found = new Set()
  const record = (kind, value) => {
    if (kind && value && holdsOwnValue(ts, value, bindingOf)) found.add(kind)
  }
  const visit = node => {
    if (ts.isJsxAttribute(node))
      record(kindOf(node.name.getText(sourceFile)), attributeValue(ts, node))
    else if (ts.isPropertyAssignment(node))
      record(propertyKind(ts, node), node.initializer)
    else if (ts.isShorthandPropertyAssignment(node))
      record(propertyKind(ts, node), node.name)
    else if (
      (ts.isTaggedTemplateExpression(node) || ts.isCallExpression(node)) &&
      SCRIPT_STYLERS.has(calleeRoot(ts, node.tag ?? node.expression))
    )
      found.add(IN_SCRIPT)
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return [...found].sort(compareStrings)
}

// The stylesheets a file imports, as written: what its contract could name.
function stylesheetImports(ts, sourceFile) {
  return sourceFile.statements
    .filter(
      statement =>
        ts.isImportDeclaration(statement) &&
        /\.(css|scss|sass|less)$/.test(statement.moduleSpecifier.text),
    )
    .map(statement => statement.moduleSpecifier.text)
}

/**
 * How each file sets styling.
 *
 * @param {string[]} files paths relative to `root`, as a contract names them
 * @param {object} options
 * @param {string} options.root
 * @param {object} [options.ts] an already-loaded `typescript`, injectable
 * @param {string} [options.tsModuleName] see `resolveTypeScript`
 * @param {{readFileSync: Function}} [options.fs]
 * @returns {{skipped: string|null, files: Array<{file: string, styling: string[], stylesheets: string[]}>}}
 *   one entry per file that sets styling or imports a stylesheet, sorted; a
 *   file that cannot be read has none, and the props census already reports
 *   it. `skipped` says why nothing was read when `typescript` is missing.
 */
export function censusStyling(
  files,
  { root, ts: injectedTs, tsModuleName, fs = { readFileSync } },
) {
  if (files.length === 0) return { skipped: null, files: [] }
  const { ts, message } = resolveTypeScript({
    ts: injectedTs,
    tsModuleName,
    root,
    surface: "unread styling",
  })
  if (!ts) return { skipped: message, files: [] }

  const censused = []
  for (const file of [...new Set(files)].sort(compareStrings)) {
    let text
    try {
      text = fs.readFileSync(join(root, file), "utf8")
    } catch {
      continue
    }
    const sourceFile = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    )
    const styling = stylingOf(ts, sourceFile)
    const stylesheets = stylesheetImports(ts, sourceFile)
    if (styling.length > 0 || stylesheets.length > 0)
      censused.push({ file, styling, stylesheets })
  }
  return { skipped: null, files: censused }
}
