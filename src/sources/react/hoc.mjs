/**
 * hoc.mjs — the one place that knows which React higher-order components wrap
 * a component, and where each puts the props type in its type arguments.
 *
 * Both readers in this adapter hit the same wall independently: a component
 * written `export const X = forwardRef<Ref, Props>((props, ref) => …)` is a
 * CALL, not an arrow, so a finder matching only arrows and function
 * expressions does not see it at all. `extract.mjs` reported it as having no
 * props AND no component; `jsx.mjs` reported no component, leaving anatomy
 * blind to it. It then vanished from the contract worklist too (issue #132).
 *
 * Both readers now find the component through one finder (`find.mjs`, issue
 * #131); WHICH CALLS ARE WRAPPERS is this module's one fact, kept apart so a
 * third wrapper is added in one place.
 *
 * THE INDEX IS THE DANGEROUS PART. `forwardRef<TRef, TProps>` puts the props
 * type SECOND, because the ref type comes first; `memo<TProps>` puts it FIRST.
 * Reading the wrong one does not fail loudly — it silently extracts a
 * different type and then reports confident findings against props the
 * component never declared, which is strictly worse than extracting nothing.
 * `__tests__/sources-extract.test.js` pins each index by asserting the actual
 * props read, not merely that a component was found: a test that only checked
 * "something was found" passes with the two transposed.
 *
 * React vocabulary lives ONLY under `sources/react/` (ADR-001 D16), which is
 * why this file is here and not in `core/` or `modules/`.
 */

// Wrapper name -> the position of the props type in its type arguments.
const PROPS_TYPE_INDEX = new Map([
  ["forwardRef", 1],
  ["memo", 0],
])

/**
 * Recognize one wrapper call around a component: `forwardRef(x)` /
 * `memo(x)` and their `React.`-qualified forms, plus `Object.assign(Root,
 * {...})`, the compound-component idiom, which returns its first argument
 * with sub-components attached and so IS that component.
 *
 * Returns the WRAPPED EXPRESSION, never a function: the argument may be an
 * inline function, an identifier naming one declared elsewhere in the file
 * (`forwardRef(Inner)`, `export default memo(Chip)`), or another wrapper
 * (`memo(forwardRef(...))`). Following it back is `find.mjs`'s job, the one
 * finder both readers share (issue #131).
 *
 * @param {object} ts the TypeScript module
 * @param {object} node an expression
 * @returns {{inner: object, propsTypeNode: object|null}|null} the wrapped
 *   expression plus the props type node the wrapper's type arguments name
 *   (null when it carries none, or for `Object.assign`, which has no props
 *   type of its own), or null when this is not a recognized wrapper call
 */
export function unwrapHoc(ts, node) {
  if (!node || !ts.isCallExpression(node)) return null
  const inner = node.arguments?.[0]
  if (!inner) return null

  const callee = node.expression
  if (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === "Object" &&
    callee.name.text === "assign"
  )
    return { inner, propsTypeNode: null }

  const name = ts.isIdentifier(callee)
    ? callee.text
    : ts.isPropertyAccessExpression(callee)
      ? callee.name?.text
      : undefined
  if (!PROPS_TYPE_INDEX.has(name)) return null

  return {
    inner,
    propsTypeNode: node.typeArguments?.[PROPS_TYPE_INDEX.get(name)] || null,
  }
}
