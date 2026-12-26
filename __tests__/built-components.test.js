/**
 * built-components.test.js — a component a library builds with a call that is
 * given no function: a tag, another component, or a function of the same file
 * that returns one. The props type beside it is what says it is a component.
 */

import { join } from "node:path"

import {
  extractComponents,
  listComponents,
} from "../src/sources/react/extract.mjs"
import { extractJsxComponent } from "../src/sources/react/jsx.mjs"
import { runMain } from "./helpers/cli-capture.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  writeJsonUnder,
} from "./helpers/temp-dir.mjs"

const LIBRARY = `
export declare const styled: any
export declare const withPart: any
export declare const Base: any
export declare function createSafeContext<T>(name: string): T
`
const IMPORTS = `import { styled, withPart, Base, createSafeContext } from "./library"\n`

let root
afterEach(() => {
  if (root) removeTempRoot(root)
  root = undefined
})

const read = (body, titles, more = {}) => {
  root = makeTempRoot("dd-built-", {
    "library.ts": LIBRARY,
    "part.tsx": IMPORTS + body,
    ...more,
  })
  return extractComponents([join(root, "part.tsx")], {
    root,
    titles: titles && new Map([["part.tsx", titles]]),
  })
}
const named = census => census.exported.map(({ name }) => name)
const one = (body, title, more) => {
  const census = read(body, [title], more)
  expect(census.diagnostics).toEqual([])
  return census.components[0]
}
const structure = title =>
  extractJsxComponent(join(root, "part.tsx"), { title }).component

describe("a component built by a call that is given no function", () => {
  it.each([
    [
      "a type argument, on a tag",
      `interface ItemProps { size?: "sm" | "lg" }
       export const Part = withPart<HTMLDivElement, ItemProps>("div", "item")`,
    ],
    [
      "a type argument, on another library's component",
      `interface ItemProps { size?: "sm" | "lg" }
       export const Part = withPart<HTMLDivElement, ItemProps>(Base.Item, "item")`,
    ],
    [
      "an interface of its own name",
      `export interface PartProps { size?: "sm" | "lg" }
       export const Part = styled("span")`,
    ],
    [
      "a type of its own name",
      `type PartProps = { size?: "sm" | "lg" }
       const Part = styled(Base)
       export { Part }`,
    ],
    [
      "an imported type of its own name",
      `import type { PartProps } from "./types"
       export const Part = styled("span")`,
    ],
    [
      "the type it is cast to",
      `interface ItemProps { size?: "sm" | "lg" }
       export const Part = styled("a", {}) as Polymorphic<"a", ItemProps>`,
    ],
    [
      "the type it is declared as",
      `interface ItemProps { size?: "sm" | "lg" }
       export const Part: React.FC<ItemProps> = styled("a")`,
    ],
  ])("is found by %s", (_how, body) => {
    const part = one(body, "Part", {
      "types.ts": `export interface PartProps { size?: "sm" | "lg" }`,
    })
    expect(part).toMatchObject({
      name: "Part",
      namedExport: true,
      // The call can add a prop or take one away, which is not read.
      partialProps: true,
      props: [
        { name: "size", type: "enum", values: ["sm", "lg"], required: false },
      ],
    })
    expect(structure("Part")).toMatchObject({
      resolvable: false,
      reason: "built-by-call",
    })
  })

  it("is found, and its props said to be unread, when its type cannot be read", () => {
    const census = read(
      `export const Part = styled("a") as Polymorphic<"a", Lib.PartsProps>`,
      ["Part"],
    )
    expect(named(census)).toEqual(["Part"])
    expect(census.unreadableProps).toEqual(["part.tsx"])
  })

  it("is one component through a wrapper that adds nothing, and its own through another", () => {
    const census = read(`
      import { memo } from "react"
      import { observer } from "./library"
      interface PartProps { size?: string }
      const Part = styled("span")
      export const Same = memo(Part)
      export { Part }
      export const Watched = observer(Part)
      const lower = observer(Part)
      export default lower`)
    expect(named(census)).toEqual(["Same", "Watched", "lower"])
    expect(structure("Watched").reason).toBe("built-by-call")
  })
})

describe("a component built by a function of the same file", () => {
  it("is found, with the props of the component that function returns", () => {
    const part = one(
      `
      interface EdgeProps { icon?: string }
      function makeEdge({ name }: { name: string }) {
        const Component = ({ icon = "next" }: EdgeProps) => <b title={name}>{icon}</b>
        Component.displayName = name
        return withPart(Component)
      }
      export const Part = makeEdge({ name: "Part" })`,
      "Part",
    )
    expect(part).toMatchObject({ name: "Part", partialProps: true })
    expect(part.props).toEqual([
      { name: "icon", type: "string", default: "next", required: false },
    ])
    expect(structure("Part").reason).toBe("built-by-call")
  })

  it("is read by the type of its own name first", () => {
    const part = one(
      `
      export interface PartProps { align?: string }
      const makeCell = <P,>(tag: string) => (props: P) => <Base as={tag} {...props} />
      export const Part = makeCell<HTMLElement>("td")`,
      "Part",
    )
    expect(part.props.map(({ name }) => name)).toEqual(["align"])
  })

  it("is found through what that function builds in turn", () => {
    const census = read(`
      interface CellProps { align?: string }
      function makeCell(tag: string) { return pick(tag) ?? null }
      function makeRow() {
        const Component = withPart<CellProps>("tr")
        return Component
      }
      export const Row = makeRow()
      export const Cell = makeCell("td")
      export const Other = makeCell(1)`)
    // A tag and a type of its own name say it, whatever the function returns.
    expect(named(census)).toEqual(["Row", "Cell"])
  })
})

