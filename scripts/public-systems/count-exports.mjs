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
 * @returns {string[]} the local name of each, a default export with no name as
 *   `default`; one exported twice is listed once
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
  const names = new Set()
  // `name` is what an importer sees, which is what makes it a component's.
  const add = (local, name = local) => {
    if (COMPONENT_NAME.test(name) && data.get(local) === false) names.add(local)
  }

  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name)
      data.set(statement.name.text, false)
    if (ts.isVariableStatement(statement))
      for (const { name, initializer } of statement.declarationList
        .declarations)
        if (ts.isIdentifier(name)) data.set(name.text, isData(initializer))
  }

  for (const statement of source.statements) {
    if (ts.isExportAssignment(statement)) {
      if (ts.isIdentifier(statement.expression)) add(statement.expression.text)
      else if (!isData(statement.expression)) names.add("default")
    } else if (ts.isExportDeclaration(statement)) {
      if (statement.moduleSpecifier || statement.isTypeOnly) continue
      for (const { propertyName, name, isTypeOnly } of statement.exportClause
        .elements)
        if (!isTypeOnly) {
          const local = (propertyName ?? name).text
          add(local, name.text === "default" ? local : name.text)
        }
    } else if (has(statement, ts.SyntaxKind.ExportKeyword)) {
      if (ts.isFunctionDeclaration(statement))
        if (statement.name) add(statement.name.text)
        else names.add("default")
      if (ts.isVariableStatement(statement))
        for (const { name } of statement.declarationList.declarations)
          if (ts.isIdentifier(name)) add(name.text)
    }
  }
  return [...names]
}
