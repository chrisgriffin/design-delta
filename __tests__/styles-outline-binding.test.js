/**
 * styles-outline-binding.test.js — issue #294: a contract binds an outline's
 * color and width, so a focus ring the stylesheet loses, or binds to another
 * token, is reported. A contract with no outline binding reads as before.
 */

import { validateContract } from "../src/spec/contracts.mjs"
import { runRenderedCheck } from "../src/modules/rendered.mjs"
import {
  PROPERTY_DEFS,
  resolveCssFinest,
  runStylesCheck,
} from "../src/modules/styles.mjs"
import { draftStyleProps } from "../src/spec/scaffold.mjs"
import {
  censusStylesheetText,
  classifyDeclarationValue,
} from "../src/sources/styles.mjs"

import {
  renderedLines,
  renderedProject,
  respondWith,
  servePages,
} from "./helpers/rendered-pages.mjs"
import { makeTempRoot } from "./helpers/temp-dir.mjs"

const PREFIX = "--acme-"
const config = { conventions: { cssVarPrefix: PREFIX } }
const token = id => ({ token: id })
const RING = { color: token("acme.color.ring"), width: token("acme.ring") }
// The state is one the browser puts the element in, not a prop the code takes.
const PROPS = {
  focus: { type: "enum", values: ["focus-visible"], code: "none" },
}
const ON_FOCUS = { when: { focus: "focus-visible" }, outline: RING }

const INK = { color: token("acme.color.ink") }

function button({ base = INK, variants } = {}) {
  return {
    id: "button",
    title: "Button",
    sources: { code: { path: "button.tsx", styles: "button.css" } },
    props: PROPS,
    anatomy: { root: { type: "container" } },
    styles: {
      root: { ...(base ? { base } : {}), ...(variants ? { variants } : {}) },
    },
  }
}

// The stylesheet text through the real census, findings as `rule property`.
function audit(styles, css) {
  const contract = button(styles)
  return runStylesCheck(
    [{ id: "button", file: "button.contract.json", contract }],
    { files: [{ file: "button.css", selectors: censusStylesheetText(css) }] },
    config,
  )
    .map(({ ruleId, data }) => `${ruleId} ${data?.property ?? ""}`.trim())
    .sort()
}

// A button's stylesheet, with `focus` the declarations of its focus rule.
const sheet = focus => `.button {
  color: var(--acme-color-ink);
  ${focus === undefined ? "" : `&:focus-visible { ${focus} }`}
}`
const RIGHT = sheet(
  "outline-color: var(--acme-color-ring); outline-width: var(--acme-ring);",
)
const MISSING = [
  "styles/binding-missing outline.color",
  "styles/binding-missing outline.width",
]

describe("#294 the contract schema", () => {
  it("#294 takes an outline in the base styles and on a variant", () => {
    const base = { outline: { ...RING, style: "solid" } }
    expect(validateContract(button({ base })).diagnostics).toEqual([])
    expect(validateContract(button({ variants: [ON_FOCUS] }))).toMatchObject({
      ok: true,
    })
  })

  it("#294 refuses a key an outline does not have", () => {
    const base = { outline: { offset: token("acme.ring") } }
    expect(validateContract(button({ base })).ok).toBe(false)
  })
})