describe("a built component the file names again", () => {
  it.each([
    [
      "a call's type argument",
      `interface IconProps { size?: string }
       interface NextProps { dir: string }
       const Icon = styled("svg")
       export const Next = withPart<HTMLDivElement, NextProps>(Icon, "next")`,
    ],
    [
      "a type of its own name",
      `interface IconProps { size?: string }
       interface NextProps { dir: string }
       const Icon = styled("svg")
       export const Next = withPart(Icon, "next")`,
    ],
    [
      "the type it is declared as",
      `interface IconProps { size?: string }
       interface DirProps { dir: string }
       const Icon = styled("svg")
       export const Next: React.FC<DirProps> = withPart(Icon)`,
    ],
    [
      "the type it is cast to",
      `interface IconProps { size?: string }
       interface DirProps { dir: string }
       const Icon = styled("svg")
       export const Next = withPart(Icon) as Polymorphic<"a", DirProps>`,
    ],
    [
      "the type a function's component is cast to",
      `interface DirProps { dir: string }
       function makeEdge() {
         const C = (p: { size?: string }) => <b />
         return withPart(C)
       }
       export const Next = makeEdge() as Polymorphic<"a", DirProps>`,
    ],
    [
      "the type a function's component is declared as",
      `interface DirProps { dir: string }
       function makeEdge() {
         const C = (p: { size?: string }) => <b />
         return withPart<{ size?: string }>(C)
       }
       export const Next: React.FC<DirProps> = makeEdge()`,
    ],
  ])("is read by %s, not the one it was built from", (_how, body) => {
    const next = one(body, "Next")
    expect(next.props.map(({ name }) => name)).toEqual(["dir"])
  })

  it("is the default export's own, by a call's type argument", () => {
    const part = one(
      `interface IconProps { size?: string }
       interface NextProps { dir: string }
       const Icon = styled("svg")
       export default withPart<NextProps>(Icon)`,
      "Next",
    )
    expect(part.props.map(({ name }) => name)).toEqual(["dir"])
  })

  it("is two components when two calls built them", () => {
    const census = read(`
      interface AProps { a?: string }
      interface BProps { b?: string }
      const A = styled("a")
      const B = styled("b")
      export { A as B }
      export default B`)
    expect(census.exported).toHaveLength(2)
  })

  it("is one component when a default export wraps it", () => {
    const census = read(`
      import { observer } from "./library"
      interface PartProps { size?: string }
      const Part = styled("span")
      export { Part }
      export default observer(Part)`)
    expect(named(census)).toEqual(["Part"])
  })
})

describe("what is still not a component", () => {
  it.each([
    ["a call with no props type", `export const Cart = createStore("cart")`],
    [
      "a context that names a props type",
      `interface DialogProps { open: boolean }
       export const Dialog = createSafeContext<DialogProps>("dialog")`,
    ],
    [
      "a call cast to a context",
      `interface DialogProps { open: boolean }
       export const Dialog = make("dialog") as React.Context<DialogProps>`,
    ],
    [
      "a call given neither a tag nor a component",
      `interface SizesProps { a: string }
       export const Sizes = pick<SizesProps>(["sm", "lg"])
       export const Label = pick<SizesProps>("Not a tag")
       export const Empty = pick<SizesProps>()
       export const Lower = pick<SizesProps>(source.value)`,
    ],
    [
      "a lowercase name",
      `interface partProps { a: string }
       export const part = styled<partProps>("div")`,
    ],
    [
      "a function of the file that returns no component",
      `const sizes = ["sm"]
       function label() { return "sm" }
       export const Sizes = sizes("a b")
       export const Label = label()`,
    ],
    [
      "a list of values, or none",
      `interface SizesProps { a: string }
       export const Sizes = ["sm", "lg"]
       export let Later: SizesProps`,
    ],
  ])("is %s", (_what, body) => {
    expect(named(read(body))).toEqual([])
  })
})

it("is asked for a contract, drafted one, and then checked against it", async () => {
  root = makeTempRoot("dd-built-", {
    "ui/library.ts": LIBRARY,
    "ui/part.tsx": `${IMPORTS}
      export interface PartProps { size?: "sm" | "lg" }
      export const Part = styled("span")`,
  })
  writeJsonUnder(root, "design-delta.json", {
    paths: { componentsDir: "ui", contractsDir: "contracts" },
  })
  expect(
    listComponents([join(root, "ui/part.tsx")], { root }).exported,
  ).toMatchObject([{ name: "Part" }])
  const run = (...argv) =>
    runMain([...argv, "--quiet", "--config", join(root, "design-delta.json")])
  const found = async () =>
    JSON.parse(
      (await run("audit", "--components", "--json")).stdout,
    ).findings.map(({ ruleId }) => ruleId)

  expect(await found()).toEqual(["coverage/uncontracted-component"])
  expect((await run("scaffold", "Part")).code).toBe(0)
  // Its draft agrees with it; nothing in this project uses it yet.
  expect(await found()).toEqual(["components/unused-component"])
})
