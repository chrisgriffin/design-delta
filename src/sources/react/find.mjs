/**
 * find.mjs — the ONE finder both React readers use to decide which function
 * in a file is the component (issue #131).
 *
 * `extract.mjs` (props) and `jsx.mjs` (the rendered tree) each carried their
 * own copy of this search, and the copies disagreed: either could take an
 * exported helper or hook above the component for the component, and the two
 * could pick DIFFERENT exports from the same file, so one contract was
 * compared against one function's props and another function's markup. Both
 * now ask this module and get the same answer.
 *
 * WHAT COUNTS AS AN EXPORTED COMPONENT. Every way a file can export a value
 * is collected, then followed back to a function declared in the same file:
 *
 *   - `export function X`, `export default function X`, an anonymous
 *     `export default function` and a default-exported arrow;
 *   - `export const X = …` — an arrow, a function expression, or a wrapper;
 *   - `export default X` and `export { X }`, `export { X as Y }`,
 *     `export { X as default }`, each followed to `X`'s declaration;
 *   - wrappers around any of those, nested to any depth: `forwardRef(fn)`,
 *     `memo(fn)`, `forwardRef(Inner)`, `memo(forwardRef(...))`,
 *     `export default memo(Chip)` and `Object.assign(Root, {...})`
 *     (`hoc.mjs` knows which calls those are);
 *   - a wrapper this package has never heard of, `factory(fn)` or
 *     `observer(Chip)`: a call is one when it is given a function that renders
 *     markup, or a component declared in the file. What it adds to the props
 *     is unknown, so the entry carries the call as `wrapper`.
 *
 * A name that starts lowercase (`useThing`, `formatLabel`) is never a
 * component: React renders a lowercase tag as a DOM element, so such a
 * function cannot be one. A default export hands its importer no name, so its
 * own is not held against it: `export default function chip()` is a component
 * when it returns markup, and a hook or a factory is not.
 *
 * NAMES. A component is named by its export, with one exception. A file that
 * exports `Root` beside others, and none under its own name, is a namespace: it is read as
 * `Dialog.Root`, from `export * as Dialog from "./dialog"`. Its components are
 * named for the file as well, `DialogRoot`, because every such file has a
 * `Root`; a contract may title one either way.
 *
 * WHICH ONE. When the caller knows the contract's `title`, the component is
 * the export carrying that name (or whose declaration does). Failing that,
 * the default export. Nothing else: a file whose only named component is
 * `CardHeader` does not declare `Card`, and taking it would compare the Card
 * contract against CardHeader's API — the issue #131 bug again. File order
 * never decides it either; a file with no export under the title and no
 * default has no answer, and `null` says so (`componentMissMessage` says
 * which components it does export). Without a title — a file
 * no contract names yet — the export named after the file's basename wins,
 * then the default export, then the first candidate in source order, the one
 * place order is all there is to go on.
 *
 * The props type: a parameter's own annotation is read by the caller; this
 * module supplies the fallback, from a wrapper's type arguments or a
 * `React.FC<P>`-style annotation on the declaration. A component typed any
 * other way beside it, `const Chip: Slotted<ChipProps> = …` or
 * `forwardRef(…) as Polymorphic<"a", ChipProps>`, carries that whole type as
 * `declaredTypeNode`, for the caller to read what it can from.
 */

import { unwrapHoc } from "./hoc.mjs"

// `const X: FC<P> = …` — the annotation names the props type the arrow's own
// parameter then usually omits.
const FUNCTION_COMPONENT_TYPES = new Set([
  "FC",
  "FunctionComponent",
  "VFC",
  "VoidFunctionComponent",
])

// A type reference's name is an EntityName: an identifier or a qualified name.
function lastName(ts, typeName) {
  return ts.isIdentifier(typeName) ? typeName.text : typeName.right.text
}

function annotationPropsType(ts, typeNode) {
  if (!typeNode || !ts.isTypeReferenceNode(typeNode)) return null
  if (!FUNCTION_COMPONENT_TYPES.has(lastName(ts, typeNode.typeName)))
    return null
  return typeNode.typeArguments?.[0] || null
}

const MAKES_AN_ELEMENT = new Set(["createElement", "cloneElement"])

// Whether a function makes an element anywhere in it: what tells a component
// handed to an unknown wrapper from a selector or a store's initializer.
function rendersMarkup(ts, node) {
  return (
    (ts.isCallExpression(node) &&
      MAKES_AN_ELEMENT.has(
        (node.expression.name ?? node.expression).escapedText,
      )) ||
    ts.isJsxElement(node) ||
    ts.isJsxSelfClosingElement(node) ||
    ts.isJsxFragment(node) ||
    Boolean(ts.forEachChild(node, child => rendersMarkup(ts, child)))
  )
}

