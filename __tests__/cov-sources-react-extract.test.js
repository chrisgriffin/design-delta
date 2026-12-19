/**
 * cov-sources-react-extract.test.js — the prop census's less common shapes:
 * tsconfig path options, the older compiler's option name, body
 * destructuring, literal defaults, every type helper's arity edges, the
 * variant-call reader's bail-outs, unions, and slot type names. Each source
 * is written to a temp `.tsx` file and read through `extractComponent`.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  extractComponent,
  findComponentFiles,
  loadTypeScript,
  resolveTypeScript,
} from "../src/sources/react/extract.mjs"

let dir
let count = 0
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "dd-cov-extract-"))
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function extract(source, options = {}, where = dir) {
  count += 1
  const file = join(where, `Sample${count}.tsx`)
  writeFileSync(file, source)
  return extractComponent(file, options)
}

// The component's props as `{name: type|values}`, plus its partial flag.
function census(source, options) {
  const { component } = extract(source, options)
  const props = {}
  for (const prop of component.props)
    props[prop.name] = {
      type: prop.type,
      ...(prop.values ? { values: prop.values } : {}),
      ...(prop.default !== undefined ? { default: prop.default } : {}),
      required: prop.required,
    }
  return { props, partial: component.partialProps === true }
}

const component = (propsType, prelude = "") =>
  `${prelude}\nexport function Sample(p: ${propsType}) { return null }`

describe("loading the compiler", () => {
  it("resolves with no options at all", () => {
    expect(resolveTypeScript().ts).toBe(loadTypeScript())
  })

  it("falls back to the older module-resolution name", () => {
    const real = loadTypeScript()
    const older = Object.create(real, {
      ModuleResolutionKind: {
        value: { NodeJs: real.ModuleResolutionKind.NodeJs },
      },
    })
    expect(census(component("{ a: string }"), { ts: older }).props).toEqual({
      a: { type: "string", required: true },
    })
  })
})

describe("project path options", () => {
  const project = tsconfig => {
    const root = mkdtempSync(join(dir, "project-"))
    writeFileSync(join(root, "tsconfig.json"), tsconfig)
    mkdirSync(join(root, "lib"))
    writeFileSync(join(root, "lib", "sizes.ts"), 'export type Size = "s" | "l"')
    return root
  }

  it("reads a baseUrl with no paths", () => {
    const root = project('{ "compilerOptions": { "baseUrl": "." } }')
    const result = extract(
      'import type { Size } from "lib/sizes"\nexport function Sample(p: { size: Size }) { return null }',
      { root },
      root,
    )
    expect(result.component.props).toEqual([
      { name: "size", type: "enum", values: ["s", "l"], required: true },
    ])
  })

  it("ignores a tsconfig with neither option or one that will not parse", () => {
    for (const tsconfig of ['{ "compilerOptions": {} }', "{ not json"]) {
      const root = project(tsconfig)
      const result = extract(component("{ a: string }"), { root }, root)
      expect(result.component.props).toEqual([
        { name: "a", type: "string", required: true },
      ])
    }
  })

  it("still extracts when the compiler throws reading the tsconfig", () => {
    const real = loadTypeScript()
    const failing = Object.create(real, {
      findConfigFile: {
        value: () => {
          throw new Error("unreadable")
        },
      },
    })
    const root = project('{ "compilerOptions": { "baseUrl": "." } }')
    const result = extract(
      component("{ a: string }"),
      { root, ts: failing },
      root,
    )
    expect(result.component.props).toEqual([
      { name: "a", type: "string", required: true },
    ])
  })
})

describe("finding the props parameter", () => {
  it("reads no body pattern for a concise wrapped arrow", () => {
    const { props } = census(
      "export const Sample = forwardRef<El, { a?: string }>((props, ref) => null)",
    )
    expect(props).toEqual({ a: { type: "string", required: false } })
  })

  it("skips body declarations that are not the props pattern", () => {
    const { props } = census(
      [
        "export const Sample = forwardRef<El, { a?: string }>((props, ref) => {",
        "  const [first] = list",
        '  const { x = "no" } = other',
        '  const { a = "yes" } = props',
        "  return null",
        "})",
      ].join("\n"),
    )
    expect(props.a.default).toBe("yes")
  })

  it("reads no defaults from an array-pattern parameter", () => {
    const { props } = census(component("{ a: string }").replace("p:", "[p]:"))
    expect(props).toEqual({ a: { type: "string", required: true } })
  })

  it("names no component for an anonymous propless default export", () => {
    const { component: found } = extract("export default () => null")
    expect(found).toEqual(
      expect.not.objectContaining({ name: expect.anything() }),
    )
    expect(found.props).toEqual([])
  })
})

describe("destructuring defaults", () => {
  it("reads booleans and skips computed names and non-literal values", () => {
    const { props } = census(
      [
        "export function Sample({ on = true, off = false, size = SIZE, [k]: v = 1 }:",
        "  { on?: boolean; off?: boolean; size?: string }) { return null }",
      ].join("\n"),
    )
    expect(props).toEqual({
      off: { type: "boolean", default: false, required: false },
      on: { type: "boolean", default: true, required: false },
      size: { type: "string", required: false },
    })
  })
})

describe("members and names", () => {
  it("skips index and numeric members and reads an untyped one as unknown", () => {
    const { props } = census(component("{ [k: string]: any; 1: string; a }"))
    expect(props).toEqual({ a: { type: "unknown", required: true } })
  })

  it("marks unresolved qualified and member references partial", () => {
    expect(census(component("ns.Missing")).partial).toBe(true)
    const viaExtends = census(
      component("P", "interface P extends lib.Base { a: string }"),
    )
    expect(viaExtends.partial).toBe(true)
    expect(viaExtends.props).toEqual({ a: { type: "string", required: true } })
    expect(
      census(component("P", "interface P extends make() { a: string }"))
        .partial,
    ).toBe(true)
  })

  it("marks a class used as the props type partial", () => {
    expect(census(component("C", "class C { a: string }"))).toEqual({
      props: {},
      partial: true,
    })
  })

  it("marks a mapped type partial", () => {
    expect(census(component('{ [K in "a"]: string }')).partial).toBe(true)
  })
})

describe("type helpers", () => {
  const base = "type Base = { a: string; b?: string; c: string }"

  it("picks a union of keys", () => {
    expect(census(component('Pick<Base, "a" | "b">', base)).props).toEqual({
      a: { type: "string", required: true },
      b: { type: "string", required: false },
    })
  })

  it("marks unreadable keys and wrong arities partial", () => {
    for (const type of [
      "Omit<Base, string>",
      "Omit<Base>",
      "Partial<Base, Base>",
    ]) {
      expect(census(component(type, base))).toEqual({
        props: {},
        partial: true,
      })
    }
  })

  it("makes members required or keeps them as declared", () => {
    expect(census(component("Required<Base>", base)).props.b.required).toBe(
      true,
    )
    expect(census(component("Readonly<Base>", base)).props.b.required).toBe(
      false,
    )
  })

  it("adds only children for an argument-less PropsWithChildren", () => {
    expect(census(component("PropsWithChildren")).props).toEqual({
      children: { type: "slot", required: false },
    })
  })
})

describe("variant calls", () => {
  const variantsOf = (prelude, query = "typeof styles") =>
    census(component(`VariantProps<${query}>`, prelude))

  it("marks a non-query argument partial", () => {
    expect(variantsOf("type X = {}", "X")).toEqual({ props: {}, partial: true })
  })

  it("marks every call it cannot read that far partial", () => {
    for (const prelude of [
      "function styles() {}",
      "const styles = 5",
      'const styles = cva("base")',
      'const styles = cva("base", { other: {} })',
      'const styles = cva("base", { variants: { ...more } })',
      'const styles = cva("base", { variants: { [key]: {} } })',
      'const styles = cva("base", { variants: { size: "sm" } })',
      'const styles = cva("base", { variants: { size: { [key]: "x" } } })',
      'const styles = cva("base", { variants: { size: { ...more } } })',
    ]) {
      expect(variantsOf(prelude)).toEqual({ props: {}, partial: true })
    }
  })
})

describe("unions", () => {
  it("skips a union with an unresolved or class member", () => {
    expect(census(component("{ a: string } | Missing"))).toEqual({
      props: {},
      partial: true,
    })
    expect(census(component("{ a: string } | C", "class C {}"))).toEqual({
      props: {},
      partial: true,
    })
  })

  it("reads parenthesized members and carries a member's partial walk", () => {
    const { props, partial } = census(
      component("({ a: string }) | B", "type B = { a: string } & Missing"),
    )
    expect(props).toEqual({ a: { type: "string", required: true } })
    expect(partial).toBe(true)
  })

  it("keeps a method signature's kind across members", () => {
    const { props } = census(component("{ on(): void } | { on(): void }"))
    expect(props).toEqual({ on: { type: "function", required: true } })
  })

  it("merges alternatives: duplicate literals, one scalar, mixed kinds", () => {
    const { props } = census(
      component(
        '{ v: "a"; s: string; m: "a" } | { v: "a"; s: string; m: number }',
      ),
    )
    expect(props).toEqual({
      m: { type: "unknown", required: true },
      s: { type: "string", required: true },
      v: { type: "enum", values: ["a"], required: true },
    })
  })
})

describe("slot type names", () => {
  it("reads qualified, parenthesized and null-union slots", () => {
    const { props } = census(
      component(
        '{ a: JSX.Element; b: React.ReactNode; c: (ReactNode); d: ReactNode | null; e: ReactNode | "x" }',
      ),
    )
    expect(props.a.type).toBe("slot")
    expect(props.b.type).toBe("slot")
    expect(props.c.type).toBe("slot")
    expect(props.d.type).toBe("slot")
    expect(props.e.type).not.toBe("slot")
  })

  it("reads a slot from the checker's own symbol name", () => {
    const { props } = census(
      component(
        "{ el: Local }",
        "interface ReactElement { k: 1 }\ntype Local = ReactElement",
      ),
    )
    expect(props.el.type).toBe("slot")
  })
})

describe("findComponentFiles", () => {
  it("reads an absolute components dir with default options", () => {
    const components = mkdtempSync(join(dir, "components-"))
    writeFileSync(join(components, "Card.tsx"), "")
    writeFileSync(join(components, "Card.test.tsx"), "")
    const result = findComponentFiles({ paths: { componentsDir: components } })
    expect(result.dir).toBe(components)
    expect(result.files).toEqual([join(components, "Card.tsx")])
  })
})
