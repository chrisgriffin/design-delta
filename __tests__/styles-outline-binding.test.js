/**
 * styles-outline-binding.test.js — issue #294: a contract binds an outline's
 * color and width, so a focus ring the stylesheet loses, or binds to another
 * token, is reported. A contract with no outline binding reads as before.
 */

import { validateContract } from "../src/spec/contracts.mjs"
import { runRenderedCheck } from "../src/modules/rendered.mjs"
import { runStylesCheck } from "../src/modules/styles.mjs"
import { censusStylesheetText } from "../src/sources/styles.mjs"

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

function button(styles) {
  return {
    id: "button",
    title: "Button",
    sources: { code: { styles: "button.css" } },
    props: PROPS,
    anatomy: { root: { type: "container" } },
    styles: { root: styles },
  }
}

// The stylesheet text through the real census, findings as `rule property`.
function audit(styles, css) {
  const contract = button(styles)
  return runStylesCheck(
    [{ id: "button", file: "button.contract.json", contract }],
    { files: [{ file: "button.css", selectors: censusStylesheetText(css) }] },
    config,
  ).map(({ ruleId, data }) => `${ruleId} ${data?.property ?? ""}`.trim())
}

const RIGHT = `.button { color: var(--acme-color-ink) }
  .button:focus-visible {
    outline-color: var(--acme-color-ring);
    outline-width: var(--acme-ring);
  }`

describe("#294 the contract schema", () => {
  it("#294 takes an outline in the base styles and on a variant", () => {
    const styles = { base: { outline: { ...RING, style: "solid" } } }
    expect(validateContract(button(styles)).ok).toBe(true)
    expect(validateContract(button({ variants: [ON_FOCUS] })).ok).toBe(true)
  })

  it("#294 refuses a key an outline does not have", () => {
    const styles = { base: { outline: { offset: token("acme.ring") } } }
    expect(validateContract(button(styles)).ok).toBe(false)
  })
})

describe("#294 the stylesheet", () => {
  it("#294 a ring bound as declared, on focus, is not reported", () => {
    expect(audit({ variants: [ON_FOCUS] }, RIGHT)).toEqual([])
  })

  it("#294 a focus rule that lost its outline is a missing binding", () => {
    const css = `.button:focus-visible { color: var(--acme-color-ink) }`
    expect(audit({ variants: [ON_FOCUS] }, css)).toEqual([
      "styles/binding-missing outline.color",
      "styles/binding-missing outline.width",
    ])
  })

  it("#294 a base outline that is gone is a missing binding", () => {
    expect(
      audit({ base: { outline: RING } }, ".button { color: red }"),
    ).toEqual([
      "styles/binding-missing outline.color",
      "styles/binding-missing outline.width",
    ])
  })

  it("#294 an outline bound to another token is a mismatch", () => {
    const css = `.button {
      outline-color: var(--acme-color-other);
      outline-width: var(--acme-other);
    }`
    expect(audit({ base: { outline: RING } }, css)).toEqual([
      "styles/token-mismatch outline.color",
      "styles/token-mismatch outline.width",
    ])
  })

  it("#294 a single var() under `outline` cannot say which part it binds, as under `border`", () => {
    const shorthand = ".button { outline: var(--acme-color-other) }"
    const compound = ".button { outline: 2px solid var(--acme-color-other) }"
    expect(audit({ base: { outline: RING } }, shorthand)).toEqual([])
    expect(audit({ base: { outline: RING } }, compound)).toEqual([])
  })

  it("#294 a contract with no outline reads as it did: an outline token is not unexpected", () => {
    expect(audit({ base: { color: token("acme.color.ink") } }, RIGHT)).toEqual(
      [],
    )
    expect(
      audit(
        { base: { color: token("acme.color.ink") } },
        ".button { color: var(--acme-color-ink); outline-color: var(--acme-color-ring) }",
      ),
    ).toEqual([])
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
      ...button({ variants: [ON_FOCUS] }),
      id: "save",
      sources: { code: { path: "save.tsx" } },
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
    }),
  )
  let root
  const { observed } = renderedProject(() => root)
  const project = url => {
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
        ...button({ variants: [ON_FOCUS] }),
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
})
