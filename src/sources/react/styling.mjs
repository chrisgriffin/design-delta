/**
 * styling.mjs — how a component's file sets styling, read from its own
 * source (issue #216).
 *
 * The styles check reads the stylesheet a contract names. A component styled
 * with utility classes, inline styles or styles written in script has none,
 * and used to pass in silence. This census says which of those a file sets,
 * so the check can say the styling was not read.
 *
 * A caller's own value passed through is not the component's styling:
 * `className={className}` and `className={cn(className)}` count for nothing,
 * `className={cn("p-4", className)}` does. A name bound to a computed value
 * in the same file (`const className = cn("p-4")`) is the component's own.
 *
 * Syntax only: one parse per file, no program and no types.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { compareStrings } from "../../core/text.mjs"
import { resolveTypeScript } from "./extract.mjs"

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

// The functions that write styles in script: `styled.a`…``, `styled(Link)({…})`.
const SCRIPT_STYLERS = new Set(["styled", "css"])

const kindOf = name =>
  ATTRIBUTES.get(name) ?? (name.endsWith("ClassName") ? CLASS_NAMES : undefined)

// The names a file binds to a value it computes itself, as opposed to a
// parameter or a destructured prop.
function ownNames(ts, sourceFile) {
  const names = new Set()
  const visit = node => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer
    )
      names.add(node.name.text)
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return names
}

// Whether an expression holds a value of the component's own, rather than
// only one its caller passed in.
function holdsOwnValue(ts, node, own) {
  const any = nodes => nodes.some(child => holdsOwnValue(ts, child, own))
  if (ts.isStringLiteralLike(node)) return node.text.trim() !== ""
  if (ts.isIdentifier(node))
    return (
      own.has(node.text) || !(kindOf(node.text) || node.text === "undefined")
    )
  if (ts.isPropertyAccessExpression(node)) return !kindOf(node.name.text)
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
  if (ts.isCallExpression(node))
    return node.arguments.length === 0 || any([...node.arguments])
  if (ts.isTemplateExpression(node))
    return (
      [node.head, ...node.templateSpans.map(span => span.literal)].some(
        part => part.text.trim() !== "",
      ) || any(node.templateSpans.map(span => span.expression))
    )
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node)
  )
    return holdsOwnValue(ts, node.expression, own)
  return node.kind !== ts.SyntaxKind.NullKeyword
}

function attributeValue(ts, attribute) {
  const { initializer } = attribute
  return initializer && ts.isJsxExpression(initializer)
    ? initializer.expression
    : initializer
}

// `styled.a`, `styled(Link).attrs(…)`, `css`: the identifier it all hangs off.
function calleeRoot(ts, node) {
  let current = node
  while (ts.isPropertyAccessExpression(current) || ts.isCallExpression(current))
    current = current.expression
  return ts.isIdentifier(current) ? current.text : undefined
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

function stylingOf(ts, sourceFile) {
  const own = ownNames(ts, sourceFile)
  const found = new Set()
  const visit = node => {
    if (ts.isJsxAttribute(node)) {
      const kind = kindOf(node.name.getText(sourceFile))
      const value = kind && attributeValue(ts, node)
      if (value && holdsOwnValue(ts, value, own)) found.add(kind)
    } else if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "className"
    ) {
      if (holdsOwnValue(ts, node.initializer, own)) found.add(CLASS_NAMES)
    } else if (
      (ts.isTaggedTemplateExpression(node) &&
        SCRIPT_STYLERS.has(calleeRoot(ts, node.tag))) ||
      (ts.isCallExpression(node) &&
        SCRIPT_STYLERS.has(calleeRoot(ts, node.expression)))
    )
      found.add(IN_SCRIPT)
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return [...found].sort(compareStrings)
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
 *   one entry per file that sets any, sorted, with the stylesheets it
 *   imports; a file that cannot be read has none, and the props census
 *   already reports it. `skipped` says why nothing was read when
 *   `typescript` is missing.
 */
export function censusStyling(
  files,
  { root, ts: injectedTs, tsModuleName, fs = { readFileSync } },
) {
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
      false,
      ts.ScriptKind.TSX,
    )
    const styling = stylingOf(ts, sourceFile)
    if (styling.length > 0)
      censused.push({
        file,
        styling,
        stylesheets: stylesheetImports(ts, sourceFile),
      })
  }
  return { skipped: null, files: censused }
}
