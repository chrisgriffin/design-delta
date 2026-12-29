/**
 * component-finding.test.js — the components a real library exports are all
 * found: the ones made by the library's own wrapper, every one a file
 * exports, and the parts of a namespace. Story files hold none.
 */

import { existsSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import {
  extractComponents,
  listComponents,
} from "../src/sources/react/extract.mjs"
import {
  buildCodeConnectModel,
  renderCodeConnect,
} from "../src/providers/figma/codegen.mjs"
import { runMain } from "./helpers/cli-capture.mjs"
import { MISSING_TS_MODULE } from "./helpers/typescript-missing.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  writeJsonUnder,
} from "./helpers/temp-dir.mjs"

// A library's own wrapper: what it gives the function, and what it returns.
const FACTORY = `
export interface Payload { props: Record<string, any>; signature?: any }
export function factory<P extends Payload>(
  ui: (props: P["props"] & { ref?: unknown }) => unknown,
) { return ui as unknown as (props: P["props"]) => unknown }
export function generic<P extends Payload>(ui: any) {
  return ui as unknown as P["signature"]
}
export function untyped(ui: any): any { return ui }
`

const PARTS = `
export function Card({ title }: { title: string }) { return <section>{title}</section> }
export function CardHeader({ dense }: { dense?: boolean }) { return <header /> }
export const cardStyles = () => <i />
`

const NAMESPACE = `
const DialogRoot = ({ open }: { open?: boolean }) => <div />
const Close = ({ label }: { label: string }) => <button>{label}</button>
export { DialogRoot as Root, Close }
`

let root
afterEach(() => {
  if (root) removeTempRoot(root)
  root = undefined
})

const read = (files, titles) => {
  root = makeTempRoot("dd-finding-", files)
  return extractComponents(
    Object.keys(files).map(file => join(root, file)),
    { root, titles },
  )
}
const named = census => census.exported.map(({ name }) => name)
const propsOf = census =>
  Object.fromEntries(
    census.components.map(({ name, props }) => [name, props.map(p => p.name)]),
  )

describe("a component a library's own wrapper makes", () => {
  const file = body => ({
    "factory.ts": FACTORY,
    "chip.tsx": `import { factory, generic, untyped } from "./factory"\n${body}`,
  })
  const readChip = body => {
    root = makeTempRoot("dd-finding-", file(body))
    return extractComponents([join(root, "chip.tsx")], { root })
  }

  it("is read by what the wrapper says its function receives", () => {
    const census = readChip(`
      interface Shared { size?: "sm" | "lg" }
      interface ChipProps extends Shared { label: string }
      export type ChipFactory = { props: ChipProps }
      export const Chip = factory<ChipFactory>(_props => <b>{_props.label}</b>)`)
    expect(census.diagnostics).toEqual([])
    expect(census.components[0]).toMatchObject({
      name: "Chip",
      namedExport: true,
      // The wrapper can add a prop or take one away, which is not read.
      partialProps: true,
      props: [
        { name: "label", type: "string", required: true },
        { name: "size", type: "enum", values: ["sm", "lg"], required: false },
      ],
    })
  })

  it.each([
    ["an unknown wrapper", "export const Icon = untyped(() => <svg />)", true],
    [
      "a known one",
      'import { memo } from "react"\nexport const Icon = memo(() => <svg />)',
      false,
    ],
  ])(
    "takes no props, maybe not all of them, through %s",
    (_how, body, partial) => {
      const [icon] = readChip(body).components
      expect(icon).toMatchObject({ name: "Icon", props: [] })
      expect(Boolean(icon.partialProps)).toBe(partial)
    },
  )

  it("is read by what the wrapper returns when its function is untyped", () => {
    const census = readChip(`
      type ChipProps = { label: string } & { tone?: string }
      export const Chip = generic<{ props: any; signature: (props: ChipProps) => unknown }>(
        ((_props: any) => <b />) as any)
      export const Bare = generic<{ props: any; signature: (props: ChipProps) => unknown }>(
        (_props => <b />) as any)`)
    // An annotation of `any` is the component's own answer.
    expect(propsOf(census)).toEqual({ Chip: [] })
    expect(named(census)).toEqual(["Chip", "Bare"])
    const bare = extractComponents([join(root, "chip.tsx")], {
      root,
      titles: new Map([["chip.tsx", "Bare"]]),
    })
    expect(propsOf(bare)).toEqual({ Bare: ["label", "tone"] })
  })

  it("is found, and its props said to be unread, when no type says them", () => {
    const census = readChip(
      `export const Chip = untyped(props => <b {...props} />)`,
    )
    expect(named(census)).toEqual(["Chip"])
    expect(census.unreadableProps).toEqual(["chip.tsx"])
    expect(census.diagnostics.map(d => d.code)).toEqual([
      "untyped-props-parameter",
    ])
  })

  it("reads nothing from a type it cannot walk to", () => {
    const census = readChip(`
      export const Chip = factory<{ props: { [K in "a" | "b"]: string } }>(p => <b />)
      export const Prim = factory<{ props: string }>(p => <b />)`)
    expect(census.components[0]).toMatchObject({
      props: [],
      partialProps: true,
    })
    const prim = extractComponents([join(root, "chip.tsx")], {
      root,
      titles: new Map([["chip.tsx", "Prim"]]),
    })
    expect(prim.components[0]).toMatchObject({ props: [], partialProps: true })
  })

  it("wraps a component of the same file without hiding it", () => {
    const census = readChip(`
      export function Inner({ a }: { a: string }) { return <b>{a}</b> }
      export const Outer = untyped(Inner)`)
    expect(named(census)).toEqual(["Inner", "Outer"])
  })

  it("is found when it makes its element with a call", () => {
    const census = readChip(`
      export const Slot = untyped(p => cloneElement(p.children, p))
      export const Tag = untyped(p => React.createElement("b", p))`)
    expect(named(census)).toEqual(["Slot", "Tag"])
  })

  it("is not a store, a context or a lowercase helper", () => {
    const census = readChip(`
      export const Store = untyped(() => ({ open: false }))
      export const Context = untyped(null)
      export const Named = untyped(missing)
      export const useChip = untyped(() => <b />)`)
    expect(named(census)).toEqual([])
    expect(census.diagnostics.map(d => d.code)).toEqual(["no-component-found"])
  })
})

