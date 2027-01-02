/**
 * prop-type-resolution.test.js — issue #341: a prop type the compiler read
 * but the contract has no word for (a ref, a `Date`, an array, a
 * per-breakpoint object) is not a type that could not be found. The first is
 * said once, as a diagnostic; only the second is a
 * `components/prop-type-unresolved` finding.
 */

import { join } from "node:path"

import { runComponentsCheck } from "../src/modules/components.mjs"
import { extractComponent } from "../src/sources/react/extract.mjs"
import { audit, auditJson } from "./helpers/cli-audit.mjs"
import { withSyntheticProject } from "./helpers/cli-capture.mjs"
import { SYNTHETIC_PATHS } from "./helpers/synthetic-project.mjs"
import { useTempRoot, writeUnder } from "./helpers/temp-dir.mjs"

const RULE = "components/prop-type-unresolved"
const CODE = "prop-types-not-compared"
const FILE = `${SYNTHETIC_PATHS.componentsDir}/timeline/timeline.tsx`

// What an installed React's own types say a ref is.
const REACT_TYPES = `export interface RefObject<T> { current: T | null }
export type RefCallback<T> = (instance: T | null) => void
export type Ref<T> = RefCallback<T> | RefObject<T> | null
`

// Runs `fn` in a project whose one component, Timeline, takes the props
// `members` lists, each one contracted as a slot unless `specs` says more.
function withTimeline({ members, prelude = "", specs = {} }, fn) {
  const props = Object.fromEntries(
    Object.keys(members).map(name => [
      name,
      { type: "slot", required: false, ...specs[name] },
    ]),
  )
  const body = Object.entries(members).map(([name, type]) =>
    type === null ? `  ${name}?` : `  ${name}?: ${type}`,
  )
  const timeline = {
    name: "timeline",
    dir: "timeline",
    tsx: `${prelude}
export type TimelineProps = {
${body.join("\n")}
}

export function Timeline(props: TimelineProps) {
  return <div />
}
`,
    contract: {
      id: "timeline",
      title: "Timeline",
      status: "published",
      sources: { code: { path: FILE } },
      props,
    },
  }
  return withSyntheticProject(
    project => {
      writeUnder(project.root, "node_modules/react/index.d.ts", REACT_TYPES)
      return fn(project)
    },
    { components: [timeline] },
  )
}

// The audit's answer about Timeline's prop types: the props reported as
// unresolved, every type finding's rule, and the not-compared diagnostics.
const auditTypes = options =>
  withTimeline(options, async project => {
    const { code, payload } = await auditJson(project, "--components", "--json")
    expect(code).toBe(0)
    const { findings, diagnostics } = payload
    const unresolved = findings.filter(({ ruleId }) => ruleId === RULE)
    return {
      unresolved: unresolved.map(({ data }) => data.prop),
      severities: [...new Set(unresolved.map(({ severity }) => severity))],
      mismatched: findings
        .filter(({ ruleId }) => ruleId === "components/prop-type-mismatch")
        .map(({ data }) => data.prop),
      notCompared: diagnostics.filter(entry => entry.code === CODE),
    }
  })

const READ = {
  bubbleRef: "Ref<HTMLDivElement>",
  columns: "{ xs?: number; md?: number }",
  items: "Item[]",
  startDate: "Date",
}
const READ_PRELUDE = `import type { Ref } from "react"
type Item = { id: string }`

describe("issue #341 — a type that was read but has no contract word", () => {
  it("is no finding, and the run says its type was not compared", async () => {
    const result = await auditTypes({ members: READ, prelude: READ_PRELUDE })
    expect(result.unresolved).toEqual([])
    expect(result.mismatched).toEqual([])
    expect(result.notCompared).toEqual([
      {
        code: CODE,
        file: FILE,
        message: expect.stringContaining(
          '"bubbleRef", "columns", "items" and "startDate"',
        ),
      },
    ])
    expect(result.notCompared[0].message).toContain('contract "timeline"')
  })

  it("is said in the human output too", async () => {
    await withTimeline(
      { members: READ, prelude: READ_PRELUDE },
      async project => {
        const { stdout } = await audit(project, "--components")
        expect(stdout).toContain(`${FILE}: [${CODE}]`)
        expect(stdout).not.toContain(RULE)
      },
    )
  })

  it("is still `unknown` in the census, never a slot", async () => {
    await withTimeline({ members: READ, prelude: READ_PRELUDE }, ({ root }) => {
      const { component } = extractComponent(join(root, FILE), { root })
      expect(component.props.map(({ type }) => type)).toEqual(
        Object.keys(READ).map(() => "unknown"),
      )
      expect(component.uncomparableProps).toEqual(Object.keys(READ))
    })
  })

  it("says nothing about a prop the contract does not ask to compare", async () => {
    const { notCompared, unresolved } = await auditTypes({
      members: { startDate: "Date", label: "string" },
      specs: {
        startDate: { code: "unverified" },
        label: { type: "string" },
      },
    })
    expect({ notCompared, unresolved }).toEqual({
      notCompared: [],
      unresolved: [],
    })
  })

  it("leaves the prop's other comparisons running", () => {
    const findings = runComponentsCheck(
      [
        {
          id: "timeline",
          contract: {
            id: "timeline",
            title: "Timeline",
            sources: { code: { path: FILE } },
            props: { startDate: { type: "slot", required: true } },
          },
        },
      ],
      {
        components: [
          {
            file: FILE,
            props: [{ name: "startDate", type: "unknown", required: false }],
            uncomparableProps: ["startDate"],
          },
        ],
      },
    )
    expect(findings.map(({ ruleId }) => ruleId)).toEqual([
      "components/prop-optionality-mismatch",
    ])
  })
})

