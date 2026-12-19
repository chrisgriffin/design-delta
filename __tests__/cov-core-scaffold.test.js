/**
 * cov-core-scaffold.test.js — anatomy drafting on the inputs the main suite
 * leaves unpinned: names that sanitize to nothing or start with a digit, a
 * third sibling of one tag, and a variant whose nodes differ from the base in
 * a child list's length, in a null or list-shaped content, or in a base field
 * the variant node lacks (which renames it).
 */

import {
  buildScaffoldAnatomy,
  buildScaffoldAnatomyVariants,
} from "../src/spec/scaffold.mjs"

const el = (tag, children) => ({
  kind: "element",
  tag,
  ...(children ? { children } : {}),
})
const text = value => ({ kind: "text", value })

describe("buildScaffoldAnatomy — node names", () => {
  it("names an unsanitizable tag `node`, prefixes a digit, and counts on past 2", () => {
    const anatomy = buildScaffoldAnatomy(
      el("div", [
        el("-"),
        el("3d"),
        { kind: "component", name: "" },
        el("span"),
        el("span"),
        el("span"),
      ]),
      new Set(),
    )
    expect(anatomy.root.children).toEqual([
      "node",
      "n3d",
      "node2",
      "span",
      "span2",
      "span3",
    ])
    expect(anatomy.node).toEqual({ type: "container", element: "-" })
    expect(anatomy.node2).toMatchObject({ type: "instance", instanceOf: "" })
  })
})

describe("buildScaffoldAnatomyVariants — what counts as differing", () => {
  const anatomy = buildScaffoldAnatomyVariants(
    [
      el("div", [
        el("span", [text("Hi")]),
        el("span", [text("Yo")]),
        el("ul", [el("li")]),
        el("ol", [el("li")]),
        el("p", [text("x")]),
        el("em", [{ kind: "expression", prop: "label" }]),
      ]),
      el("a", [
        el("span", [el("b")]),
        el("span", [text("Yo")]),
        el("ul", [el("li")]),
        el("ol", [el("li"), el("li")]),
        el("p", [text(null)]),
        el("em", [text(["x"])]),
      ]),
    ],
    new Set(["label"]),
  )

  it("keeps the base as the first branch drew it", () => {
    expect(anatomy.root.children).toEqual([
      "span",
      "span2",
      "ul",
      "ol",
      "p",
      "em",
    ])
    expect(anatomy.span).toEqual({
      type: "container",
      element: "span",
      content: "Hi",
    })
  })

  it("inherits equal nodes and child lists, and overrides only what differs", () => {
    const { when, _scaffold, ...nodes } = anatomy.$variants.asA
    expect(when).toBe("TODO: say when this branch renders")
    expect(_scaffold.todo).toMatch(/^`when` is documentation/)
    expect(nodes).toEqual({
      // `span` lacks the base span's `content`, so it is renamed past the
      // base's own `span2` and the variant root's children follow.
      root: {
        type: "container",
        element: "a",
        children: ["span3", "span2", "ul", "ol", "p", "em"],
      },
      span3: { type: "container", element: "span", children: ["b"] },
      b: { type: "container", element: "b" },
      ol: { type: "container", element: "ol", children: ["li2", "li3"] },
      li3: { type: "container", element: "li" },
      p: { type: "container", element: "p", content: null },
      em: { type: "container", element: "em", content: ["x"] },
    })
  })
})