describe("a component typed beside its function", () => {
  const TYPES = `
    import type { Slotted, Polymorphic } from "./types"
    interface ChipProps { label: string; size?: "sm" | "lg" }
    interface OtherProps { tone: string }
  `
  const chip = body =>
    read({
      "chip.tsx": `${TYPES}${body}`,
      "types.ts": `
        export type Slotted<P> = { (props: P): unknown; marker?: symbol }
        export interface Polymorphic<As, P = {}> { (props: P & { as?: As }): unknown }`,
    })

  it.each([
    [
      "on the variable",
      "export const Chip: Slotted<React.PropsWithChildren<ChipProps>> = ({ size = 'sm' }) => <b />",
    ],
    [
      "in a cast",
      `const Chip = forwardRef(({ size = "sm" }, ref) => <b />) as Polymorphic<"b", ChipProps>
       export { Chip }`,
    ],
    [
      "in a cast with parts added",
      `export const Chip = (Object.assign(forwardRef(({ size = "sm" }, ref) => <b />), {}) as unknown as Polymorphic<"b", ChipProps> & { Icon: unknown })`,
    ],
  ])("is read by the props type named %s", (_where, body) => {
    const census = chip(body)
    expect(census.diagnostics.filter(d => d.file === "chip.tsx")).toEqual([])
    expect(census.components[0]).toMatchObject({
      name: "Chip",
      // The type around the props can add or take away, which is not read.
      partialProps: true,
      props: expect.arrayContaining([
        { name: "label", type: "string", required: true },
        {
          name: "size",
          type: "enum",
          values: ["sm", "lg"],
          default: "sm",
          required: false,
        },
      ]),
    })
  })

  it("reads a cast to a function component as the annotation it is", () => {
    const [component] = chip(
      "export const Chip = (props => <b />) as React.FC<ChipProps>",
    ).components
    expect(component.props.map(p => p.name)).toEqual(["label", "size"])
    expect(component.partialProps).toBeUndefined()
  })

  it.each([
    ["two types could hold them", "Polymorphic<OtherProps, ChipProps>"],
    ["none has any", 'Polymorphic<"b", string>'],
    ["it takes no type argument", "Loader"],
  ])("says which type it could not read when %s", (_why, type) => {
    const census = chip(`export const Chip: ${type} = props => <b />`)
    expect(census.components).toEqual([])
    expect(census.diagnostics[0]).toMatchObject({
      code: "untyped-props-parameter",
      message: `the exported component in chip.tsx is typed \`${type}\`, which names no single props type of this project's, so its API cannot be read`,
    })
  })
})