// Whether a function returns markup itself, not through one it creates: what
// tells a component from a factory that makes components.
function returnsMarkup(ts, fn) {
  const visit = node =>
    !ts.isFunctionLike(node) &&
    (ts.isReturnStatement(node)
      ? Boolean(node.expression && rendersMarkup(ts, node.expression))
      : Boolean(ts.forEachChild(node, visit)))
  return ts.isBlock(fn.body) ? visit(fn.body) : rendersMarkup(ts, fn.body)
}

function hasModifier(ts, node, kind) {
  if (!ts.canHaveModifiers(node)) return false
  return Boolean(
    ts.getModifiers(node)?.some(modifier => modifier.kind === kind),
  )
}

function stripExpression(ts, node) {
  let current = node
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isTypeAssertionExpression?.(current) ||
      ts.isSatisfiesExpression?.(current))
  )
    current = current.expression
  return current
}

// The type an expression is cast to, `T` in `forwardRef(…) as unknown as T`.
function castType(ts, node) {
  let current = node
  while (current && ts.isParenthesizedExpression(current))
    current = current.expression
  return current && ts.isAsExpression(current) ? current.type : undefined
}

// What a component resolved to, with the type written beside it when nothing
// nearer the function gave one.
function withDeclaredType(ts, resolved, typeNode) {
  return {
    ...resolved,
    propsTypeNode: resolved.propsTypeNode || annotationPropsType(ts, typeNode),
    declaredTypeNode: resolved.declaredTypeNode ?? typeNode,
  }
}

// Every top-level function or variable declaration, by its local name.
function localDeclarations(ts, sourceFile) {
  const declarations = new Map()
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body)
      declarations.set(statement.name.text, statement)
    if (ts.isVariableStatement(statement))
      for (const declaration of statement.declarationList.declarations)
        if (ts.isIdentifier(declaration.name))
          declarations.set(declaration.name.text, declaration)
  }
  return declarations
}

function resolveDeclaration(ts, declaration, declarations, seen) {
  if (!declaration || seen.has(declaration)) return null
  seen.add(declaration)
  if (ts.isFunctionDeclaration(declaration)) {
    if (!declaration.body) return null
    return {
      fn: declaration,
      propsTypeNode: null,
      localName: declaration.name?.text,
    }
  }
  // Every other declaration reaching here is a variable declaration with an
  // identifier name: `localDeclarations` and `collectExports` keep no other.
  const resolved = resolveExpression(
    ts,
    declaration.initializer,
    declarations,
    seen,
  )
  if (!resolved) return null
  return {
    ...withDeclaredType(ts, resolved, declaration.type),
    localName: declaration.name.text,
  }
}

// Follow an exported expression back to the function it is. The innermost
// wrapper's type argument wins over an outer one's: it sits next to the
// function it describes.
function resolveExpression(ts, node, declarations, seen) {
  const resolved = resolveUncast(ts, node, declarations, seen)
  return resolved && withDeclaredType(ts, resolved, castType(ts, node))
}

function resolveUncast(ts, node, declarations, seen) {
  const expr = stripExpression(ts, node)
  if (!expr) return null
  if (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr))
    return { fn: expr, propsTypeNode: null, localName: expr.name?.text }
  if (ts.isIdentifier(expr))
    return resolveDeclaration(
      ts,
      declarations.get(expr.text),
      declarations,
      seen,
    )
  const wrapper = unwrapHoc(ts, expr)
  if (!wrapper) return resolveUnknownWrapper(ts, expr, declarations, seen)
  const inner = resolveExpression(ts, wrapper.inner, declarations, seen)
  if (!inner) return null
  return {
    ...inner,
    propsTypeNode: inner.propsTypeNode || wrapper.propsTypeNode,
  }
}

// `factory<Props>(props => <button />)`, `observer(Chip)`: the argument that is
// a component, with the call that wraps it.
function resolveUnknownWrapper(ts, expr, declarations, seen) {
  if (!ts.isCallExpression(expr)) return null
  for (const argument of expr.arguments) {
    const inner = resolveExpression(ts, argument, declarations, seen)
    if (inner && rendersMarkup(ts, inner.fn)) return { ...inner, wrapper: expr }
  }
  return null
}

