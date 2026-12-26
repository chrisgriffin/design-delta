/**
 * count-exports.mjs — how many components a file exports, counted without the
 * engine: every exported value with a component's name that is not plainly
 * something else. The engine's own finder is what is being measured, so it
 * cannot also say how much there was to find.
 *
 * It errs high. A value only a type checker could tell from a component counts
 * as one, so the share read is never better than it looks.
 */

import ts from "typescript"

const COMPONENT_NAME = /^[A-Z](?=.*[a-z])/
const MAKES_A_CONTEXT = /^(?:\w+\.)?create\w*Context\b/

function isData(node) {
  if (!node) return true
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node))
    return isData(node.expression)
  return (
    ts.isObjectLiteralExpression(node) ||
    ts.isArrayLiteralExpression(node) ||
    ts.isLiteralExpression(node) ||
    ts.isNewExpression(node) ||
    (ts.isCallExpression(node) && MAKES_A_CONTEXT.test(node.getText()))
  )
}

const has = (statement, kind) =>
  Boolean(statement.modifiers?.some(modifier => modifier.kind === kind))

/**
 * @param {string} fileName
 * @param {string} text
 * @returns {Map<string, Set<string>>} each by its local name, a default
 *   export with no name as `default`, to every name it is known by: the local
 *   one, each it is exported as, that name after the file's (`Root` in
 *   `dialog.tsx` is `DialogRoot`), and for a nameless default the file's alone;
 *   one exported twice is listed once
 */
export function countableExports(fileName, text) {
  const source = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const data = new Map()
  const found = new Map()
  const known = (local, ...names) => {
    const all = found.get(local) ?? new Set([local])
    for (const name of names) all.add(name)
    found.set(local, all)
  }
  // `name` is what an importer sees, which is what makes it a component's.
  const add = (local, name = local) => {
    if (COMPONENT_NAME.test(name) && data.get(local) === false)
      known(local, name, `${fromFile(fileName)}${name}`)
  }
  const nameless = () => known("default", fromFile(fileName))
  const declares = statement =>
    ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)

  for (const statement of source.statements) {
    if (declares(statement) && statement.name)
      data.set(statement.name.text, false)
    if (ts.isVariableStatement(statement))
      for (const { name, initializer } of statement.declarationList
        .declarations)
        if (ts.isIdentifier(name)) data.set(name.text, isData(initializer))
  }

  for (const statement of source.statements) {
    if (ts.isExportAssignment(statement)) {
      if (ts.isIdentifier(statement.expression)) add(statement.expression.text)
      else if (!isData(statement.expression)) nameless()
    } else if (ts.isExportDeclaration(statement)) {
      if (statement.moduleSpecifier || statement.isTypeOnly) continue
      for (const { propertyName, name, isTypeOnly } of statement.exportClause
        .elements)
        if (!isTypeOnly) {
          const local = (propertyName ?? name).text
          add(local, name.text === "default" ? local : name.text)
        }
    } else if (has(statement, ts.SyntaxKind.ExportKeyword)) {
      if (declares(statement))
        if (statement.name) add(statement.name.text)
        else nameless()
      if (ts.isVariableStatement(statement))
        for (const { name } of statement.declarationList.declarations)
          if (ts.isIdentifier(name)) add(name.text)
    }
  }
  return found
}

// A file's name as a title spells it: `date-picker.tsx` → `DatePicker`.
function fromFile(fileName) {
  return fileName
    .slice(fileName.lastIndexOf("/") + 1)
    .replace(/\.tsx$/, "")
    .split(/[-._]/)
    .filter(Boolean)
    .map(part => part[0].toUpperCase() + part.slice(1))
    .join("")
}