describe("a default export with a lowercase name", () => {
  it.each([
    ["a component, when it returns markup", true, "chip() { return <b /> }"],
    [
      "a component, when one branch does",
      true,
      "chip(p) { if (p.a) { return <b /> } return }",
    ],
    ["not one, when it is a hook", false, "useChip() { return { a: 1 } }"],
    [
      "not one, when it makes components",
      false,
      "createChip() { const Chip = () => { return <b /> }; return { Chip } }",
    ],
  ])("is %s", (_what, found, body) => {
    const census = read({ "chip.tsx": `export default function ${body}` })
    expect(census.exported).toHaveLength(found ? 1 : 0)
  })

  it.each([
    ["a returned variable", "card(p: P) { const el = <section />; return el }"],
    ["a helper's result", "card(p: P) { return render(p) }"],
    [
      "its children",
      "card(p: P & { children?: unknown }) { return p.children }",
    ],
    ["a spread object", "card(p: P) { return { ...p } as unknown as null }"],
  ])("is one when it renders through %s", (_how, body) => {
    const census = read({
      "card.tsx": `declare const render: (p: unknown) => null\ntype P = { a?: string }\nexport default function ${body}`,
    })
    expect(census.exported).toHaveLength(1)
  })

  it.each([
    ["a function", "makeChip() { return () => <b /> }"],
    [
      "an object of them, by name",
      "makeChip() { function Chip() { return <b /> } return { Chip } }",
    ],
    [
      "an object of them, inline",
      "makeChip() { return { Chip: () => <b /> } }",
    ],
    [
      "a list of them",
      "makeChip() { const Chip = () => <b />; return [Chip] }",
    ],
    [
      "an object of them, as methods",
      "makeChip() { return { Chip() { return <b /> } } }",
    ],
  ])("is not one when it returns %s", (_what, body) => {
    expect(
      read({ "chip.tsx": `export default function ${body}` }).exported,
    ).toEqual([])
  })

  it("is one through an arrow that is only markup", () => {
    expect(
      named(
        read({ "chip.tsx": "const chip = () => <b />\nexport default chip" }),
      ),
    ).toEqual(["chip"])
  })
})

