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
 *     is unknown, so the entry carries the call as `wrapper`;
 *   - a call given no function at all, `styled("div")`, `withPart(Base.Item)`
 *     or a call to a function of the same file that returns a component. The
 *     first two only when the file names the props type, which is all that
 *     tells them from `createStore("cart")`. Nothing here says what such a
 *     component renders, so its entry is marked `built`.
 *
 * A name that starts lowercase (`useThing`, `formatLabel`) is never a
 * component: React renders a lowercase tag as a DOM element, so such a
 * function cannot be one. A default export hands its importer no name, so its
 * own is not held against it: `export default function chip()` is a
 * component, whatever it renders through (a variable, a helper), unless it is
 * a hook (`use…`) or a factory, returning a function or an object of them.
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

// React's own rule for a hook's name: `use`, then the end or a capital.
const HOOK_NAME = /^use(?:[A-Z0-9]|$)/

// Every expression a function can return, nested functions' own left out.
function returnedExpressions(ts, fn) {
  if (!ts.isBlock(fn.body)) return [fn.body]
  const found = []
  const visit = node => {
    if (ts.isFunctionLike(node)) return
    if (ts.isReturnStatement(node)) {
      if (node.expression) found.push(node.expression)
      return
    }
    ts.forEachChild(node, visit)
  }
  ts.forEachChild(fn.body, visit)
  return found
}

// Whether an expression is a function: one written there, or a known
// wrapper's call around one.
const isFunctionValue = (ts, node) => {
  const expr = stripExpression(ts, node)
  return Boolean(
    expr &&
    (ts.isArrowFunction(expr) ||
      ts.isFunctionExpression(expr) ||
      unwrapHoc(ts, expr)),
  )
}

// The names a function's body binds to functions of its own.
function innerFunctionNames(ts, fn) {
  const names = new Set()
  if (!ts.isBlock(fn.body)) return names
  const visit = node => {
    if (ts.isFunctionDeclaration(node) && node.name) names.add(node.name.text)
    else if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      isFunctionValue(ts, node.initializer)
    )
      names.add(node.name.text)
    if (!ts.isFunctionLike(node)) ts.forEachChild(node, visit)
  }
  ts.forEachChild(fn.body, visit)
  return names
}

// Whether a function makes components rather than being one: it returns a
// function, or an object or array holding one.
function isFactory(ts, fn) {
  const inner = innerFunctionNames(ts, fn)
  const makesOne = node => {
    const expr = stripExpression(ts, node)
    if (ts.isIdentifier(expr)) return inner.has(expr.text)
    if (ts.isObjectLiteralExpression(expr))
      return expr.properties.some(property =>
        ts.isShorthandPropertyAssignment(property)
          ? inner.has(property.name.text)
          : ts.isPropertyAssignment(property)
            ? makesOne(property.initializer)
            : ts.isMethodDeclaration(property),
      )
    if (ts.isArrayLiteralExpression(expr)) return expr.elements.some(makesOne)
    return isFunctionValue(ts, expr)
  }
  return returnedExpressions(ts, fn).some(makesOne)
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

// Every function, variable or type a file or a block declares at its own top
// level, by its local name. A type goes under `type <Name>`, since a type and
// a value may share a name, and is kept as the identifier that names it.
function localDeclarations(ts, { statements }) {
  const declarations = new Map()
  const addType = name => declarations.set(typeKey(name.text), name)
  for (const statement of statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body)
      declarations.set(statement.name.text, statement)
    if (
      ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement)
    )
      addType(statement.name)
    if (ts.isImportDeclaration(statement))
      for (const { name } of statement.importClause?.namedBindings?.elements ??
        [])
        addType(name)
    if (ts.isVariableStatement(statement))
      for (const declaration of statement.declarationList.declarations)
        if (ts.isIdentifier(declaration.name))
          declarations.set(declaration.name.text, declaration)
  }
  return declarations
}

const typeKey = name => `type ${name}`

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
  const name = declaration.name.text
  let resolved =
    resolveExpression(ts, declaration.initializer, declarations, seen) ??
    resolveBuilt(ts, declaration, declarations, seen)
  if (!resolved) return null
  // A built component under a name of its own, `const Next = memo(Icon)`.
  if (resolved.localName !== name)
    resolved = besideBuilt(ts, resolved, {
      propsTypeNode: declarations.get(typeKey(`${name}Props`)),
      declaredTypeNode: declaration.type,
    })
  return {
    ...withDeclaredType(ts, resolved, declaration.type),
    localName: name,
  }
}

