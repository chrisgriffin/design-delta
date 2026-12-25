/**
 * anatomy-real-markup.test.js — `anatomy/*` raises no error on correct markup
 * (issue #132).
 *
 * Every other anatomy test hands `modules/anatomy.mjs` a hand-built census.
 * That is how the false errors this file covers stayed hidden: each one comes
 * from the gap between what real markup censuses to and what the checker
 * assumed it would. So every case here writes a small, generic `.tsx` file,
 * runs it through the framework adapter, and runs the result through the
 * checker against a contract that describes the markup correctly. A correct
 * contract must audit clean. Each group also keeps one control, so a fix that
 * silenced the rule outright would fail here too.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { runAnatomyCheck } from "../src/modules/anatomy.mjs"
import { runStylesCheck } from "../src/modules/styles.mjs"
import { censusStylesheetText } from "../src/sources/styles.mjs"
import {
  CENSUS_NODE_KINDS,
  extractJsxComponent,
} from "../src/sources/react/jsx.mjs"
import { loadContract } from "../src/spec/contracts.mjs"
import {
  buildScaffoldAnatomyVariants,
  buildScaffoldContract,
} from "../src/spec/scaffold.mjs"

const CODE_PATH = "widget.tsx"

let dir
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "anatomy-real-markup-"))
})
afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

let counter = 0
function census(source) {
  counter += 1
  const file = join(dir, `widget-${counter}.tsx`)
  writeFileSync(file, source)
  const result = extractJsxComponent(file, { label: CODE_PATH })
  expect(result.ok).toBe(true)
  return result.component
}

function contractFor(anatomy, extra = {}) {
  return {
    id: "widget",
    file: "widget.contract.json",
    contract: {
      id: "widget",
      title: "Widget",
      sources: { code: { path: CODE_PATH } },
      anatomy,
      ...extra,
    },
  }
}

function audit(source, anatomy) {
  const component = census(source)
  const findings = runAnatomyCheck(
    [contractFor(anatomy)],
    { components: [component] },
    {},
  )
  return findings.map(f => `${f.ruleId} ${f.entity}`)
}

// ---------------------------------------------------------------------------
// 1. A child rendered through an expression.
// ---------------------------------------------------------------------------

describe("#132 — absence under a parent with expression children is unproven", () => {
  it("a child passed in as an element prop (`<button>{icon}</button>`) is not missing", () => {
    const source = `
      export const Widget = ({ icon }: { icon: any }) => (
        <button type="button">{icon}</button>
      )`
    const anatomy = {
      root: { type: "container", element: "button", children: ["icon"] },
      icon: { type: "instance", instanceOf: "Icon" },
    }
    expect(audit(source, anatomy)).toEqual([])
  })

  it("a child rendered by a call (`{renderError()}`) is not missing", () => {
    const source = `
      function renderError() { return <p className="error">Failed</p> }
      export function Widget() {
        return <div className="field">{renderError()}</div>
      }`
    const anatomy = {
      root: { type: "container", element: "div", children: ["error"] },
      error: { type: "text", element: "p", content: "Failed" },
    }
    expect(audit(source, anatomy)).toEqual([])
  })

  it("control: a parent holding only literal text still reports the child missing", () => {
    const source = `
      export const Widget = () => <div className="field">Plain</div>`
    const anatomy = {
      root: { type: "container", element: "div", children: ["error"] },
      error: { type: "text", element: "p" },
    }
    expect(audit(source, anatomy)).toEqual([
      "anatomy/node-missing widget.error",
    ])
  })
})

// ---------------------------------------------------------------------------
// 2. A root tag held in a variable.
// ---------------------------------------------------------------------------

describe("#132 — a local tag variable resolves, or the root is unresolved", () => {
  it('a polymorphic `as: Tag = "div"` prop resolves to its default element', () => {
    const source = `
      export const Widget = ({ as: Tag = "div", children }: any) => (
        <Tag className="box">{children}</Tag>
      )`
    const component = census(source)
    expect(component.root).toEqual(
      expect.objectContaining({ kind: "element", tag: "div" }),
    )
    expect(
      audit(source, {
        root: {
          type: "container",
          element: "div",
          content: { $prop: "children" },
        },
      }),
    ).toEqual([])
  })

  it('a `const Tag = "h2"` in the body resolves to its literal', () => {
    const source = `
      export function Widget({ title }: { title: string }) {
        const Tag = "h2"
        return <Tag>{title}</Tag>
      }`
    expect(
      audit(source, {
        root: {
          type: "text",
          element: "h2",
          content: { $prop: "title" },
        },
      }),
    ).toEqual([])
  })

  it('`const Comp = asChild ? Slot : "button"` is an unresolved root, never <Comp/>', () => {
    const source = `
      import { Slot } from "./slot"
      export const Widget = ({ asChild, children }: any) => {
        const Comp = asChild ? Slot : "button"
        return <Comp className="trigger">{children}</Comp>
      }`
    const component = census(source)
    expect(component.root.kind).toBe("unresolved")
    const findings = audit(source, {
      root: {
        type: "container",
        element: "button",
        content: { $prop: "children" },
      },
    })
    expect(findings).not.toContainEqual(
      expect.stringContaining("anatomy/element-mismatch"),
    )
    expect(findings).toEqual(["anatomy/coverage-partial widget"])
  })

  // Wrappers that change only a value's type are gone at run time, so a cast,
  // `satisfies`, non-null assertion or extra parentheses around the binding —
  // or around either arm — never turns the choice into a component.
  it.each([
    ["an `as` cast", `(asChild ? Slot : "button") as React.ElementType`],
    ["`satisfies`", `(asChild ? Slot : "button") satisfies unknown`],
    ["a non-null assertion", `(asChild ? Slot : "button")!`],
    [
      "nested casts and parens",
      `((asChild ? Slot : "button") as any) as React.ElementType`,
    ],
    ["a cast arm", `asChild ? (Slot as any) : ("button" as const)`],
    ["a cast logical", `(asChild && Slot || "button") as React.ElementType`],
  ])("a choice under %s is an unresolved root, never <Comp/>", (_, value) => {
    const source = `
      import { Slot } from "./slot"
      export const Widget = ({ asChild, children }: any) => {
        const Comp = ${value}
        return <Comp className="trigger">{children}</Comp>
      }`
    expect(census(source).root.kind).toBe("unresolved")
    expect(
      audit(source, {
        root: {
          type: "container",
          element: "button",
          content: { $prop: "children" },
        },
      }),
    ).toEqual(["anatomy/coverage-partial widget"])
  })

  // A value that is not component-shaped may render an element, so a tag
  // holding one is unresolved — never a component by the local's name — and
  // correct markup gets no element or content error. A template string is
  // always an element, but which one is unknown.
  it.each([
    ["a template string", "`h${level}`"],
    ["a cast template string", "`h${level}` as keyof JSX.IntrinsicElements"],
    ["a lookup", "TAGS[level]"],
    ["an optional lookup", "TAGS?.[level]"],
    ["a concatenation", `"h" + level`],
    ["a choice with a lookup arm", "level ? TAGS[level] : Fallback"],
    ["a fallback to a lookup", "Override ?? TAGS[level]"],
    ["a nested choice", `level > 2 ? "h3" : level > 1 ? TAGS[level] : "h1"`],
  ])("a tag holding %s is an unresolved root, never <Tag/>", (_, value) => {
    const source = `
      import { Fallback } from "./fallback"
      const TAGS: any = { 1: "h1", 2: "h2" }
      export const Heading = ({ level, label, Override }: any) => {
        const Tag = ${value}
        return <Tag className="heading">{label}</Tag>
      }`
    expect(census(source).root.kind).toBe("unresolved")
    const findings = audit(source, {
      root: { type: "text", element: "h2", content: { $prop: "label" } },
    })
    expect(findings).not.toContainEqual(
      expect.stringContaining("anatomy/element-mismatch"),
    )
    expect(findings).not.toContainEqual(
      expect.stringContaining("anatomy/content-unbound"),
    )
  })

  // A prop holds whatever the caller passes — an element or a component — so
  // a tag read from one is unresolved in every form the program can receive
  // it in, never a component by the local's name. Only a string literal
  // default (the case above) names the element.
  it.each([
    [
      "a destructured prop with no default",
      `export function Box({ as: Tag, children }: any) {
        return <Tag className="b">{children}</Tag>
      }`,
    ],
    [
      "a destructured prop under its own name",
      `export function Box({ Tag, children }: any) {
        return <Tag className="b">{children}</Tag>
      }`,
    ],
    [
      "a destructured prop with a component default",
      `import { Fallback } from "./fallback"
      export function Box({ as: Tag = Fallback, children }: any) {
        return <Tag className="b">{children}</Tag>
      }`,
    ],
    [
      "a body const holding a prop local",
      `export const Box = ({ as, children }: any) => {
        const Tag = as
        return <Tag className="b">{children}</Tag>
      }`,
    ],
    [
      "a body const holding a cast prop local",
      `export const Box = ({ as, children }: any) => {
        const Tag = as as React.ElementType
        return <Tag className="b">{children}</Tag>
      }`,
    ],
    [
      "a member of the props object",
      `export function Box(props: any) {
        const Tag = props.as
        return <Tag className="b">{props.children}</Tag>
      }`,
    ],
    [
      "a lookup on the props object",
      `export function Box(props: any) {
        const Tag = props["as"]
        return <Tag className="b">{props.children}</Tag>
      }`,
    ],
    [
      "a body destructuring of the props object",
      `export function Box(props: any) {
        const { as: Tag, children } = props
        return <Tag className="b">{children}</Tag>
      }`,
    ],
    [
      "a member of a props rest",
      `export function Box({ children, ...rest }: any) {
        const Tag = rest.component
        return <Tag className="b">{children}</Tag>
      }`,
    ],
    [
      "a member of a props alias",
      `export function Box(props: any) {
        const p = props
        const Tag = p.as
        return <Tag className="b">{props.children}</Tag>
      }`,
    ],
    [
      "a choice between two props",
      `export function Box({ as, fallback, children }: any) {
        const Tag = as || fallback
        return <Tag className="b">{children}</Tag>
      }`,
    ],
  ])("a tag holding %s is an unresolved root, never <Tag/>", (_, source) => {
    expect(census(source).root.kind).toBe("unresolved")
    const findings = audit(source, {
      root: {
        type: "container",
        element: "div",
        content: { $prop: "children" },
      },
    })
    expect(findings).not.toContainEqual(
      expect.stringContaining("anatomy/element-mismatch"),
    )
    expect(findings).toEqual(["anatomy/coverage-partial widget"])
  })

  // Controls: a name the props do not hold is still read by its shape, and a
  // local that shadows a prop stops being one.
  it.each([
    [
      "a member of a non-props object",
      `import { Parts } from "./parts"
      export function Box({ children }: any) {
        const Tag = Parts.Root
        return <Tag>{children}</Tag>
      }`,
      "Tag",
    ],
    [
      "a body const shadowing a prop with a component",
      `import { Fallback } from "./fallback"
      export function Box({ as, children }: any) {
        {
          const as = Fallback
          const Tag = as
          return <Tag>{children}</Tag>
        }
      }`,
      "Tag",
    ],
  ])("a tag holding %s stays a component", (_, source, name) => {
    expect(census(source).root).toEqual(
      expect.objectContaining({ kind: "component", name }),
    )
  })

  // Controls: a component-shaped value still names a component.
  it.each([
    ["a name", "Fallback", "Tag"],
    ["a member", "Fallback.Inner", "Tag"],
    ["a wrapper call", "memo(Fallback)", "Tag"],
    ["a choice of components", "level ? Fallback : Fallback.Inner", "Tag"],
  ])("a tag holding %s stays a component", (_, value, name) => {
    const component = census(`
      import { memo } from "react"
      import { Fallback } from "./fallback"
      export const Heading = ({ level, label }: any) => {
        const Tag = ${value}
        return <Tag>{label}</Tag>
      }`)
    expect(component.root).toEqual(
      expect.objectContaining({ kind: "component", name }),
    )
  })

  it.each([
    ["an `as` cast", `"h2" as const`],
    ["`satisfies`", `("h2" satisfies string)`],
    ["a non-null assertion", `("h2" as any)!`],
  ])("a literal under %s resolves to its element", (_, value) => {
    const component = census(`
      export const Widget = ({ children }: any) => {
        const Tag = ${value}
        return <Tag>{children}</Tag>
      }`)
    expect(component.root).toEqual(
      expect.objectContaining({ kind: "element", tag: "h2" }),
    )
  })

  // A lowercase tag is a DOM element by JSX's own rule, so a same-named
  // local, from any of the three places a scope reads one, never changes it.
  it.each([
    [
      "a destructured prop default",
      `export function Widget({ title = "Close" }: any) {
        return <svg><title>{title}</title></svg>
      }`,
    ],
    [
      "a body const that may hold more than one value",
      `export function Widget(props: any) {
        const title = props.title ?? "Close"
        return <svg><title>{title}</title></svg>
      }`,
    ],
    [
      "a module-level const",
      `const title = "Close"
      export function Widget() {
        return <svg><title>{title}</title></svg>
      }`,
    ],
  ])("a lowercase tag is never read through %s", (_, source) => {
    const child = census(source).root.children[0]
    expect(child).toEqual(
      expect.objectContaining({ kind: "element", tag: "title" }),
    )
    expect(
      audit(source, {
        root: { type: "container", element: "svg", children: ["title"] },
        title: { type: "text", element: "title" },
      }),
    ).not.toContainEqual(expect.stringContaining("anatomy/element-mismatch"))
  })

  it("control: an imported component root is still a component", () => {
    const source = `
      import { Card } from "./card"
      export const Widget = () => <Card />`
    expect(census(source).root).toEqual(
      expect.objectContaining({ kind: "component", name: "Card" }),
    )
    expect(
      audit(source, { root: { type: "container", element: "div" } }),
    ).toEqual(["anatomy/element-mismatch widget.root"])
  })
})

describe("#132 — two branches that agree keep every node kind they share", () => {
  // The family: whatever kind a single return censuses a child to, two
  // identical returns must intersect to the same kind. A kind the fold does
  // not name must never come out as some other kind.
  const CHILDREN = [
    ["element", `<span>x</span>`, { kind: "element", tag: "span" }],
    ["component", `<Icon />`, { kind: "component", name: "Icon" }],
    ["text", `hello`, { kind: "text", value: "hello" }],
    ["expression", `{label}`, { kind: "expression", prop: "label" }],
    ["unknown", `{format(label)}`, { kind: "unknown" }],
    ["unresolved", `<Comp>{label}</Comp>`, { kind: "unresolved" }],
  ]

  it("covers every census node kind", () => {
    expect(CHILDREN.map(([kind]) => kind).sort()).toEqual(
      [...CENSUS_NODE_KINDS].sort(),
    )
  })

  it.each(CHILDREN)("a shared %s child survives the fold", (_, child, want) => {
    const body = `<div className="root">${child}</div>`
    const prelude = `
      import { Icon } from "./icon"
      import { Slot } from "./slot"
      const format = (s: any) => s`
    const single = census(`${prelude}
      export function Widget({ asChild, label }: any) {
        const Comp = asChild ? Slot : "button"
        return ${body}
      }`)
    const folded = census(`${prelude}
      export function Widget({ asChild, loading, label }: any) {
        const Comp = asChild ? Slot : "button"
        if (loading) return ${body}
        return ${body}
      }`)
    expect(single.root.children[0]).toEqual(expect.objectContaining(want))
    expect(folded.root.children[0]).toEqual(single.root.children[0])
  })

  it("a correct contract audits a folded unresolved child as partial, never a mismatch", () => {
    const source = `
      import { Slot } from "./slot"
      export function Widget({ asChild, loading, label }: any) {
        const Comp = asChild ? Slot : "button"
        if (loading) return <div className="root"><Comp>{label}</Comp></div>
        return <div className="root"><Comp>{label}</Comp></div>
      }`
    const findings = audit(source, {
      root: { type: "container", element: "div", children: ["trigger"] },
      trigger: {
        type: "container",
        element: "button",
        content: { $prop: "label" },
      },
    })
    expect(findings).not.toContainEqual(
      expect.stringContaining("anatomy/element-mismatch"),
    )
    expect(findings).toEqual(["anatomy/coverage-partial widget"])
  })

  it("control: branches that disagree on a tag still fold to unresolved", () => {
    const folded = census(`
      export function Widget({ loading }: any) {
        if (loading) return <div className="root"><span /></div>
        return <div className="root"><em /></div>
      }`)
    expect(folded.root.children[0]).toEqual({ kind: "unresolved" })
  })
})

// ---------------------------------------------------------------------------
// 3. Content: bound through props destructuring, and entity-decoded.
// ---------------------------------------------------------------------------

describe("#132 — content binds through destructuring and decodes entities", () => {
  it("a renamed destructured prop (`{label: text}`) binds to the prop", () => {
    const source = `
      export const Widget = ({ label: text }: { label: string }) => (
        <label>{text}</label>
      )`
    expect(
      audit(source, {
        root: { type: "text", element: "label", content: { $prop: "label" } },
      }),
    ).toEqual([])
  })

  it("a renamed prop destructured in the body binds to the prop", () => {
    const source = `
      export function Widget(props: { label: string }) {
        const { label: text } = props
        return <span>{text}</span>
      }`
    expect(
      audit(source, {
        root: { type: "text", element: "span", content: { $prop: "label" } },
      }),
    ).toEqual([])
  })

  it("literal text is entity-decoded (`&amp;`, `&#169;`)", () => {
    const source = `
      export const Widget = () => <span>Save &amp; close &#169;</span>`
    expect(
      audit(source, {
        root: { type: "text", element: "span", content: "Save & close ©" },
      }),
    ).toEqual([])
  })

  it("control: content that differs is still unbound", () => {
    const source = `
      export const Widget = () => <span>Save &amp; close</span>`
    expect(
      audit(source, {
        root: { type: "text", element: "span", content: "Save and close" },
      }),
    ).toEqual(["anatomy/content-unbound widget.root"])
  })
})

// ---------------------------------------------------------------------------
// 3b. A name means what the innermost declaration visible at the return says.
// ---------------------------------------------------------------------------

describe("#132 — names follow the language's own block scoping", () => {
  // The family: a declaration in a block the return is NOT inside never
  // changes a name, and a binding this reader does not interpret (`let`,
  // `var`, a function, a parameter, a loop variable) shadows an outer one.
  it.each([
    [
      "a const in a loop body",
      `export function Widget({ label: text, items }: any) {
        for (const x of items) { const text = x }
        return <p>{text}</p>
      }`,
    ],
    [
      "a const in an if block",
      `export function Widget({ label: text, flag }: any) {
        if (flag) { const text = "other" }
        return <p>{text}</p>
      }`,
    ],
    [
      "a const in a nested function",
      `export function Widget({ label: text }: any) {
        const onClick = () => { const text = 1 }
        return <p onClick={onClick}>{text}</p>
      }`,
    ],
  ])("content stays bound to the prop past %s", (_, source) => {
    expect(
      audit(source, {
        root: { type: "text", element: "p", content: { $prop: "label" } },
      }),
    ).toEqual([])
  })

  it.each([
    [
      "a top-level let",
      `import { Link } from "./link"
      const Wrapper = "section"
      export function Widget(props: any) {
        let Wrapper = props.as ?? Link
        return <Wrapper />
      }`,
    ],
    [
      "a var in a nested block",
      `import { Link } from "./link"
      const Wrapper = "section"
      export function Widget(props: any) {
        if (props.as) { var Wrapper = props.as }
        return <Wrapper />
      }`,
    ],
    [
      "a function declaration",
      `const Wrapper = "section"
      export function Widget() {
        function Wrapper() { return null }
        return <Wrapper />
      }`,
    ],
    [
      "a second parameter",
      `const Wrapper = "section"
      export function Widget(props: any, Wrapper: any) {
        return <Wrapper />
      }`,
    ],
    [
      "a loop variable",
      `const Wrapper = "section"
      export function Widget({ items }: any) {
        for (const Wrapper of items) return <Wrapper />
        return null
      }`,
    ],
    [
      "a nested destructured prop",
      `const Wrapper = "section"
      export function Widget({ slots: { Wrapper } }: any) {
        return <Wrapper />
      }`,
    ],
  ])("a module const tag is shadowed by %s", (_, source) => {
    expect(census(source).root).not.toEqual(
      expect.objectContaining({ kind: "element", tag: "section" }),
    )
  })

  it("control: a const in the block the return is inside still resolves", () => {
    const source = `
      export function Widget({ level }: any) {
        if (level) {
          const Tag = "h2"
          return <Tag />
        }
        return <h3 />
      }`
    const component = census(source)
    expect(component.branches.map(branch => branch.tag)).toEqual(["h2", "h3"])
  })

  it("control: a module const tag with no shadowing still resolves", () => {
    const source = `
      const Wrapper = "section"
      export function Widget() {
        return <Wrapper />
      }`
    expect(census(source).root).toEqual(
      expect.objectContaining({ kind: "element", tag: "section" }),
    )
  })
})

// A tag held in a binding this reader does not follow (`let`, `var`, a
// parameter, a loop or `catch` variable, a nested pattern) may hold an element
// or a component, so it is unresolved; only a function or class declaration
// names a component. A local aliasing another local reads what that one
// holds. Every case also audits a correct contract without a mismatch.
describe("#132 — a tag in an unfollowed binding is unresolved, never a component", () => {
  function expectUnresolvedRoot(source, element) {
    expect(census(source).root.kind).toBe("unresolved")
    const findings = audit(source, {
      root: { type: "container", element },
    })
    expect(findings).not.toContainEqual(
      expect.stringContaining("anatomy/element-mismatch"),
    )
  }

  it.each([
    [
      "a reassigned let",
      `export function Widget({ href }: any) {
        let Tag = "span"
        if (href) Tag = "a"
        return <Tag className="x" />
      }`,
    ],
    [
      "a var",
      `export function Widget() {
        var Tag = "span"
        return <Tag className="x" />
      }`,
    ],
    [
      "a let in the returning block",
      `export function Widget({ flag }: any) {
        if (flag) {
          let Tag = "span"
          return <Tag className="x" />
        }
        return null
      }`,
    ],
    [
      "a second parameter",
      `export function Widget(props: any, Tag: any) {
        return <Tag className="x" />
      }`,
    ],
    [
      "a catch variable",
      `export function Widget() {
        try { return null } catch (Tag) { return <Tag className="x" /> }
      }`,
    ],
    [
      "a loop variable",
      `export function Widget({ tags }: any) {
        for (const Tag of tags) return <Tag className="x" />
        return null
      }`,
    ],
    [
      "a module let",
      `let Tag = "span"
      export function Widget() {
        return <Tag className="x" />
      }`,
    ],
    [
      "a module var",
      `var Tag = "span"
      export function Widget() {
        return <Tag className="x" />
      }`,
    ],
    [
      "an array pattern",
      `export function Widget({ pair }: any) {
        const [Tag] = pair
        return <Tag className="x" />
      }`,
    ],
  ])("%s", (_, source) => expectUnresolvedRoot(source, "span"))

  it.each([
    [
      "a const aliasing a string local",
      `export function Widget() {
        const tag = "span"
        const Tag = tag
        return <Tag className="x" />
      }`,
    ],
    [
      "an alias of an alias",
      `export function Widget() {
        const a = "span"
        const b = a
        const Tag = b as any
        return <Tag className="x" />
      }`,
    ],
    [
      "a module const aliasing a module const",
      `const tag = "span"
      const Tag = tag
      export function Widget() {
        return <Tag className="x" />
      }`,
    ],
    [
      "a choice whose arms alias the same string",
      `const tag = "span"
      export function Widget({ flag }: any) {
        const Tag = flag ? tag : "span"
        return <Tag className="x" />
      }`,
    ],
  ])("%s resolves to its element", (_, source) => {
    expect(census(source).root).toEqual(
      expect.objectContaining({ kind: "element", tag: "span" }),
    )
    expect(
      audit(source, { root: { type: "container", element: "span" } }),
    ).toEqual([])
  })

  it.each([
    [
      "a const aliasing a let",
      `export function Widget({ href }: any) {
        let tag = "span"
        if (href) tag = "a"
        const Tag = tag
        return <Tag className="x" />
      }`,
    ],
    [
      "a const aliasing a parameter",
      `export function Widget(props: any, tag: any) {
        const Tag = tag
        return <Tag className="x" />
      }`,
    ],
    [
      "a const aliasing an unresolved choice",
      `import { Slot } from "./slot"
      export function Widget({ asChild }: any) {
        const tag = asChild ? Slot : "span"
        const Tag = tag
        return <Tag className="x" />
      }`,
    ],
  ])("%s is unresolved", (_, source) => expectUnresolvedRoot(source, "span"))

  it.each([
    [
      "a function declaration",
      `export function Widget() {
        function Tag() { return null }
        return <Tag className="x" />
      }`,
    ],
    [
      "a class declaration",
      `export function Widget() {
        class Tag {}
        return <Tag className="x" />
      }`,
    ],
    [
      "a const aliasing an imported component",
      `import { Button } from "./button"
      export function Widget() {
        const Tag = Button
        return <Tag className="x" />
      }`,
    ],
  ])("control: %s stays a component", (_, source) => {
    expect(census(source).root).toEqual(
      expect.objectContaining({ kind: "component", name: "Tag" }),
    )
  })
})

// ---------------------------------------------------------------------------
// 4. DOM attribute names.
// ---------------------------------------------------------------------------

describe("#132 — the adapter emits DOM attribute names", () => {
  const source = `
    export const Widget = () => (
      <label htmlFor="email" tabIndex={0} aria-live="polite" className="x">Email</label>
    )`

  it("`htmlFor` and `tabIndex` census as `for` and `tabindex`", () => {
    expect(census(source).root.attributes).toEqual({
      for: "email",
      tabindex: "0",
      "aria-live": "polite",
      class: "x",
    })
  })

  it("a contract written with DOM names audits clean", () => {
    expect(
      audit(source, {
        root: {
          type: "text",
          element: "label",
          content: "Email",
          attributes: { for: "email", tabindex: "0", "aria-live": "polite" },
        },
      }),
    ).toEqual([])
  })

  it("control: a wrong value is still a mismatch", () => {
    expect(
      audit(source, {
        root: {
          type: "text",
          element: "label",
          content: "Email",
          attributes: { for: "name" },
        },
      }),
    ).toEqual(["anatomy/attribute-mismatch widget.root"])
  })

  it("every SVG and XML name React renames censuses as its DOM name", () => {
    const renamed = {
      xmlnsXlink: "xmlns:xlink",
      xlinkActuate: "xlink:actuate",
      xlinkArcrole: "xlink:arcrole",
      xlinkHref: "xlink:href",
      xlinkRole: "xlink:role",
      xlinkShow: "xlink:show",
      xlinkTitle: "xlink:title",
      xlinkType: "xlink:type",
      xmlBase: "xml:base",
      xmlLang: "xml:lang",
      xmlSpace: "xml:space",
      fontVariant: "font-variant",
      fontStretch: "font-stretch",
      fontSizeAdjust: "font-size-adjust",
      colorRendering: "color-rendering",
      unicodeBidi: "unicode-bidi",
      glyphOrientationVertical: "glyph-orientation-vertical",
      horizAdvX: "horiz-adv-x",
      vertOriginY: "vert-origin-y",
      panose1: "panose-1",
      xHeight: "x-height",
    }
    const jsx = Object.keys(renamed)
      .map(name => `${name}="v"`)
      .join(" ")
    const attributes = census(
      `export const Widget = () => <svg ${jsx} viewBox="0 0 1 1" />`,
    ).root.attributes
    const expected = Object.fromEntries(
      Object.values(renamed).map(dom => [dom, "v"]),
    )
    expect(attributes).toEqual({ ...expected, viewBox: "0 0 1 1" })
  })

  // HTML attribute names are case-insensitive and the DOM records them
  // lower-cased; any camelCase prop React passes through unrenamed is that.
  it("a camelCase HTML prop outside the table censuses lower-cased", () => {
    const names = [
      "imageSrcSet",
      "imageSizes",
      "autoCorrect",
      "autoSave",
      "classID",
      "radioGroup",
      "disablePictureInPicture",
      "disableRemotePlayback",
    ]
    const jsx = names.map(name => `${name}="v"`).join(" ")
    expect(
      census(
        `export const Widget = () => <link ${jsx} aria-hidden="true" data-fooBar="x" onClick={go} defaultValue="d" />`,
      ).root.attributes,
    ).toEqual({
      ...Object.fromEntries(names.map(name => [name.toLowerCase(), "v"])),
      "aria-hidden": "true",
      "data-foobar": "x",
      onClick: { unresolved: true },
      defaultValue: "d",
    })
  })

  it("a contract declaring `imagesrcset` audits clean", () => {
    expect(
      audit(`export const Widget = () => <link imageSrcSet="a.png" />`, {
        root: {
          type: "frame",
          element: "link",
          attributes: { imagesrcset: "a.png" },
        },
      }),
    ).toEqual([])
  })

  // `aria-*` and `data-*` follow the element's namespace like every other
  // name: the HTML DOM lower-cases them, SVG keeps what was written.
  it("aria- and data- names census lower-cased on HTML, kept on SVG", () => {
    const root = census(`
      export const Widget = () => (
        <div data-testState="open" aria-labelledBy="q">
          <svg data-testState="open" aria-labelledBy="q" />
        </div>
      )`).root
    expect(root.attributes).toEqual({
      "data-teststate": "open",
      "aria-labelledby": "q",
    })
    expect(root.children[0].attributes).toEqual({
      "data-testState": "open",
      "aria-labelledBy": "q",
    })
  })

  it("a contract naming the DOM's data- and aria- names audits clean", () => {
    expect(
      audit(
        `export const Widget = () => <div data-testState="open" aria-labelledBy="q" />`,
        {
          root: {
            type: "container",
            element: "div",
            attributes: { "data-teststate": "open", "aria-labelledby": "q" },
          },
        },
      ),
    ).toEqual([])
  })

  // The namespace is the enclosing elements': SVG keeps case down the tree,
  // `foreignObject`'s children are HTML again, and an SVG-only tag with no
  // enclosing element (a component's root) is SVG.
  it("SVG descendants keep case; foreignObject children return to HTML", () => {
    const root = census(`
      export const Widget = () => (
        <svg viewBox="0 0 1 1">
          <a requiredExtensions="v"><path pathLength="1" /></a>
          <foreignObject requiredExtensions="v"><div autoCorrect="off" /></foreignObject>
        </svg>
      )`).root
    expect(root.attributes).toEqual({ viewBox: "0 0 1 1" })
    const [link, foreign] = root.children
    expect(link.attributes).toEqual({ requiredExtensions: "v" })
    expect(link.children[0].attributes).toEqual({ pathLength: "1" })
    expect(foreign.attributes).toEqual({ requiredExtensions: "v" })
    expect(foreign.children[0].attributes).toEqual({ autocorrect: "off" })
  })

  it("an SVG-only root keeps case; an ambiguous root reads as HTML", () => {
    expect(
      census(`export const Widget = () => <path pathLength="1" />`).root
        .attributes,
    ).toEqual({ pathLength: "1" })
    expect(
      census(
        `export const Widget = () => <a referrerPolicy="no-referrer" hrefLang="en" itemProp="url" />`,
      ).root.attributes,
    ).toEqual({
      referrerpolicy: "no-referrer",
      hreflang: "en",
      itemprop: "url",
    })
  })

  it("an exported SVG's `xmlnsXlink` matches a contract's `xmlns:xlink`", () => {
    expect(
      audit(
        `export const Widget = () => (
          <svg xmlnsXlink="http://www.w3.org/1999/xlink" viewBox="0 0 1 1" />
        )`,
        {
          root: {
            type: "frame",
            element: "svg",
            attributes: {
              "xmlns:xlink": "http://www.w3.org/1999/xlink",
              viewBox: "0 0 1 1",
            },
          },
        },
      ),
    ).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// 5. Scaffolded `$variants`, and styles on a variant-only node.
// ---------------------------------------------------------------------------

describe("#132 — a scaffolded contract with variants audits clean", () => {
  function scaffoldAndAudit(source, propNames) {
    const component = census(source)
    expect(component.reason).toBe("divergent-roots")
    const anatomy = buildScaffoldAnatomyVariants(
      component.branches,
      new Set(propNames),
    )
    const drafted = buildScaffoldContract({
      title: "Widget",
      id: "widget",
      codePath: CODE_PATH,
      props: propNames.map(name => ({
        name,
        type: "string",
        required: false,
      })),
      anatomy,
    })
    counter += 1
    const file = join(dir, `widget-${counter}.contract.json`)
    writeFileSync(file, JSON.stringify(drafted, null, 2))
    const loaded = loadContract(file, { label: "widget.contract.json" })
    expect(loaded.diagnostics).toEqual([])
    expect(loaded.ok).toBe(true)
    const findings = runAnatomyCheck(
      [
        {
          id: "widget",
          file: "widget.contract.json",
          contract: loaded.contract,
        },
      ],
      { components: [component] },
      {},
    )
    return { anatomy, findings: findings.map(f => `${f.ruleId} ${f.entity}`) }
  }

  it("a variant root that drops the base root's attributes and content", () => {
    const source = `
      export function Widget({ href, label }: { href?: string; label: string }) {
        if (href) return <a href={href}><span>{label}</span></a>
        return <button type="button">Go</button>
      }`
    expect(scaffoldAndAudit(source, ["href", "label"]).findings).toEqual([])
  })

  it("a variant child that drops a field the same-named base child carries", () => {
    const source = `
      export function Widget({ href }: { href?: string }) {
        if (href) return <a href={href}><span title="t" /></a>
        return <div><span>One</span></div>
      }`
    expect(scaffoldAndAudit(source, ["href"]).findings).toEqual([])
  })
})

describe("#132 — a node only a variant declares gets style checks", () => {
  it("styles bound to a variant-only node are compared", () => {
    const contracts = [
      contractFor(
        {
          root: { type: "container", element: "button" },
          $variants: {
            asLink: {
              when: "href is set",
              root: { type: "container", element: "a", children: ["external"] },
              external: { type: "glyph", element: "span" },
            },
          },
        },
        {
          sources: { code: { path: CODE_PATH, styles: "widget.css" } },
          styles: {
            external: { base: { color: { token: "acme.color.fg" } } },
          },
        },
      ),
    ]
    const styleCensus = {
      files: [
        {
          file: "widget.css",
          selectors: censusStylesheetText(".root {}\n.external { top: 0; }\n"),
        },
      ],
    }
    const findings = runStylesCheck(contracts, styleCensus, {})
    expect(findings.map(f => `${f.ruleId} ${f.entity}`)).toEqual([
      "styles/binding-missing widget.external",
    ])
  })
})