describe("a file that exports several components", () => {
  it("is read beside one that is not there", () => {
    root = makeTempRoot("dd-finding-", { "card.tsx": PARTS })
    const files = ["card.tsx", "gone.tsx"].map(file => join(root, file))
    const census = extractComponents(files, { root })
    expect(named(census)).toEqual(["Card", "CardHeader"])
    expect(census.diagnostics.map(d => d.code)).toEqual([
      "missing-component-file",
    ])
  })

  it("is read once for each contract that names one", () => {
    const census = read(
      { "card.tsx": PARTS },
      new Map([["card.tsx", ["Card", "CardHeader"]]]),
    )
    expect(census.components.map(({ title }) => title)).toEqual([
      "Card",
      "CardHeader",
    ])
    expect(propsOf(census)).toEqual({ Card: ["title"], CardHeader: ["dense"] })
    expect(census.exported).toEqual([
      { file: "card.tsx", name: "Card", titles: ["Card"] },
      { file: "card.tsx", name: "CardHeader", titles: ["CardHeader"] },
    ])
  })

  it("is listed from its syntax alone, unless there is nothing to parse it", () => {
    root = makeTempRoot("dd-finding-", { "card.tsx": PARTS })
    const files = [join(root, "card.tsx")]
    expect(listComponents(files, { root }).exported).toHaveLength(2)
    const none = listComponents(files, {
      root,
      tsModuleName: MISSING_TS_MODULE,
    })
    expect(none).toEqual({
      skipped: expect.stringContaining("typescript"),
      exported: [],
      diagnostics: [],
    })
  })

  it("is listed past a file it cannot read, as a diagnostic", () => {
    root = makeTempRoot("dd-finding-", { "card.tsx": PARTS })
    const listed = listComponents(
      [join(root, "card.tsx"), join(root, "gone.tsx")],
      { root },
    )
    expect(listed.exported.map(({ name }) => name)).toEqual([
      "Card",
      "CardHeader",
    ])
    expect(listed.diagnostics).toEqual([
      expect.objectContaining({
        code: "missing-source-file",
        file: "gone.tsx",
      }),
    ])
  })

  it.each([
    [
      "after",
      "export function Foo(props: P) { return <b /> }\nexport default observer(Foo)",
    ],
    [
      "before",
      "export default observer(Foo)\nexport function Foo(props: P) { return <b /> }",
    ],
    [
      "by a variable",
      "export const Foo = (props: P) => <b />\nexport default observer(Foo)",
    ],
  ])(
    "lists a default export wrapping a named component %s it once",
    (_where, body) => {
      const census = read(
        {
          "foo.tsx": `declare const observer: <T,>(c: T) => T\ntype P = { a: string }\n${body}`,
        },
        new Map([["foo.tsx", ["Foo"]]]),
      )
      expect(census.exported).toEqual([
        { file: "foo.tsx", name: "Foo", titles: ["Foo"] },
      ])
    },
  )

  it("names a default-exported namespace part for the file, imported as the default", () => {
    const parts = `
      import { forwardRef } from "react"
      type CP = { inset?: boolean }
      export const Root = () => <div />
      export const Trigger = () => <button />
      const Content = forwardRef<HTMLDivElement, CP>((props, ref) => <div ref={ref} />)
      export default Content`
    for (const titles of [
      undefined,
      new Map([["dialog.tsx", ["DialogContent"]]]),
    ]) {
      const census = read({ "dialog.tsx": parts }, titles)
      expect(named(census)).toEqual([
        "DialogRoot",
        "DialogTrigger",
        "DialogContent",
      ])
      const content = census.components.find(c => c.name === "DialogContent")
      expect(content).toMatchObject({ namedExport: false })
      expect(content).not.toHaveProperty("exportName")
      if (titles) expect(content.props.map(p => p.name)).toEqual(["inset"])
      removeTempRoot(root)
      root = undefined
    }
  })

  it("names a namespace's parts for the file, and answers to either name", () => {
    const census = read(
      { "ui/dialog.tsx": NAMESPACE, "ui/menu/index.tsx": NAMESPACE },
      new Map([["ui/dialog.tsx", ["Root", "DialogClose"]]]),
    )
    expect(named(census)).toEqual([
      "DialogRoot",
      "DialogClose",
      "MenuRoot",
      "MenuClose",
    ])
    expect(census.exported.map(({ titles }) => titles)).toEqual([
      ["Root"],
      ["DialogClose"],
      [],
      [],
    ])
    expect(census.components[1]).toMatchObject({
      name: "DialogClose",
      exportName: "Close",
    })
  })

  it("leaves names alone when the file exports its own, or the full one", () => {
    expect(
      named(
        read({
          "dialog.tsx": `${NAMESPACE}\nexport const Dialog = () => <p />`,
        }),
      ),
    ).toEqual(["Root", "Close", "Dialog"])
    removeTempRoot(root)
    expect(
      named(
        read({
          "tabs.tsx": `
            export const Root = () => <p />
            export const TabsList = () => <p />
            export const List = () => <p />
            export default () => <p />`,
        }),
      ),
    ).toEqual(["TabsRoot", "TabsList", "List", undefined])
  })

  it("is imported by the name it exports in a binding file", () => {
    const model = options =>
      buildCodeConnectModel(
        {
          id: "dialog-close",
          title: "DialogClose",
          sources: { code: { path: "ui/dialog.tsx" } },
        },
        { conventions: { codeConnectSuffix: ".figma.tsx" } },
        {},
        { namedExport: true, ...options },
      )
    expect(renderCodeConnect(model({ exportName: "Close" }))).toContain(
      "import { Close as DialogClose } from",
    )
    expect(renderCodeConnect(model())).toContain("import { DialogClose } from")
  })
})

