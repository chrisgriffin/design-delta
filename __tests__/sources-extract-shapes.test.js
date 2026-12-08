/**
 * sources-extract-shapes.test.js — issue #131: the React adapter finds the
 * contracted component, and every prop it declares, in the component shapes
 * real codebases write.
 *
 * Each fixture under `fixtures/shapes/` is one shape the adapter used to miss
 * or misread. Every case asserts the props actually read, not merely that a
 * component was found, and runs BOTH readers: they share one finder
 * (`src/sources/react/find.mjs`), so a file must never census one export's
 * props beside another export's markup.
 */

import { join } from "node:path"

import { extractComponent } from "../src/sources/react/extract.mjs"
import { extractJsxComponent } from "../src/sources/react/jsx.mjs"
import { runComponentsCheck } from "../src/modules/components.mjs"
import { matchComponentFiles } from "../src/cli/commands/scaffold.mjs"

const SHAPES = join(process.cwd(), "__tests__", "fixtures", "shapes")
const fixture = name => join(SHAPES, name)

function propsOf(result) {
  expect(result.diagnostics).toEqual([])
  expect(result.ok).toBe(true)
  return Object.fromEntries(
    result.component.props.map(({ name, ...rest }) => [name, rest]),
  )
}

function rootTag(file, title) {
  const { ok, component } = extractJsxComponent(file, { title })
  expect(ok).toBe(true)
  expect(component.resolvable).toBe(true)
  return component.root.tag
}

describe("issue #131 — every shape is found as the contracted component", () => {
  const cases = [
    {
      shape: "`function X(){}` + `export { X }`",
      file: "named-later.tsx",
      title: "Button",
      name: "Button",
      namedExport: true,
      tag: "button",
      props: {
        disabled: { type: "boolean", required: false },
        label: { type: "string", required: true },
      },
    },
    {
      shape: "`export { X as Y }`",
      file: "export-alias.tsx",
      title: "Link",
      name: "Link",
      namedExport: true,
      tag: "a",
      props: { href: { type: "string", required: true } },
    },
    {
      shape: "`export default memo(Chip)`",
      file: "default-memo.tsx",
      title: "Chip",
      name: "Chip",
      namedExport: false,
      tag: "span",
      props: { text: { type: "string", required: true } },
    },
    {
      shape: "`memo(forwardRef(...))`",
      file: "memo-forward-ref.tsx",
      title: "Toggle",
      name: "Toggle",
      namedExport: true,
      tag: "button",
      props: {
        pressed: { type: "boolean", required: false, default: false },
      },
    },
    {
      shape: "`forwardRef(Inner)`",
      file: "forward-ref-identifier.tsx",
      title: "Field",
      name: "Field",
      namedExport: true,
      tag: "input",
      props: {
        name: { type: "string", required: true },
        size: { type: "enum", values: ["sm", "md"], required: false },
      },
    },
    {
      shape: "`Object.assign(Root, {...})`",
      file: "object-assign.tsx",
      title: "Menu",
      name: "Menu",
      namedExport: true,
      tag: "ul",
      props: { open: { type: "boolean", required: false, default: false } },
    },
    {
      shape: "a default-exported arrow",
      file: "default-arrow.tsx",
      title: "Badge",
      name: undefined,
      namedExport: false,
      tag: "span",
      props: { count: { type: "number", required: true } },
    },
    {
      shape: "a `React.FC<P>` annotation",
      file: "fc-annotation.tsx",
      title: "Tag",
      name: "Tag",
      namedExport: true,
      tag: "em",
      props: { label: { type: "string", required: true } },
    },
  ]

  it.each(cases)(
    "$shape: props read off the component",
    ({ file, title, name, namedExport, props }) => {
      const result = extractComponent(fixture(file), { title })
      expect(propsOf(result)).toEqual(props)
      expect(result.component.name).toBe(name)
      expect(result.component.namedExport).toBe(namedExport)
    },
  )

  it.each(cases)(
    "$shape: the tree reader finds the same component",
    ({ file, title, tag }) => {
      expect(rootTag(fixture(file), title)).toBe(tag)
    },
  )

  it.each(cases)(
    "$shape: found without a title too (the file has one component)",
    ({ file, props }) => {
      expect(propsOf(extractComponent(fixture(file)))).toEqual(props)
    },
  )
})