// Follow an exported expression back to the function it is. The innermost
// wrapper's type argument wins over an outer one's: it sits next to the
// function it describes.
function resolveExpression(ts, node, declarations, seen) {
  const resolved = resolveUncast(ts, node, declarations, seen)
  const cast = castType(ts, node)
  return (
    resolved &&
    withDeclaredType(
      ts,
      besideBuilt(ts, resolved, { declaredTypeNode: cast }),
      cast,
    )
  )
}

// A built component the file names again, through a call, a cast or a
// declaration of its own: the type written there is that export's own, and
// comes before any the component it was built from carries.
function besideBuilt(ts, resolved, { propsTypeNode, declaredTypeNode }) {
  if (!resolved.built || !(propsTypeNode || declaredTypeNode)) return resolved
  return {
    ...resolved,
    propsTypeNode:
      propsTypeNode || annotationPropsType(ts, declaredTypeNode) || null,
    declaredTypeNode: declaredTypeNode ?? resolved.declaredTypeNode,
  }
}

// The one props type a call's type arguments name, `withPart<El, PartProps>`.
function givenPropsType(ts, call) {
  const given = call.typeArguments?.filter(node => namesProps(ts, node)) ?? []
  return given.length === 1 ? given[0] : undefined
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
    if (inner && (inner.built || rendersMarkup(ts, inner.fn)))
      return {
        ...besideBuilt(ts, inner, { propsTypeNode: givenPropsType(ts, expr) }),
        wrapper: expr,
      }
  }
  return null
}

const TAG_NAME = /^[a-z][a-z0-9-]*$/

// A call that makes a context, `createSafeContext("dialog")`: the string is
// its name, not a tag. `withContext("div")` takes a component's place in one.
const MAKES_A_CONTEXT = /^(?!with[A-Z]).*Context$/

// `"div"`, `Chip` or `Primitive.Root`: what a library's call makes a component
// from when it is given no function.
function isTagOrComponent(ts, node) {
  if (!node) return false
  if (ts.isStringLiteral(node)) return TAG_NAME.test(node.text)
  const name = ts.isPropertyAccessExpression(node) ? node.name : node
  return ts.isIdentifier(name) && isPascalCase(name.text)
}

const isContextType = (ts, typeNode) =>
  typeNode &&
  ts.isTypeReferenceNode(typeNode) &&
  lastName(ts, typeNode.typeName) === "Context"

// Whether a type is a props type by its name, or is written around one:
// `ChipProps`, `FC<ChipProps>`.
function namesProps(ts, typeNode) {
  if (!typeNode || !ts.isTypeReferenceNode(typeNode)) return false
  return (
    lastName(ts, typeNode.typeName).endsWith("Props") ||
    Boolean(typeNode.typeArguments?.some(argument => namesProps(ts, argument)))
  )
}

// `const Card = styled("div")`, `const Next = makeEdge({…})`: a component its
// file never writes out as a function. The type beside it is the only record
// of its props, so it comes before one read inside the function that made it.
function resolveBuilt(ts, declaration, declarations, seen) {
  const { name, initializer, type } = declaration
  const call = stripExpression(ts, initializer)
  if (!call || !ts.isCallExpression(call)) return null
  if (!isPascalCase(name.text)) return null
  const callee = call.expression.name ?? call.expression
  const declaredTypeNode = castType(ts, initializer) ?? type
  if (MAKES_A_CONTEXT.test(callee.text) || isContextType(ts, declaredTypeNode))
    return null

  const propsTypeNode =
    givenPropsType(ts, call) ?? declarations.get(typeKey(`${name.text}Props`))
  const returned = returnedComponent(ts, call.expression, declarations, seen)
  // `madeBy` is what tells one built component from another: two calls that
  // give no function, or return the same one, still make two.
  const built = {
    built: true,
    wrapper: call,
    madeBy: call,
    localName: name.text,
  }
  if (returned)
    return besideBuilt(
      ts,
      { ...returned, ...built },
      { propsTypeNode, declaredTypeNode },
    )
  if (!isTagOrComponent(ts, call.arguments[0])) return null
  if (!propsTypeNode && !namesProps(ts, declaredTypeNode)) return null
  return { ...built, fn: null, propsTypeNode, declaredTypeNode }
}