// Every export in source order, each as `{exportName, isDefault, resolve}`.
function collectExports(ts, sourceFile, declarations) {
  const exports = []
  const add = (exportName, isDefault, resolve) =>
    exports.push({ exportName, isDefault, resolve })

  for (const statement of sourceFile.statements) {
    const exported = hasModifier(ts, statement, ts.SyntaxKind.ExportKeyword)
    const isDefault = hasModifier(ts, statement, ts.SyntaxKind.DefaultKeyword)

    if (ts.isFunctionDeclaration(statement) && exported) {
      add(isDefault ? "default" : statement.name?.text, isDefault, () =>
        resolveDeclaration(ts, statement, declarations, new Set()),
      )
      continue
    }
    if (ts.isVariableStatement(statement) && exported) {
      for (const declaration of statement.declarationList.declarations)
        if (ts.isIdentifier(declaration.name))
          add(declaration.name.text, false, () =>
            resolveDeclaration(ts, declaration, declarations, new Set()),
          )
      continue
    }
    if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      add("default", true, () =>
        resolveExpression(ts, statement.expression, declarations, new Set()),
      )
      continue
    }
    if (
      ts.isExportDeclaration(statement) &&
      !statement.moduleSpecifier &&
      !statement.isTypeOnly &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const specifier of statement.exportClause.elements) {
        if (specifier.isTypeOnly) continue
        const local = (specifier.propertyName || specifier.name).text
        const exportName = specifier.name.text
        add(exportName, exportName === "default", () =>
          resolveDeclaration(
            ts,
            declarations.get(local),
            declarations,
            new Set(),
          ),
        )
      }
    }
  }
  return exports
}

const isPascalCase = name => /^[A-Z]/.test(name)

// `sample-button` / `SampleButton` / `sample_button` -> `samplebutton`.
const squash = text => text.toLowerCase().replace(/[^a-z0-9]/g, "")

// What a file is named for: its own name, or its folder's for an `index`.
function fileBase(fileName) {
  const parts = fileName.replace(/\\/g, "/").split("/")
  const own = parts.at(-1).replace(/\.[^.]+$/, "")
  return own === "index" && parts.length > 1 ? parts.at(-2) : own
}

const pascalCase = text =>
  text
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map(word => word[0].toUpperCase() + word.slice(1))
    .join("")

// Name a namespace file's components for the file too (see the docblock).
function nameForNamespace(components, base) {
  const names = new Set(
    components.flatMap(({ aliases }) => [...aliases.keys()]),
  )
  const own = squash(base)
  if (
    components.length < 2 ||
    !names.has("Root") ||
    [...names].some(name => squash(name) === own)
  )
    return
  const prefix = pascalCase(base)
  for (const component of components) {
    if (!component.name || component.name.startsWith(prefix)) continue
    const full = `${prefix}${component.name}`
    if (names.has(full)) continue
    component.aliases.set(full, {
      ...component.aliases.get(component.name),
      exportName: component.name,
    })
    component.name = full
  }
}

/**
 * Every exported component in `sourceFile`, in source order. One entry per
 * function: `export { Button }` beside `export default Button` is one
 * component, reached under two names, and is reported once (the first way it
 * is exported).
 *
 * Each export keeps its OWN props type and local name. Two exports can wrap
 * one function under different props types (`export const A =
 * forwardRef<El, AProps>(Inner)` beside `export const B = forwardRef<El,
 * BProps>(Inner)`), and the component picked as B must read BProps, not the
 * type of whichever export came first.
 *
 * @returns {Array<{fn: object, propsTypeNode: object|null, name: string|undefined, localName: string|undefined, aliases: Map<string, {propsTypeNode: object|null, localName: string|undefined, wrapper: object|undefined, exportName?: string}>}>}
 *   `name` is the exported identifier for a named export and the declaration's
 *   own name for a default one (undefined when anonymous); `aliases` maps
 *   every name the module exports it under, `default` included, to what that
 *   export resolved to
 */
function findExportedComponents(ts, sourceFile) {
  const declarations = localDeclarations(ts, sourceFile)
  const byFn = new Map()
  for (const entry of collectExports(ts, sourceFile, declarations)) {
    const resolved = entry.resolve()
    if (!resolved) continue
    const name = entry.isDefault ? resolved.localName : entry.exportName
    // The case rule reads only the name an importer receives: a lowercase
    // export name would render as a DOM tag, so it is a helper, not a
    // component. A default export hands the importer no name at all (it
    // names it on import), so what it returns decides instead.
    if (
      !isPascalCase(name ?? "Anonymous") &&
      (!entry.isDefault || !returnsMarkup(ts, resolved.fn))
    )
      continue
    const viaExport = {
      propsTypeNode: resolved.propsTypeNode,
      declaredTypeNode: resolved.declaredTypeNode,
      localName: resolved.localName,
      wrapper: resolved.wrapper,
    }
    // What an unknown wrapper returns is a component of its own, not another
    // name for the one it was given.
    const identity = resolved.wrapper ?? resolved.fn
    const existing = byFn.get(identity)
    if (existing) {
      // Reached again under another name: one component, answering to every
      // name it is exported under, each with its own props type.
      if (!existing.aliases.has(entry.exportName))
        existing.aliases.set(entry.exportName, viaExport)
      continue
    }
    byFn.set(identity, {
      fn: resolved.fn,
      propsTypeNode: resolved.propsTypeNode,
      name,
      localName: resolved.localName,
      aliases: new Map([[entry.exportName, viaExport]]),
    })
  }
  const components = [...byFn.values()]
  nameForNamespace(components, fileBase(sourceFile.fileName))
  return components
}