describe("issue #341 — a type that could not be found", () => {
  it("still reports prop-type-unresolved at review, beside a type that was read", async () => {
    const result = await auditTypes({
      members: { shade: "Shade", startDate: "Date" },
      prelude: 'import type { Shade } from "@/not/there"',
    })
    expect(result.unresolved).toEqual(["shade"])
    expect(result.severities).toEqual(["review"])
    expect(result.notCompared).toHaveLength(1)
    expect(result.notCompared[0].message).toContain('"startDate"')
    expect(result.notCompared[0].message).not.toContain('"shade"')
  })

  // Each of these has a type of its own (an array, a union of key types), made
  // out of a name that leads nowhere.
  it.each([
    ["an array of it", "Missing[]"],
    ["an argument to a type that was found", "Record<string, Missing>"],
    ["the keys of a value", "keyof typeof sizes"],
    ["the keys of a value, through the project's own alias", "SizeKey"],
    ["a type named by its module", 'Array<import("@/not/there").Item>'],
    ["any, which says nothing", "any"],
    ["no type at all", null],
  ])("still reports %s", async (_, type) => {
    const result = await auditTypes({
      members: { part: type },
      prelude: `import { sizes, type Missing } from "@/not/there"
type SizeKey = keyof typeof sizes`,
    })
    expect(result.unresolved).toEqual(["part"])
    expect(result.notCompared).toEqual([])
  })

  // An object or a list is one whatever it holds, so what the type was
  // written with decides, in either spelling.
  it.each([
    ["an object with a member of it", "{ a: Missing }"],
    ["a list of an aliased object with one", "AliasItem[]"],
    ["a list of an interface with one", "InterfaceItem[]"],
    ["a list of an alias of any", "Loose[]"],
    ["a list of a type parameter", "Listed<string>['items']"],
  ])("reads %s", async (_, type) => {
    const result = await auditTypes({
      members: { part: type },
      prelude: `import type { Missing } from "@/not/there"
type AliasItem = { a: Missing }
interface InterfaceItem { a: Missing }
type Loose = any
type Listed<T> = { items: T[] }`,
    })
    expect(result.unresolved).toEqual([])
    expect(result.notCompared).toHaveLength(1)
  })

  it("reads an alias that names itself without looping", async () => {
    const result = await auditTypes({
      members: { tree: "Tree" },
      prelude: "type Tree = { children: Tree[] }",
    })
    expect(result.unresolved).toEqual([])
    expect(result.notCompared).toHaveLength(1)
  })
})

describe("issue #341 — a census of one component's own file", () => {
  const temp = useTempRoot("dd-prop-type-")
  const uncomparable = (arms, generics = "") => {
    writeUnder(
      temp.root,
      "Sample.tsx",
      `import type { Missing } from "@/not/there"
export function Sample${generics}(props: ${arms}) { return null }`,
    )
    const { component } = extractComponent(join(temp.root, "Sample.tsx"))
    return component.uncomparableProps
  }

  it("counts a union's prop when every member's type was", () => {
    expect(uncomparable('{ m: "a" } | { m: number }')).toEqual(["m"])
    expect(uncomparable("{ m: Date } | { m: string[] }")).toEqual(["m"])
  })

  it("does not when one member's type was not found", () => {
    expect(uncomparable("{ m: Missing } | { m: Date }")).toBeUndefined()
  })

  // What a parameter stands for is the caller's to say, so nothing was read.
  it("does not count a type its own parameter decides", () => {
    expect(
      uncomparable(
        "{ a: T; b: T | boolean; c: keyof T; d: T[]; e: T['x'] }",
        "<T extends { x: unknown }>",
      ),
    ).toEqual(["d"])
  })

  // The arm a discriminated union gives a key it leaves out says no type.
  it.each([
    "href?: undefined",
    "href: undefined",
    "href?: null",
    "href: undefined | null",
    "href?: Nothing",
    "href?: never",
  ])("reads a prop beside an arm that says %s", arm => {
    writeUnder(
      temp.root,
      "Link.tsx",
      `type Nothing = undefined
export function Link(props: { variant: "link"; href: string } | { variant: "button"; ${arm} }) { return null }`,
    )
    const { component } = extractComponent(join(temp.root, "Link.tsx"))
    expect(component.uncomparableProps).toBeUndefined()
    expect(component.props.find(prop => prop.name === "href")).toMatchObject({
      type: "string",
      required: false,
    })
  })

  it("keeps a method beside an arm that gives it no type", () => {
    writeUnder(
      temp.root,
      "Act.tsx",
      `export function Act(props: { variant: "a"; run(): void } | { variant: "b"; run?: undefined }) { return null }`,
    )
    const { component } = extractComponent(join(temp.root, "Act.tsx"))
    expect(component.props.find(prop => prop.name === "run")).toMatchObject({
      type: "function",
      required: false,
    })
  })

  it("counts a length beside a number", () => {
    expect(uncomparable("{ w: number | `${number}px` }")).toEqual(["w"])
  })
})