describe("the commands", () => {
  const project = files => {
    root = makeTempRoot("dd-finding-", {
      "design-delta.json": {
        paths: { componentsDir: "ui", contractsDir: "contracts" },
      },
      ...files,
    })
  }
  const run = (...argv) =>
    runMain([...argv, "--quiet", "--config", join(root, "design-delta.json")])
  const audit = async () =>
    JSON.parse((await run("audit", "--components", "--json")).stdout)
  const uncontracted = ({ findings }) =>
    findings
      .filter(f => f.ruleId === "coverage/uncontracted-component")
      .map(({ message, data }) => [message, data.components])

  it("names every component with no contract, and none in a story file", async () => {
    project({
      "ui/card.tsx": PARTS,
      "ui/card.story.tsx": "export const Usage = () => <div />",
      "ui/card.spec.tsx": "export const Spec = () => <div />",
      "ui/plain.tsx": "export default () => <div />",
    })
    const before = await audit()
    expect(before.counts.exportedComponents).toBe(3)
    expect(uncontracted(before)).toEqual([
      [
        '"ui/card.tsx" exports 2 component(s) with no contract: Card and CardHeader',
        ["Card", "CardHeader"],
      ],
      [
        'component at "ui/plain.tsx" has no contract referencing it',
        ["an unnamed default export"],
      ],
    ])

    // A part with no file of its own is drafted, and found again, by name.
    expect((await run("scaffold", "CardHeader")).code).toBe(0)
    expect(uncontracted(await audit())[0]).toEqual([
      '"ui/card.tsx" exports 1 component(s) with no contract: Card',
      ["Card"],
    ])
    expect(
      JSON.parse((await run("impact", "CardHeader", "--json")).stdout).file,
    ).toBe("ui/card.tsx")

    expect((await run("scaffold", "--uncontracted")).code).toBe(0)
    expect(readdirSync(join(root, "contracts")).sort()).toEqual([
      "card-header.contract.json",
      "card.contract.json",
      "plain.contract.json",
    ])
    const after = await audit()
    expect(after.findings.map(f => f.ruleId)).not.toContain(
      "coverage/uncontracted-component",
    )
    expect(after.diagnostics).toEqual([])
    expect((await run("scaffold", "--uncontracted")).stdout).toBe(
      "no uncontracted components found\n",
    )
  })

  it("clears every finding of a shared binding file once one finding's expected is written (#315)", async () => {
    const contract = (title, nodeId) => ({
      schemaVersion: 1,
      id: title.toLowerCase(),
      title,
      sources: {
        code: { path: "ui/card.tsx" },
        design: { fileKey: "TestFileKey000000000001", nodeId },
      },
      codegen: { exampleContent: title },
      anatomy: { root: { type: "container", element: "section" } },
      props: {},
    })
    project({
      "ui/card.tsx": PARTS,
      "contracts/card.contract.json": contract("Card", "1:2"),
      "contracts/card-header.contract.json": contract("CardHeader", "3:4"),
    })
    writeJsonUnder(root, "design-delta.json", {
      paths: { componentsDir: "ui", contractsDir: "contracts" },
      conventions: { codeConnectSuffix: ".figma.tsx" },
      design: { provider: "figma" },
    })
    const bindings = async () =>
      (await audit()).findings.filter(f =>
        f.ruleId.startsWith("components/binding-file-"),
      )
    const before = await bindings()
    expect(before.map(f => [f.ruleId, f.entity])).toEqual([
      ["components/binding-file-missing", "card"],
      ["components/binding-file-missing", "cardheader"],
    ])
    expect(before[0].data.expected).toBe(before[1].data.expected)
    writeFileSync(join(root, "ui/card.figma.tsx"), before[0].data.expected)
    expect(await bindings()).toEqual([])
  })

  it("says a contract's component is missing beside one nobody could read", async () => {
    const contract = title => ({
      schemaVersion: 1,
      id: title.toLowerCase(),
      title,
      sources: { code: { path: "ui/mixed.tsx" } },
      anatomy: { root: { type: "container", element: "div" } },
      props: {},
    })
    project({
      "ui/mixed.tsx":
        "export function Loose(props) { return <div {...props} /> }",
      "contracts/loose.contract.json": contract("Loose"),
      "contracts/gone.contract.json": contract("Gone"),
    })
    const { findings } = await audit()
    expect(
      findings
        .filter(f => f.ruleId === "coverage/contract-only")
        .map(f => f.entity),
    ).toEqual(["gone"])
  })

  it("names the exports a misspelled title chooses none of, as scaffold does", async () => {
    project({
      "ui/card.tsx": PARTS,
      "contracts/crad.contract.json": {
        schemaVersion: 1,
        id: "crad",
        title: "Crad",
        sources: { code: { path: "ui/card.tsx" } },
        anatomy: { root: { type: "container", element: "section" } },
        props: {},
      },
    })
    expect(uncontracted(await audit())).toEqual([
      [
        '"ui/card.tsx" exports 2 component(s) with no contract: Card and CardHeader',
        ["Card", "CardHeader"],
      ],
    ])
  })

  it("writes a drafted contract where an absolute contracts folder says", async () => {
    project({ "ui/card.tsx": PARTS })
    const contractsDir = join(root, "elsewhere")
    writeJsonUnder(root, "design-delta.json", {
      paths: { componentsDir: "ui", contractsDir },
    })
    expect((await run("scaffold", "Card")).code).toBe(0)
    expect(existsSync(join(contractsDir, "card.contract.json"))).toBe(true)
  })
})