describe("issue #131 — the component is chosen by the contract's title, never by file order", () => {
  const CARD = fixture("card.tsx")

  it("takes the titled export, past a hook, a helper and another component above it", () => {
    const result = extractComponent(CARD, { title: "Card" })
    expect(result.component.name).toBe("Card")
    expect(propsOf(result)).toEqual({
      elevated: { type: "boolean", required: false, default: false },
    })
    expect(rootTag(CARD, "Card")).toBe("article")
  })

  it("takes the other export when the contract titles that one", () => {
    const result = extractComponent(CARD, { title: "CardHeader" })
    expect(result.component.name).toBe("CardHeader")
    expect(propsOf(result)).toEqual({
      heading: { type: "string", required: true },
    })
    expect(rootTag(CARD, "CardHeader")).toBe("header")
  })

  it("never takes a hook or a lowercase helper, even with no title: the basename decides", () => {
    expect(extractComponent(CARD).component.name).toBe("Card")
    expect(rootTag(CARD)).toBe("article")
  })

  it("finds nothing rather than guess when the title names none of several components", () => {
    const props = extractComponent(CARD, { title: "Panel" })
    const tree = extractJsxComponent(CARD, { title: "Panel" })
    expect(props.diagnostics.map(d => d.code)).toEqual(["no-component-found"])
    expect(tree.diagnostics.map(d => d.code)).toEqual(["no-component-found"])
  })
})

describe("issue #131 — props from type arguments, helper types and method signatures", () => {
  const HELPERS = fixture("props-helpers.tsx")

  it("censuses Omit<>, PropsWithChildren<>, VariantProps<typeof cva> and method signatures", () => {
    const result = extractComponent(HELPERS, { title: "Action" })
    expect(propsOf(result)).toEqual({
      block: { type: "boolean", required: false },
      children: { type: "slot", required: false },
      icon: { type: "string", required: false },
      label: { type: "string", required: true },
      onBlur: { type: "function", required: false },
      onChange: { type: "function", required: true },
      size: { type: "enum", values: ["sm", "md"], required: false },
      tone: { type: "enum", values: ["info", "warn"], required: false },
    })
    // Every arm was read, so absence from this list is evidence.
    expect(result.component.partialProps).toBeUndefined()
  })

  it("reads Pick<> and Partial<>, and marks the census partial for a library arm", () => {
    const result = extractComponent(HELPERS, { title: "NativeAction" })
    expect(propsOf(result)).toEqual({
      label: { type: "string", required: true },
      tone: { type: "enum", values: ["info", "warn"], required: false },
    })
    expect(result.component.partialProps).toBe(true)
  })

  it("never raises prop-missing for a prop only an unreadable arm could declare", () => {
    const { component } = extractComponent(HELPERS, { title: "NativeAction" })
    const contracts = [
      {
        id: "native-action",
        file: "native-action.contract.json",
        contract: {
          id: "native-action",
          title: "NativeAction",
          sources: { code: { path: component.file } },
          props: {
            label: { type: "string", required: true },
            tone: { type: "enum", values: ["info", "warn"] },
            disabled: { type: "boolean" },
          },
        },
      },
    ]
    const findings = runComponentsCheck(
      contracts,
      { ok: true, components: [component] },
      {},
    )
    expect(findings.map(f => f.ruleId)).not.toContain("components/prop-missing")

    // The same census with every arm read still reports it.
    const complete = { ...component, partialProps: undefined }
    const strict = runComponentsCheck(
      contracts,
      { ok: true, components: [complete] },
      {},
    )
    expect(strict.map(f => f.ruleId)).toContain("components/prop-missing")
  })
})

describe("issue #131 — a type the classifier does not know is unknown, not slot", () => {
  it("classifies boolean unions, template literals, slots and object types", () => {
    expect(propsOf(extractComponent(fixture("classifier.tsx")))).toEqual({
      align: { type: "string", required: false },
      checked: { type: "unknown", required: false },
      footer: { type: "slot", required: false },
      icon: { type: "slot", required: false },
      meta: { type: "unknown", required: false },
      render: { type: "function", required: false },
      width: { type: "string", required: false },
    })
  })
})

describe("issue #131 — scaffold finds a component file in any casing", () => {
  it("matches PascalCase, kebab-case and an index.tsx by its directory", () => {
    const files = [
      "/p/components/SampleButton.tsx",
      "/p/components/sample-button.tsx",
      "/p/components/sample-button/index.tsx",
      "/p/components/sample-buttons.tsx",
    ]
    expect(matchComponentFiles(files, "SampleButton")).toEqual(
      files.slice(0, 3),
    )
  })
})