describe("#294 the stylesheet", () => {
  const onFocus = { variants: [ON_FOCUS] }

  it("#294 a ring bound as declared, on focus, is not reported", () => {
    expect(audit(onFocus, RIGHT)).toEqual([])
  })

  it("#294 a focus rule that lost its outline is a missing binding", () => {
    expect(audit(onFocus, sheet("text-decoration: underline;"))).toEqual(
      MISSING,
    )
  })

  it("#294 a deleted focus rule is no longer a clean report", () => {
    expect(audit(onFocus, sheet())).toEqual(["styles/variant-unmapped"])
  })

  it("#294 a base outline that is gone is a missing binding", () => {
    expect(audit({ base: { ...INK, outline: RING } }, sheet())).toEqual(MISSING)
  })

  it("#294 an outline bound to another token is a mismatch", () => {
    const css = sheet(
      "outline-color: var(--acme-color-other); outline-width: var(--acme-other);",
    )
    expect(audit(onFocus, css)).toEqual([
      "styles/token-mismatch outline.color",
      "styles/token-mismatch outline.width",
    ])
  })

  it("#294 one var() under `outline` cannot say which part it binds, as under `border`", () => {
    expect(audit(onFocus, sheet("outline: var(--acme-color-other);"))).toEqual(
      [],
    )
    expect(
      audit(onFocus, sheet("outline: 2px solid var(--acme-color-other);")),
    ).toEqual([])
  })

  it("#294 an element that names part of an outline is swept for the rest, as for `border`", () => {
    const base = { ...INK, outline: { color: RING.color } }
    const css = sheet().replace(
      "{",
      "{ outline-color: var(--acme-color-ring); outline-width: var(--acme-other);",
    )
    expect(audit({ base }, css)).toEqual([
      "styles/binding-unexpected outline.width",
    ])
  })

  it("#294 a later `outline:` resets the longhands it covers, as `background:` does", () => {
    const css = sheet().replace(
      "{",
      "{ outline-color: var(--acme-color-ring); outline-width: var(--acme-ring); outline: 3px solid red;",
    )
    expect(audit({ base: { ...INK, outline: RING } }, css)).toEqual([
      "styles/raw-value outline.color",
      "styles/raw-value outline.width",
    ])
  })

  // An unconditional shorthand sets every longhand it covers, so a longhand in
  // a condition (forced colors, a breakpoint) never fills one in: the class
  // is every shorthand SHORTHAND_RESETS lists, nested or in a later rule.
  it.each([
    [
      "nested",
      `.button { color: var(--acme-color-ink); &:focus-visible { outline: 2px solid var(--acme-color-ring); } @media (forced-colors: active) { &:focus-visible { outline-color: Highlight; } } }`,
    ],
    [
      "in a later rule",
      `.button { color: var(--acme-color-ink); &:focus-visible { outline: 2px solid var(--acme-color-ring); } } .button { @media (forced-colors: active) { &:focus-visible { outline-color: Highlight; outline-width: 3px; } } }`,
    ],
  ])(
    "#294 a conditional outline longhand does not fill one an unconditional `outline:` set (%s)",
    (_, css) => {
      expect(audit({ variants: [ON_FOCUS] }, css)).toEqual([])
    },
  )

  it.each([
    ["outline", "outline-color: Highlight"],
    ["background", "background-color: Canvas"],
  ])(
    "#294 the census keeps no conditional %s longhand under an unconditional shorthand",
    (shorthand, longhand) => {
      const css = `.a { ${shorthand}: var(--acme-x); } @media (forced-colors: active) { .a { ${longhand}; } }`
      const [entry] = censusStylesheetText(css)
      expect(entry.declarations.map(d => d.property)).toEqual([shorthand])
    },
  )

  it("#294 a conditional longhand still fills one only a conditional `outline:` set", () => {
    const css = `@media (forced-colors: active) { .a { outline: 2px solid var(--acme-x); } } @media (min-width: 1px) { .a { outline-color: Highlight; } }`
    const [entry] = censusStylesheetText(css)
    expect(entry.declarations.map(d => d.property)).toEqual([
      "outline",
      "outline-color",
    ])
  })

  it("#294 scaffold drafts no outline, so a reset's `outline: none` is not a binding", () => {
    const declarations = new Map(
      ["outline: none", "color: red"].map(text => {
        const [property, value] = text.split(": ")
        return [property, { property, ...classifyDeclarationValue(value) }]
      }),
    )
    const { props } = draftStyleProps(
      PROPERTY_DEFS,
      def =>
        resolveCssFinest(
          declarations,
          def.finestSlots,
          def.fallbacks,
          def.cssNames,
          def.shorthands,
        ),
      () => [],
    )
    expect(props).toEqual({ color: "raw(red)" })
  })

  it("#294 a contract with no outline reads as it did: an outline token is not unexpected", () => {
    expect(audit({}, RIGHT)).toEqual([])
    const css = `.button {
      color: var(--acme-color-ink);
      outline-color: var(--acme-color-ring);
    }`
    expect(audit({}, css)).toEqual([])
  })
})

