/**
 * styles-variant-selectors.test.js — which rule of a stylesheet a contract's
 * style variant is compared with (issue #305): one written flat, one written
 * on the component's root for a child, a boolean's data attribute, and a
 * design-only state's class.
 */

import { runStylesCheck } from "../src/modules/styles.mjs"
import { censusStylesheetText } from "../src/sources/styles.mjs"

const PROPS = {
  tone: { type: "enum", values: ["plain", "radar"] },
  mood: { type: "enum", values: ["late", "radar"] },
  state: { type: "enum", values: ["hover", "error", "late"], code: "none" },
  bleed: { type: "boolean" },
}
const RADAR = { tone: "radar" }
const BLEED = { bleed: true }
const ERROR = { state: "error" }
const LATE = { state: "late" }

// The rules reported for a contract whose `element` binds its color to the
// token `on` in the variant `when`, or in each of several, and a stylesheet with `css` beside its base rules.
const check = (
  css,
  when,
  {
    element = "title",
    base,
    rules = ".title { margin: 0 }",
    props: extra = {},
  } = {},
) => {
  const whens = Array.isArray(when) ? when : [when]
  const contract = {
    sources: { code: { path: "frame.tsx", styles: "frame.css" } },
    props: { ...PROPS, ...extra },
    anatomy: {
      root: { type: "container", codeClass: "frame" },
      title: { type: "text" },
      head: { type: "container" },
    },
    styles: {
      [element]: {
        base,
        variants: whens.map(when => ({ when, color: { token: "on" } })),
      },
    },
  }
  const selectors = censusStylesheetText(
    `.frame { display: grid } .head { margin: 0 } ${rules} ${css}`,
  )
  return runStylesCheck([{ id: "frame", contract }], {
    files: [{ file: "frame.css", selectors }],
  }).map(({ ruleId }) => ruleId)
}

describe("a variant is compared with its rule (#305)", () => {
  const ROOT = { element: "root" }
  it.each([
    ['.frame[data-tone="radar"] .title', RADAR, {}],
    [".frame[data-tone='radar'] .title", RADAR, {}],
    [".frame[data-tone=radar] .title", RADAR, {}],
    ['.frame[data-tone="radar"] > .title', RADAR, {}],
    ['.frame[data-tone="radar"] .head > .title', RADAR, {}],
    [".frame.radar .title", RADAR, {}],
    [".radar .title", RADAR, {}],
    [".frame[data-bleed] .title", BLEED, {}],
    [".frame:hover .title", { state: "hover" }, {}],
    ['.title[data-tone="radar"]', RADAR, {}],
    [".frame[data-bleed]", BLEED, ROOT],
    ['.frame[data-bleed="true"]', BLEED, ROOT],
    [".frame.radar", RADAR, ROOT],
    [".hasError .title", ERROR, {}],
    [".frame.isError .title", ERROR, {}],
    ['.frame[data-state="error"] .title', ERROR, {}],
    [".frame.hasError", ERROR, ROOT],
    [".hasError", ERROR, ROOT],
    [".stateLate .title", LATE, {}],
  ])("%s for %j", (selector, when, options) => {
    const variant = declaration =>
      check(`${selector} { ${declaration} }`, when, options)
    expect(variant("color: var(--on)")).toEqual([])
    expect(variant("color: var(--off)")).toEqual(["styles/token-mismatch"])
    expect(variant("color: red")).toEqual(["styles/raw-value"])
    expect(variant("margin: 0")).toEqual(["styles/binding-missing"])
  })
})