describe("issue #131 — under a title, only that component or the default export is taken", () => {
  it("never censuses a differently named lone component under the title", () => {
    const file = fixture("lone-header.tsx")
    const props = extractComponent(file, { title: "Card" })
    const tree = extractJsxComponent(file, { title: "Card" })
    for (const result of [props, tree]) {
      expect(result.ok).toBe(false)
      expect(result.diagnostics).toEqual([
        {
          code: "no-component-found",
          file: expect.any(String),
          message: expect.stringMatching(
            /no exported component named Card is declared in .*lone-header\.tsx \(it exports CardHeader\)$/,
          ),
        },
      ])
    }
    // Both readers word it identically, so the two phases' copies collapse.
    expect(props.diagnostics[0].message).toBe(tree.diagnostics[0].message)
    // Its own title still finds it.
    expect(extractComponent(file, { title: "CardHeader" }).component.name).toBe(
      "CardHeader",
    )
  })

  it("names every component a file does export when none is the title", () => {
    const { diagnostics } = extractComponent(fixture("select-parts.tsx"), {
      title: "Select",
    })
    expect(diagnostics[0].message).toMatch(
      /\(it exports SelectRoot, SelectItem\)$/,
    )
  })

  it("says no component is declared only when the file declares none", () => {
    const { diagnostics } = extractComponent(fixture("card.tsx"), {
      title: "Panel",
    })
    expect(diagnostics[0].message).toMatch(/\(it exports CardHeader, Card\)$/)
  })
})

describe("issue #131 — a member one intersected arm requires is required", () => {
  const FILE = fixture("required-wins.tsx")
  it.each(["PartialFirst", "BaseFirst", "Picked", "Extended"])(
    "%s: label is required",
    title => {
      const props = propsOf(extractComponent(FILE, { title }))
      expect(props.label).toEqual({ type: "string", required: true })
      if (props.tone)
        expect(props.tone).toEqual({
          type: "enum",
          values: ["info", "warn"],
          required: false,
        })
    },
  )
})

describe("issue #131 — an index.tsx barrel beside the named file is not a second match", () => {
  it("takes button/button.tsx over its own index.tsx", () => {
    const files = [
      "/p/components/button/button.tsx",
      "/p/components/button/index.tsx",
    ]
    expect(matchComponentFiles(files, "Button")).toEqual([files[0]])
  })

  it("still matches an index.tsx alone in its directory", () => {
    const files = ["/p/components/button/index.tsx"]
    expect(matchComponentFiles(files, "Button")).toEqual(files)
  })

  it("still refuses two named files, or an index.tsx in another directory", () => {
    expect(
      matchComponentFiles(["/p/a/Button.tsx", "/p/b/button.tsx"], "Button"),
    ).toHaveLength(2)
    expect(
      matchComponentFiles(["/p/a/button.tsx", "/p/button/index.tsx"], "Button"),
    ).toHaveLength(2)
  })
})

describe("issue #131 — the case rule reads only the name an importer receives", () => {
  // A default export reaches the importer with no name (it is named on
  // import), so a lowercase declaration behind it is still the component;
  // every way of default-exporting one is found, by both readers, with and
  // without a title.
  const defaults = [
    "lowercase-default-const.tsx",
    "lowercase-default-function.tsx",
    "lowercase-default-specifier.tsx",
    "lowercase-default-memo.tsx",
  ]

  it.each(defaults)("finds the lowercase default export in %s", name => {
    const file = fixture(name)
    for (const title of [undefined, "Button"]) {
      const result = extractComponent(file, { title })
      expect(result.component.name).toBe("button")
      expect(propsOf(result)).toEqual({
        label: { type: "string", required: true },
      })
      expect(rootTag(file, title)).toBe("button")
    }
  })

  it("still never takes a lowercase named export", () => {
    const file = fixture("lowercase-named-only.tsx")
    for (const title of [undefined, "Button"]) {
      const props = extractComponent(file, { title })
      const tree = extractJsxComponent(file, { title })
      expect(props.diagnostics.map(d => d.code)).toEqual(["no-component-found"])
      expect(tree.diagnostics.map(d => d.code)).toEqual(["no-component-found"])
      expect(props.diagnostics[0].message).toMatch(
        /no exported component is declared in .*lowercase-named-only\.tsx$/,
      )
    }
  })
})

