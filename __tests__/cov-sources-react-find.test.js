/**
 * cov-sources-react-find.test.js — the React component finder, its wrapper
 * recognizer, and the two small DOM/JSX text helpers, driven directly with
 * parsed source so every branch is pinned by an outcome.
 */

import { domAttributeName } from "../src/sources/react/dom-attributes.mjs"
import { loadTypeScript } from "../src/sources/react/extract.mjs"
import {
  componentMissMessage,
  findComponent,
} from "../src/sources/react/find.mjs"
import { unwrapHoc } from "../src/sources/react/hoc.mjs"
import { decodeJsxEntities } from "../src/sources/react/jsx-entities.mjs"

const ts = loadTypeScript()

const parse = (text, name = "Sample.tsx") =>
  ts.createSourceFile(
    name,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )

// The single expression of `const x = <expr>` in a parsed snippet.
const expression = text =>
  parse(`const x = ${text}`).statements[0].declarationList.declarations[0]
    .initializer

const propsText = found => found?.propsTypeNode?.getText() ?? null

describe("unwrapHoc", () => {
  it("returns null for no node and for a non-call", () => {
    expect(unwrapHoc(ts, undefined)).toBeNull()
    expect(unwrapHoc(ts, expression("obj.prop"))).toBeNull()
  })

  it("returns null for a wrapper call with no argument", () => {
    expect(unwrapHoc(ts, expression("memo()"))).toBeNull()
  })

  it("returns null for a callee that is neither a name nor a member", () => {
    expect(unwrapHoc(ts, expression("fns[0](Inner)"))).toBeNull()
  })

  it("returns null for a call that is not a known wrapper", () => {
    expect(unwrapHoc(ts, expression("makeThing(Inner)"))).toBeNull()
  })

  it("reads the props type at each wrapper's own index", () => {
    const fwd = unwrapHoc(ts, expression("forwardRef<El, Props>(Inner)"))
    expect(fwd.inner.getText()).toBe("Inner")
    expect(fwd.propsTypeNode.getText()).toBe("Props")
    const memo = unwrapHoc(ts, expression("React.memo<MemoProps>(Inner)"))
    expect(memo.propsTypeNode.getText()).toBe("MemoProps")
    expect(unwrapHoc(ts, expression("memo(Inner)")).propsTypeNode).toBeNull()
  })
})

describe("findComponent", () => {
  it("returns null when nothing is exported", () => {
    expect(findComponent(ts, parse("const Sample = () => null"))).toBeNull()
  })

  it("works with no options and no file name", () => {
    const found = findComponent(
      ts,
      parse("export const Alpha = () => null\nexport const Beta = () => null"),
    )
    expect(found).toMatchObject({ name: "Alpha", namedExport: true })
  })

  it("reads the props type from a bare FC annotation", () => {
    const found = findComponent(
      ts,
      parse("export const Sample: FC<SampleProps> = p => null"),
    )
    expect(propsText(found)).toBe("SampleProps")
  })

  it("reads no props type from a non-component or argument-less annotation", () => {
    expect(
      propsText(
        findComponent(ts, parse("export const Sample: Thing<P> = p => null")),
      ),
    ).toBeNull()
    expect(
      propsText(
        findComponent(ts, parse("export const Sample: FC = p => null")),
      ),
    ).toBeNull()
  })

  it("skips top-level statements that carry no modifiers", () => {
    const found = findComponent(
      ts,
      parse("setup()\nexport const Sample = () => null"),
    )
    expect(found.name).toBe("Sample")
  })

  it("looks through parentheses, casts and non-null assertions", () => {
    const found = findComponent(
      ts,
      parse("export const Sample = ((p => null) as any)!"),
    )
    expect(found.fn.kind).toBe(ts.SyntaxKind.ArrowFunction)
  })

  it("ignores destructured declarations, local and exported", () => {
    const found = findComponent(
      ts,
      parse(
        "const { Inner } = lib\nexport const { Other } = lib\nexport const Sample = () => null",
      ),
    )
    expect(found.name).toBe("Sample")
  })

  it("skips an overload signature and keeps the implementation", () => {
    const found = findComponent(
      ts,
      parse(
        "export function Sample(p: A): null\nexport function Sample(p) { return null }",
      ),
    )
    expect(found.fn.body).toBeDefined()
    expect(found.name).toBe("Sample")
  })

  it("skips exports that resolve to no function", () => {
    const source = [
      "export const Num = 5",
      "export let Empty",
      "export const Made = makeThing()",
      "export const Lost = memo(undeclared)",
      "export { type Shape }",
      "export const Sample = () => null",
    ].join("\n")
    expect(findComponent(ts, parse(source)).name).toBe("Sample")
  })

  it("reports one component reached twice under the same export name", () => {
    const sf = parse(
      "function Sample() { return null }\nexport default Sample\nexport { Sample as default }",
    )
    expect(findComponent(ts, sf)).toMatchObject({
      name: "Sample",
      namedExport: false,
    })
    expect(componentMissMessage(ts, sf, "f.tsx")).toBe(
      "no exported component is declared in f.tsx",
    )
  })

  it("names the exports when a title misses", () => {
    const sf = parse("export const Alpha = () => null")
    expect(findComponent(ts, sf, { title: "Beta" })).toBeNull()
    expect(componentMissMessage(ts, sf, "f.tsx", "Beta")).toBe(
      "no exported component named Beta is declared in f.tsx (it exports Alpha)",
    )
  })
})

describe("decodeJsxEntities", () => {
  it("decodes decimal, hex and named references", () => {
    expect(decodeJsxEntities("&#65;&#x42;&amp;")).toBe("AB&")
  })

  it("leaves out-of-range and unknown references as written", () => {
    expect(decodeJsxEntities("&#99999999;")).toBe("&#99999999;")
    expect(decodeJsxEntities("&#xFFFFFFF;")).toBe("&#xFFFFFFF;")
    expect(decodeJsxEntities("&nosuch;")).toBe("&nosuch;")
  })
})

describe("domAttributeName", () => {
  it("lowercases an HTML attribute with no namespace given", () => {
    expect(domAttributeName("tabIndex")).toBe("tabindex")
    expect(domAttributeName("className")).toBe("class")
  })
})