/**
 * Every component a file exports, by name, each with the contract titles that
 * choose it.
 *
 * @param {object} ts the TypeScript module
 * @param {object} sourceFile
 * @param {string} file the label each row carries
 * @param {string[]} titles the titles of the contracts that name this file
 * @returns {Array<{file: string, name: string|undefined, titles: string[]}>}
 *   `name` is undefined for an anonymous default export
 */
export function exportedComponents(ts, sourceFile, file, titles) {
  const components = findExportedComponents(ts, sourceFile)
  const chosen = titles.map(title => [
    title,
    titledComponent(components, title),
  ])
  return components.map(component => ({
    file,
    name: component.name,
    titles: chosen
      .filter(([, candidate]) => candidate === component)
      .map(([title]) => title),
  }))
}

const exportedAs = (components, name) =>
  components.find(component => component.aliases.has(name))

// The component a contract's title chooses: the export under that name, else
// the default one.
const titledComponent = (components, title) =>
  exportedAs(components, title) ?? exportedAs(components, "default")

/**
 * The component this file declares, chosen as the module docblock says, or
 * null when there is none (or, given a title, none that can be told apart).
 *
 * @param {object} ts the TypeScript module
 * @param {object} sourceFile
 * @param {{title?: string, fileName?: string}} [options] `title` is the
 *   contract's PascalCase title when a contract names this file; `fileName`
 *   the file's path, whose basename breaks a tie when there is no title
 * @returns {{fn: object, propsTypeNode: object|null, declaredTypeNode: object|undefined, name: string|undefined, namedExport: boolean, wrapper: object|undefined, exportName: string|undefined}|null}
 *   `wrapper` is the call of an unknown wrapper around it; `exportName` the
 *   name it is imported by, when a namespace file's component goes by another
 */
export function findComponent(ts, sourceFile, { title, fileName } = {}) {
  const candidates = findExportedComponents(ts, sourceFile)
  if (candidates.length === 0) return null

  // One rule for every choice below: a component is chosen by a name the
  // module exports, and is reported by that export. A declaration's local
  // name is never an export (`export { Select as Root }` exports Root, not
  // Select); it names the component only through `default`, which hands the
  // importer no name of its own.
  // The props type and local name are the picked export's own (see
  // `findExportedComponents`), never the first export's of the same function.
  const pick = (candidate, exportName) => {
    const via = candidate.aliases.get(exportName)
    return {
      fn: candidate.fn,
      propsTypeNode: via.propsTypeNode,
      declaredTypeNode: via.declaredTypeNode,
      name: exportName === "default" ? via.localName : exportName,
      namedExport: exportName !== "default",
      wrapper: via.wrapper,
      exportName: via.exportName,
    }
  }

  if (title) {
    const titled = titledComponent(candidates, title)
    if (!titled) return null
    return pick(titled, titled.aliases.has(title) ? title : "default")
  }

  const base = fileName ? squash(fileBase(fileName)) : null
  if (base)
    for (const candidate of candidates)
      for (const [exportName, via] of candidate.aliases) {
        const name = exportName === "default" ? via.localName : exportName
        if (name && squash(name) === base) return pick(candidate, exportName)
      }
  const defaultExport = exportedAs(candidates, "default")
  if (defaultExport) return pick(defaultExport, "default")
  const [first] = candidates
  return pick(first, first.name)
}

/**
 * Why `findComponent` found nothing, in one sentence both React readers
 * report word for word (issue #155: the two phases' diagnostics collapse only
 * when they agree). A file that exports components, none of them under the
 * contract's title, is told apart from one that exports none at all.
 *
 * @param {object} ts the TypeScript module
 * @param {object} sourceFile
 * @param {string} file the path the diagnostic names
 * @param {string} [title] the contract's title, when a contract names the file
 * @returns {string}
 */
export function componentMissMessage(ts, sourceFile, file, title) {
  const names = findExportedComponents(ts, sourceFile)
    .map(candidate => candidate.name)
    .filter(Boolean)
  if (!title || names.length === 0)
    return `no exported component is declared in ${file}`
  return `no exported component named ${title} is declared in ${file} (it exports ${names.join(", ")})`
}