describe("issue #131 — a component is chosen and named only by what the module exports", () => {
  // A declaration's local name is never an export: the census names a
  // component by the export it was found through, and reports a named export
  // only when that export is a named one, so a binding imports what exists.
  const cases = [
    {
      why: "a local name exported under another name is not the title",
      file: "local-renamed.tsx",
      title: "Select",
      miss: /\(it exports Root, Item\)$/,
    },
    {
      why: "the renamed export is found by its exported name",
      file: "local-renamed.tsx",
      title: "Root",
      name: "Root",
      namedExport: true,
      tag: "select",
      props: { label: { type: "string", required: true } },
    },
    {
      why: "with no title, the first export is reported by its exported name",
      file: "local-renamed.tsx",
      title: undefined,
      name: "Root",
      namedExport: true,
      tag: "select",
      props: { label: { type: "string", required: true } },
    },
    {
      why: "the export named for the title wins over a local of that name",
      file: "local-shadowed.tsx",
      title: "Button",
      name: "Button",
      namedExport: true,
      tag: "a",
      props: { other: { type: "number", required: true } },
    },
    {
      why: "a local name reached through default is a default import",
      file: "local-default-and-alias.tsx",
      title: "Select",
      name: "Select",
      namedExport: false,
      tag: "select",
      props: { label: { type: "string", required: true } },
    },
    {
      why: "the same function reached through its named alias is a named import",
      file: "local-default-and-alias.tsx",
      title: "Root",
      name: "Root",
      namedExport: true,
      tag: "select",
      props: { label: { type: "string", required: true } },
    },
    {
      why: "with no title and no basename match, default is a default import",
      file: "local-default-and-alias.tsx",
      title: undefined,
      name: "Select",
      namedExport: false,
      tag: "select",
      props: { label: { type: "string", required: true } },
    },
  ]

  it.each(cases)("$file, title $title: $why", c => {
    const file = fixture(c.file)
    const props = extractComponent(file, { title: c.title })
    if (c.miss) {
      const tree = extractJsxComponent(file, { title: c.title })
      for (const result of [props, tree]) {
        expect(result.diagnostics.map(d => d.code)).toEqual([
          "no-component-found",
        ])
        expect(result.diagnostics[0].message).toMatch(c.miss)
      }
      return
    }
    expect(propsOf(props)).toEqual(c.props)
    expect(props.component.name).toBe(c.name)
    expect(props.component.namedExport).toBe(c.namedExport)
    expect(rootTag(file, c.title)).toBe(c.tag)
  })
})

describe("round-4 findings on #156 — numeric cva keys and per-export props types", () => {
  const GRID = fixture("cva-numeric.tsx")
  const SHARED = fixture("shared-inner.tsx")

  it("censuses a numeric cva key as the number VariantProps gives, a quoted one as a string", () => {
    const viaCva = propsOf(extractComponent(GRID, { title: "Grid" }))
    const typed = propsOf(extractComponent(GRID, { title: "TypedGrid" }))
    expect(viaCva).toEqual({
      cols: { type: "enum", values: [1, 2], required: false },
      gap: { type: "enum", values: ["1", "2"], required: false },
    })
    // The cva form and the hand-written union census the same values.
    expect(viaCva).toEqual(typed)
  })

  it("raises no enum-values-mismatch on the cva form for a contract declaring numbers", () => {
    const { component } = extractComponent(GRID, { title: "Grid" })
    const contracts = [
      {
        id: "grid",
        file: "grid.contract.json",
        contract: {
          id: "grid",
          title: "Grid",
          sources: { code: { path: component.file } },
          props: {
            cols: { type: "enum", values: [1, 2] },
            gap: { type: "enum", values: ["1", "2"] },
          },
        },
      },
    ]
    const findings = runComponentsCheck(
      contracts,
      { ok: true, components: [component] },
      {},
    )
    expect(findings.map(f => f.ruleId)).not.toContain(
      "components/enum-values-mismatch",
    )
  })

  it.each([
    ["A", "A", { alpha: { type: "string", required: false } }],
    ["B", "B", { beta: { type: "boolean", required: false } }],
    // A title no export carries falls back to the default export, which reads
    // its own wrapper's props type too.
    ["Missing", "Inner", { gamma: { type: "string", required: true } }],
  ])(
    "title %s over one shared function reads that export's own props type",
    (title, name, props) => {
      const result = extractComponent(SHARED, { title })
      expect(result.component.name).toBe(name)
      expect(propsOf(result)).toEqual(props)
    },
  )

  it("the untitled pick (the default export) reads the default's own props type", () => {
    expect(propsOf(extractComponent(SHARED))).toEqual({
      gamma: { type: "string", required: true },
    })
  })
})