describe("a variant is not guessed (#305)", () => {
  const ON = "{ color: var(--on) }"
  it.each([
    [
      "two conventions on the root",
      `.frame[data-tone="radar"] .title ${ON} .frame.radar .title ${ON}`,
      RADAR,
    ],
    [
      "two paths under the root",
      `.frame[data-tone="radar"] .title ${ON} .frame[data-tone="radar"] .head .title ${ON}`,
      RADAR,
    ],
    [
      "a bare attribute and one that is true",
      `.frame[data-bleed] .title ${ON} .frame[data-bleed="true"] .title ${ON}`,
      BLEED,
    ],
    [
      "a bare attribute, for one value of an enum",
      `.frame[data-tone] .title ${ON}`,
      RADAR,
    ],
    [
      "only narrower cases of the variant",
      `.frame[data-tone="radar"]:hover .title ${ON} .frame[data-tone="radar"] .head:hover .title ${ON}`,
      RADAR,
    ],
    [
      "a class of the prop's own that styles something else (#184)",
      `.frame.toneRadar .head { margin: 0 } .frame.radar .title ${ON}`,
      RADAR,
    ],
    [
      "two conventions on the child, though the root has one",
      `.title.radar ${ON} .title[data-tone="radar"] ${ON} .frame.radar .title ${ON}`,
      RADAR,
    ],
    [
      "two spellings of the prop's own class, beside the bare value",
      `.frame.toneRadar .title ${ON} .frame.tone-radar .title ${ON} .frame.radar .title ${ON}`,
      RADAR,
    ],
    [
      "a state's pseudo-class on no element in particular",
      `:hover .title ${ON}`,
      { state: "hover" },
    ],
  ])("%s", (_, css, when) => {
    expect(check(css, when)).toEqual(["styles/variant-unmapped"])
  })

  it("one selector two variants could be", () => {
    const both = [RADAR, { mood: "radar" }]
    expect(check(`.frame.radar .title ${ON}`, both)).toEqual([
      "styles/variant-unmapped",
      "styles/variant-unmapped",
    ])
    // The prop with a class of its own is told apart.
    const css = `.frame.radar .title ${ON} .frame.moodRadar .title ${ON}`
    expect(check(css, both)).toEqual([])
  })

  it("a root variant with no rule of its own", () => {
    const css = `.frame[data-tone="radar"] .title { margin: 0 }`
    expect(check(css, RADAR, { element: "root" })).toEqual([
      "styles/variant-unmapped",
    ])
  })

  // Each class is also reported as one no contract maps to.
  it.each([
    ["a bare class, for a design-only state", ".error", ERROR],
    ["a state's class, when another prop takes the value", ".isLate", LATE],
    ...[".hasError", ".isError", ".frame.hasError"].map(selector => [
      "a state's class, when a boolean prop is named after the value",
      selector,
      ERROR,
      { error: { type: "boolean" } },
    ]),
    ...[".hasError", ".isError"].map(selector => [
      "a state's class, when a boolean prop is named as that class",
      selector,
      ERROR,
      { [selector.slice(1)]: { type: "boolean" } },
    ]),
    [
      "a state's class, when a boolean prop's own state class is the same",
      ".isError",
      { state: "error" },
      { error: { type: "boolean" } },
    ],
    [
      "a state's class, when another design-only prop takes the value",
      ".hasError",
      ERROR,
      { status: { type: "enum", values: ["error"], code: "none" } },
    ],
    [
      "a class, for a state CSS has a pseudo-class for",
      ".isHover",
      { state: "hover" },
    ],
  ])("%s: %s", (_, selector, when, props = {}) => {
    const found = check(`${selector} .title ${ON}`, when, { props })
    expect(found).toContain("styles/variant-unmapped")
    expect(found).not.toContain("styles/token-mismatch")
  })
})

it("a state's class no variant names is still reported as unread (#305)", () => {
  const css = ".frame.radar .title { color: var(--on) } .hasError { margin: 0 }"
  expect(check(css, RADAR)).toEqual(["styles/selector-unread"])
})

describe("an element styled only in a variant (#305)", () => {
  const css = `.frame[data-tone="radar"] .title { color: var(--on) }`

  it("is compared with the variant, and its base with nothing", () => {
    expect(check(css, RADAR, { rules: "" })).toEqual([])
  })

  it("says its base was not checked when the contract declares one", () => {
    const base = { color: { token: "off" } }
    expect(check(css, RADAR, { rules: "", base })).toEqual([
      "styles/element-unmapped",
    ])
  })
})

it("a prop with no values leaves a state's class its own (#305)", () => {
  const props = { label: { type: "string" } }
  const css = ".hasError .title { color: var(--off) }"
  expect(check(css, ERROR, { props })).toEqual(["styles/token-mismatch"])
})