// The component a function of this file returns, or null.
function returnedComponent(ts, callee, declarations, seen) {
  const declared = ts.isIdentifier(callee) && declarations.get(callee.text)
  if (!declared) return null
  const maker = declared.initializer
    ? stripExpression(ts, declared.initializer)
    : declared
  if (!ts.isFunctionLike(maker)) return null
  const inside = ts.isBlock(maker.body)
    ? new Map([...declarations, ...localDeclarations(ts, maker.body)])
    : declarations
  for (const expression of returnedExpressions(ts, maker)) {
    const found = resolveExpression(ts, expression, inside, seen)
    if (found && (found.built || rendersMarkup(ts, found.fn))) return found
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

// The names a declaration binds: one, or each in `const { Root, Item } = …`.
const boundNames = (ts, name) =>
  ts.isIdentifier(name)
    ? [name.text]
    : name.elements.flatMap(element =>
        element.name ? boundNames(ts, element.name) : [],
      )

/**
 * Every value a file exports, component or not, by name.
 *
 * @param {object} ts the TypeScript module
 * @param {object} sourceFile
 * @returns {{names: string[], from: string[]}|null} `from` are the files
 *   whose every export it passes on (`export * from`); null for a file whose
 *   exports have no names to read (`export =`, or none at all, as CommonJS)
 */
export function exportedNames(ts, sourceFile) {
  const names = []
  const from = []
  for (const statement of sourceFile.statements) {
    if (ts.isExportAssignment(statement)) {
      if (statement.isExportEquals) return null
      names.push("default")
    } else if (ts.isExportDeclaration(statement)) {
      const { exportClause: clause, moduleSpecifier } = statement
      if (!clause) from.push(moduleSpecifier.text)
      else if (ts.isNamespaceExport(clause)) names.push(clause.name.text)
      else names.push(...clause.elements.map(({ name }) => name.text))
    } else if (hasModifier(ts, statement, ts.SyntaxKind.ExportKeyword)) {
      if (hasModifier(ts, statement, ts.SyntaxKind.DefaultKeyword))
        names.push("default")
      else if (ts.isVariableStatement(statement))
        for (const { name } of statement.declarationList.declarations)
          names.push(...boundNames(ts, name))
      // `export class {}` mid-edit parses with no name (or an empty one): no binding.
      else if (statement.name?.text) names.push(statement.name.text)
    }
  }
  return names.length + from.length > 0 ? { names, from } : null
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
    // A default-exported part is imported as the default, under any name.
    const key = component.aliases.has(component.name)
      ? component.name
      : "default"
    const via = component.aliases.get(key)
    component.aliases.set(full, { ...via, exportName: key })
    if (key === "default") component.aliases.set(key, { ...via, name: full })
    component.name = full
  }
}

// `export function Foo` beside `export default observer(Foo)`: the default
// export is another name for Foo, not a second component also called Foo,
// which no contract title could ever choose over the named one. A built
// component is the same one only when the same call made it.
function foldWrappedDefaults(components) {
  return components.filter(component => {
    if (component.aliases.size !== 1 || !component.aliases.has("default"))
      return true
    const named = components.find(
      other =>
        other !== component &&
        other.source === component.source &&
        other.aliases.has(component.name),
    )
    if (!named) return true
    named.aliases.set("default", component.aliases.get("default"))
    return false
  })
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
 * @returns {Array<{fn: object, propsTypeNode: object|null, name: string|undefined, localName: string|undefined, aliases: Map<string, {propsTypeNode: object|null, localName: string|undefined, wrapper: object|undefined, exportName?: string, name?: string}>}>}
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
    // names it on import), so only a hook's name or a factory's return
    // rules it out.
    if (
      !isPascalCase(name ?? "Anonymous") &&
      (!entry.isDefault ||
        HOOK_NAME.test(name) ||
        (resolved.fn && isFactory(ts, resolved.fn)))
    )
      continue
    const viaExport = {
      propsTypeNode: resolved.propsTypeNode,
      declaredTypeNode: resolved.declaredTypeNode,
      localName: resolved.localName,
      wrapper: resolved.wrapper,
      built: resolved.built,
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
      source: resolved.built ? resolved.madeBy : resolved.fn,
      propsTypeNode: resolved.propsTypeNode,
      name,
      localName: resolved.localName,
      aliases: new Map([[entry.exportName, viaExport]]),
    })
  }
  const components = foldWrappedDefaults([...byFn.values()])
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
 * @returns {{fn: object|null, propsTypeNode: object|null, declaredTypeNode: object|undefined, name: string|undefined, namedExport: boolean, wrapper: object|undefined, built: true|undefined, exportName: string|undefined}|null}
 *   `wrapper` is the call of an unknown wrapper around it; `built` says a call
 *   made it, so what it renders is not known, and `fn` is null when no function
 *   was given or found; `propsTypeNode` is then the type beside it, which can
 *   be the identifier that names it; `exportName` is the name it is imported
 *   by, when a namespace file's component goes by another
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
    const imported = via.exportName ?? exportName
    return {
      fn: candidate.fn,
      propsTypeNode: via.propsTypeNode,
      declaredTypeNode: via.declaredTypeNode,
      name: exportName === "default" ? (via.name ?? via.localName) : exportName,
      namedExport: imported !== "default",
      wrapper: via.wrapper,
      built: via.built,
      exportName: imported === "default" ? undefined : via.exportName,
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