describe("#294 the rendered page", () => {
  const style = (property, value, follows = []) => ({
    property,
    value,
    set: true,
    follows,
  })
  // `focus` is what the element showed on keyboard focus; at rest it drew no
  // outline, so the page gives none.
  const judge = focus => {
    const contract = {
      ...button({ base: null, variants: [ON_FOCUS] }),
      id: "save",
    }
    const { findings } = runRenderedCheck(
      [{ id: "save", contract }],
      [
        {
          id: "save",
          variables: ["--acme-color-ring", "--acme-ring", "--acme-other"],
          interactions: ["focus"],
          elements: [{ name: "root", styles: [] }],
          states: [
            { state: "focus", elements: [{ name: "root", styles: focus }] },
          ],
        },
      ],
      { rendered: { components: { save: { url: "/", elements: {} } } } },
    )
    return renderedLines(findings)
  }

  it("#294 holds the ring on focus to the tokens declared for it", () => {
    expect(
      judge([
        style("outline-color", "red", ["--acme-color-ring"]),
        style("outline-width", "2px", ["--acme-ring"]),
      ]),
    ).toEqual([])
    expect(
      judge([
        style("outline-color", "red", ["--acme-other"]),
        style("outline-width", "2px"),
      ]),
    ).toEqual([
      'raw-value: "root" declares the token "acme.ring" for "outline.width", but the page shows a hardcoded 2px on keyboard focus: no custom property moves it',
      'token-mismatch: "root" declares the token "acme.color.ring" for "outline.color", but on the page it follows --acme-other on keyboard focus',
    ])
  })

  it("#294 says no outline is drawn when the focused page draws none", () => {
    expect(judge([])).toEqual([
      'unchecked: "root" declares the token "acme.color.ring" for "outline.color", which was not checked on the page on keyboard focus: no outline is drawn',
      'unchecked: "root" declares the token "acme.ring" for "outline.width", which was not checked on the page on keyboard focus: no outline is drawn',
    ])
  })

  it("#294 asks for a new reading when the page was read before an outline's width was", () => {
    expect(
      judge([style("outline-color", "red", ["--acme-color-ring"])]),
    ).toEqual([
      'unchecked: "root" declares the token "acme.ring" for "outline.width", which was not checked on the page on keyboard focus: an earlier version read the page — run `design-delta observe`',
    ])
  })
})

describe("#294 read in a real browser", () => {
  const page = ring => `<!doctype html><html><style>
    :root { --acme-color-ring: rgb(0, 0, 9); --acme-ring: 3px }
    .button:focus-visible { outline: ${ring} solid }</style>
    <main><button class="button">Save</button></main></html>`
  const served = servePages(
    respondWith({
      "/bound": page("var(--acme-ring) var(--acme-color-ring)"),
      "/fixed": page("3px rgb(0, 0, 255)"),
      "/wide": `<!doctype html><html><style>
        :root { --acme-color-ring: rgb(0, 0, 9); --acme-ring: 3px }
        .button { outline: var(--acme-ring) solid var(--acme-color-ring) }
        @media (min-width: 700px) { .button { outline-width: 5px } }</style>
        <main><button class="button">Save</button></main></html>`,
    }),
  )
  let root
  const { observed } = renderedProject(() => root)
  const project = (url, styles = { base: null, variants: [ON_FOCUS] }) => {
    root = makeTempRoot("dd-outline-", {
      "design-delta.json": {
        paths: { componentsDir: "components", contractsDir: "components" },
        conventions: { cssVarPrefix: PREFIX },
        rendered: {
          baseUrl: served.url,
          components: { save: { url, elements: { root: ".button" } } },
        },
      },
      "components/save.tsx":
        "export function Save() { return <button className='button' /> }\n",
      "components/save.contract.json": {
        ...button(styles),
        id: "save",
        title: "Save",
        sources: { code: { path: "components/save.tsx" } },
      },
    })
  }

  it("#294 reads the ring's width and color on keyboard focus", async () => {
    project("/bound")
    expect(await observed()).toEqual([])
    project("/fixed")
    expect(await observed()).toEqual([
      'raw-value: "root" declares the token "acme.color.ring" for "outline.color", but the page shows a hardcoded rgb(0, 0, 255) on keyboard focus: no custom property moves it',
      'raw-value: "root" declares the token "acme.ring" for "outline.width", but the page shows a hardcoded 3px on keyboard focus: no custom property moves it',
    ])
  }, 60000)

  it("#294 reports an outline width a media query types in", async () => {
    project("/wide", { base: { outline: RING } })
    expect(await observed()).toEqual([
      'undeclared-value: "root" shows a hardcoded 5px for "outline.width" on a wide page, though a narrow one follows the declared token',
    ])
  }, 60000)
})
