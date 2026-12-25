/**
 * cov-sources-react-jsx.test.js — the JSX structural census's less common
 * shapes, each written to a temp `.tsx` file and read through the public
 * `extractJsxComponent`, so every branch is pinned by the tree it produces.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { loadTypeScript } from "../src/sources/react/extract.mjs"
import { extractJsxComponent } from "../src/sources/react/jsx.mjs"

let dir
let count = 0
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "dd-cov-jsx-"))
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

// Write `source` as its own `.tsx` file and census it.
function census(source, options = {}) {
  count += 1
  const file = join(dir, `Sample${count}.tsx`)
  writeFileSync(file, source)
  return extractJsxComponent(file, options).component
}

const el = (tag, children = [], extra = {}) => ({
  kind: "element",
  tag,
  children,
  ...extra,
})

describe("compiler options", () => {
  it("falls back to the older module-resolution name", () => {
    const real = loadTypeScript()
    const older = Object.create(real, {
      ModuleResolutionKind: {
        value: { NodeJs: real.ModuleResolutionKind.NodeJs },
      },
    })
    const component = census("export function Sample() { return <div /> }", {
      ts: older,
    })
    expect(component.root).toEqual(el("div"))
  })
})

describe("what a tag local stands for", () => {
  it("a nested member of the props object is unresolved", () => {
    const component = census(
      "export function Sample(props) { const Tag = props.a.b; return <Tag /> }",
    )
    expect(component.root).toEqual({ kind: "unresolved" })
    expect(component.unresolvedAt).toEqual(["root"])
  })

  it("an array-pattern name with a hole shadows the tag", () => {
    const component = census(
      'const Tag = "p"\nexport function Sample() { const [, Tag] = pair; return <Tag /> }',
    )
    expect(component.root).toEqual({ kind: "unresolved" })
  })

  it("a destructured non-props default names the element", () => {
    const component = census(
      'export function Sample() { const { a: Tag = "section" } = other; return <Tag /> }',
    )
    expect(component.root).toEqual(el("section"))
  })

  it("a destructured non-props name with no default is a component", () => {
    const component = census(
      'const Other = "p"\nexport function Sample() { const { b: Other } = lib; return <Other /> }',
    )
    expect(component.root).toEqual({
      kind: "component",
      name: "Other",
      children: [],
    })
  })

  it("a computed props key binds no prop and is unresolved", () => {
    const component = census(
      "export function Sample({ [key]: Tag }) { return <div><Tag />{Tag}</div> }",
    )
    expect(component.root).toEqual(
      el("div", [{ kind: "unresolved" }, { kind: "expression", prop: "Tag" }]),
    )
  })

  it("a module-level destructuring is not read as a tag", () => {
    const component = census(
      "const { Box } = lib\nexport function Sample() { return <Box /> }",
    )
    expect(component.root).toMatchObject({ kind: "component", name: "Box" })
  })

  it("an anonymous class in the body names nothing", () => {
    const component = census(
      "export function Sample() { class {}\n return <div /> }",
    )
    expect(component.root).toEqual(el("div"))
  })

  it("a return inside a switch case reads the case's own declarations", () => {
    const component = census(
      'export function Sample({ k }) { switch (k) { case 1: const Tag = "em"; return <Tag /> } }',
    )
    expect(component.root).toEqual(el("em"))
  })
})

describe("expression children", () => {
  it("skips an empty container and reads inline elements and strings", () => {
    const component = census(
      'export function Sample() { return <div>{/* note */}{<span />}{"hi"}</div> }',
    )
    expect(component.root).toEqual(
      el("div", [el("span"), { kind: "text", value: "hi" }]),
    )
  })

  it("an inline fragment child declines", () => {
    const component = census(
      "export function Sample() { return <div>{<></>}</div> }",
    )
    expect(component).toMatchObject({ resolvable: false, reason: "fragment" })
  })

  it("a decline deep in one child stops the siblings after it", () => {
    const component = census(
      "export function Sample() { return <div><span><></></span><b /></div> }",
    )
    expect(component).toMatchObject({ resolvable: false, reason: "fragment" })
  })
})

describe("tag names", () => {
  it("reads dotted, namespaced and `this` tag names", () => {
    const component = census(
      "export function Sample() { return <div><Menu.Item /><svg:circle /><this.Part /><this /></div> }",
    )
    expect(component.root.children).toEqual([
      { kind: "component", name: "Menu.Item", children: [] },
      el("svg:circle"),
      { kind: "component", name: "unknown.Part", children: [] },
      el("unknown"),
    ])
  })
})

describe("returns", () => {
  it("drops a bare return", () => {
    const component = census(
      "export function Sample({ a }) { if (a) return; return <div /> }",
    )
    expect(component.root).toEqual(el("div"))
  })

  it("a returned plain value makes the returns unnameable", () => {
    const component = census(
      "export function Sample({ a, label }) { if (a) return label; return <div /> }",
    )
    expect(component.reason).toBe("multiple-returns")
  })

  it("an unresolved root tag makes the returns unnameable", () => {
    const component = census(
      "export function Sample({ a, as }) { const Tag = as; if (a) return <Tag />; return <div /> }",
    )
    expect(component.reason).toBe("multiple-returns")
  })

  it("a block body with no return renders nothing", () => {
    const component = census("export function Sample() { run() }")
    expect(component).toMatchObject({
      resolvable: false,
      reason: "no-jsx-returned",
    })
  })
})

describe("intersecting branches", () => {
  it("folds component roots, keeping only what both agree on", () => {
    const component = census(
      [
        "export function Sample({ a, x, y, rest }) {",
        "  if (a) return <Box><One />{x}<div {...rest} /></Box>",
        "  return <Box><Two />{y}<div /></Box>",
        "}",
      ].join("\n"),
    )
    expect(component.root).toEqual({
      kind: "component",
      name: "Box",
      children: [
        { kind: "unresolved" },
        { kind: "unresolved" },
        el("div", [], { attributesResolved: false }),
      ],
    })
    expect(component.unresolvedAt).toEqual(["root > 0", "root > 1"])
  })
})

describe("attribute values", () => {
  it("reads literal expressions, namespaced names and element values", () => {
    const component = census(
      'export function Sample() { return <svg s={"x"} t={true} f={false} n={1} xlink:href="#a" el=<b /> /> }',
    )
    expect(component.root.attributes).toEqual({
      el: { unresolved: true },
      f: "false",
      n: "1",
      s: "x",
      t: "true",
      "xlink:href": "#a",
    })
  })
})
