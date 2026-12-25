/**
 * cov-modules-figma-codegen.test.js — the edges of
 * `src/providers/figma/codegen.mjs` the main codegen suite does not reach:
 * an enum prop with no values, an unrecognized example directive, defaulted
 * arguments, and the structural comparison's less common syntax (computed
 * keys, side-effect and namespace imports, literals other than strings and
 * numbers, operators, meta properties, type-only imports, heritage clauses).
 */

import ts from "typescript"

import {
  bindingPath,
  bindingStatus,
  buildCodeConnectModel,
  comparableBindingSource,
  renderCodeConnect,
} from "../src/providers/figma/codegen.mjs"

const CONFIG = { conventions: { codeConnectSuffix: ".figma.tsx" } }

function contract(overrides = {}) {
  return {
    id: "widget",
    title: "Widget",
    sources: {
      code: { path: "components/widget/widget.tsx" },
      design: { fileKey: "TestFileKey000000000001", nodeId: "10:20" },
    },
    codegen: { exampleContent: "Widget content" },
    ...overrides,
  }
}

const same = (a, b) =>
  comparableBindingSource(a, ts) === comparableBindingSource(b, ts)

describe("buildCodeConnectModel — edges", () => {
  it("renders an enum prop with no declared values as an empty value list", () => {
    const model = buildCodeConnectModel(contract(), CONFIG, {
      size: { type: "enum" },
    })
    expect(model.ok).toBe(true)
    expect(model.props).toEqual([
      { name: "size", designName: "size", kind: "enum", values: [] },
    ])
  })

  it("reports an example directive of an unrecognized shape as a gap", () => {
    const model = buildCodeConnectModel(
      contract({ codegen: { example: { unknown: true } } }),
      CONFIG,
      {},
    )
    expect(model.ok).toBe(true)
    expect(model.example).toEqual({ kind: "gap", text: null })
    expect(model.gaps).toContain(
      'codegen.example has an unrecognized shape: {"unknown":true}',
    )
  })

  it("leaves contractId undefined when a contract with no code path has no string id", () => {
    const model = buildCodeConnectModel({ id: 5 }, CONFIG)
    expect(model.ok).toBe(false)
    expect(model.contractId).toBeUndefined()
    expect(model.reason).toMatch(/no sources\.code\.path/)
  })
})

describe("renderCodeConnect — refusing a model", () => {
  it("names an invalid model when there is no model or no reason", () => {
    expect(() => renderCodeConnect(null)).toThrow(
      "renderCodeConnect: cannot render — invalid model",
    )
    expect(() => renderCodeConnect({ ok: false })).toThrow(
      "renderCodeConnect: cannot render — invalid model",
    )
  })
})

describe("bindingPath / bindingStatus — defaulted arguments", () => {
  it("bindingPath with no config has no suffix, so no path", () => {
    expect(bindingPath(contract())).toBeNull()
  })

  it("bindingStatus with no config is not applicable", () => {
    const status = bindingStatus(contract())
    expect(status.applicable).toBe(false)
    expect(status.reason).toMatch(/codeConnectSuffix/)
  })

  it("bindingStatus with only a config reads a missing file", () => {
    const status = bindingStatus(contract(), CONFIG)
    expect(status.applicable).toBe(true)
    expect(status.status).toBe("missing")
    expect(status.outputPath).toBe("components/widget/widget.figma.tsx")
  })
})

describe("comparableBindingSource — syntax edges", () => {
  it("reads a null source as an empty one", () => {
    expect(comparableBindingSource(null, ts)).toBe(
      comparableBindingSource("", ts),
    )
  })

  it("compares a computed key as written", () => {
    expect(same("const o = { [k]: 1 }", "const o = { [k]: 1 }")).toBe(true)
    expect(same("const o = { [k]: 1 }", "const o = { [j]: 1 }")).toBe(false)
    expect(same("const o = { [k]: 1 }", "const o = { k: 1 }")).toBe(false)
  })

  it("drops a side-effect import and every import when no connect call names a component", () => {
    expect(
      same(
        'import "./widget.css"\nfigma.connect(Widget, "u", {})',
        'figma.connect(Widget, "u", {})',
      ),
    ).toBe(true)
    expect(
      same('import Other from "./other"\nconst a = 1', "const a = 1"),
    ).toBe(true)
  })

  it("keeps a namespace import that binds the connected component", () => {
    expect(
      same(
        'import * as Widget from "./widget"\nfigma.connect(Widget, "u", {})',
        'figma.connect(Widget, "u", {})',
      ),
    ).toBe(false)
  })

  it("drops empty statements", () => {
    expect(same("a;;;", "a;")).toBe(true)
  })

  it("reads a numeric literal by its value", () => {
    expect(same("const x = 1.0", "const x = 1")).toBe(true)
    expect(same("const x = 1", "const x = 2")).toBe(false)
  })

  it("compares other literal kinds by their text", () => {
    expect(same("const r = /a/", "const r = /a/")).toBe(true)
    expect(same("const r = /a/", "const r = /b/")).toBe(false)
    expect(same("const t = `a${b}c${d}e`", "const t = `a${b}c${d}f`")).toBe(
      false,
    )
  })

  it("drops a whitespace-only string child beside element text", () => {
    expect(same('const e = <A>{" "}x</A>', "const e = <A>x</A>")).toBe(true)
    expect(same('const e = <A>{"y"}x</A>', "const e = <A>x</A>")).toBe(false)
  })

  it("distinguishes prefix operators", () => {
    expect(same("const y = -x", "const y = !x")).toBe(false)
  })

  it("distinguishes meta properties by keyword", () => {
    expect(
      same(
        "function f() { return new.target }",
        "function f() { return new.target }",
      ),
    ).toBe(true)
    expect(same("const m = import.meta", "const m = new.target")).toBe(false)
  })

  it("distinguishes a type-only import of the connected component", () => {
    expect(
      same(
        'import type { Widget } from "./widget"\nfigma.connect(Widget, "u", {})',
        'import { Widget } from "./widget"\nfigma.connect(Widget, "u", {})',
      ),
    ).toBe(false)
  })

  it("distinguishes heritage clauses", () => {
    expect(same("class A extends B {}", "class A implements B {}")).toBe(false)
  })

  it("sorts duplicate props keys stably", () => {
    expect(
      same(
        'figma.connect(Widget, "u", { props: { a: 1, b: 2, a: 1 } })',
        'figma.connect(Widget, "u", { props: { a: 1, a: 1, b: 2 } })',
      ),
    ).toBe(true)
  })
})
