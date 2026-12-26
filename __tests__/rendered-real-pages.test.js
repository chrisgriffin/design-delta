/**
 * rendered-real-pages.test.js — what the rendered checks got wrong on real
 * projects (issue #282): a component with a theme of its own, a style a
 * breakpoint changes, a background a gradient paints, and a page whose
 * stylesheet did not load.
 */

import { runRenderedCheck } from "../src/modules/rendered.mjs"
import { probe } from "../src/sources/rendered/probe.mjs"
import {
  renderedLines,
  renderedProject,
  servePages,
} from "./helpers/rendered-pages.mjs"
import { FakeElement } from "./helpers/fake-dom.mjs"
import {
  makeTempRoot,
  writeJsonUnder,
  writeUnder,
} from "./helpers/temp-dir.mjs"

const SNAPSHOT = ".agents/design-delta/snapshots/rendered-styles.json"

const page = (css, html = '<div class="card">Card</div>') => `<!doctype html>
  <style>
    :root { --ink: rgb(9, 9, 9); --paper: rgb(250, 250, 250);
      --line: rgb(99, 99, 99); --link: rgb(0, 0, 200); --near: 8px; --far: 24px }
    .card { color: var(--ink) } ${css}
  </style><main>${html}</main>`

const LIGHT = `--ink: rgb(1, 1, 1); --paper: rgb(255, 255, 255);
  --line: rgb(200, 200, 200); --link: rgb(0, 0, 255); --near: 8px;`

const PAGES = {
  // The theme is the card's own, by a rule beside others or nested in one.
  "/themed": page(
    `[data-theme="light"] { color-scheme: light; ${LIGHT} }
     @position-try --above { margin: 0 }
     .card { background: var(--paper) }`,
    '<div class="card" data-theme="light">Card</div>',
  ),
  "/themed-nested": page(
    `div { &.light { ${LIGHT} } } .card { background: var(--paper) }`,
    '<div class="card light">Card</div>',
  ),
  // One token given by the card's own rule, and one by its style attribute,
  // beside a theme that gives them too.
  "/own": page(
    `[data-theme="light"] { ${LIGHT} }
     .card { background: var(--paper); border-radius: var(--near) }
     .card { --near: 3px }`,
    '<div class="card" data-theme="light" style="--paper: rgb(3, 2, 1)">Card</div>',
  ),
  // The card's own rule, with a token only its hover rule reads.
  "/own-on-hover": page(
    `.card { background: var(--paper); --paper: rgb(3, 2, 1); --link: rgb(4, 5, 6) }
     .card:hover { color: var(--link) }`,
  ),
  // A reset that gives every element a few, one of them read here.
  "/reset": page(
    `*, ::before { --ring: 0 0 rgb(0, 0, 0); --a: 1; --b: 1; --c: 1 }
     .card { box-shadow: var(--ring), 0 1px 2px rgb(7, 7, 7) }`,
  ),
  "/wide":
    page(`.card { gap: var(--near); padding: var(--near); margin: var(--near) }
    @media (min-width: 700px) {
      .card { gap: var(--far); padding: 37px; margin: 0 }
    }
    .dark .card { gap: 5px }`),
  "/gradient": page(
    ".card { background: linear-gradient(var(--paper), var(--paper)) }",
  ),
  "/typed-gradient": page(
    ".card { background: linear-gradient(rgb(1, 2, 3), rgb(1, 2, 3)) }",
  ),
  "/unstyled": `<link rel="stylesheet" href="/gone.css">${page("")}`,
  "/cut-off": `<link rel="stylesheet" href="/cut.css">${page("")}`,
  // A port nothing listens on, as a font service is when offline.
  "/no-fonts": `<link rel="stylesheet" href="http://127.0.0.1:1/font.css">${page("")}`,
}

const served = servePages((url, response) => {
  if (url === "/cut.css") return response.destroy()
  response.statusCode = PAGES[url] ? 200 : 404
  response.setHeader("content-type", "text/html")
  response.end(PAGES[url] ?? "")
})

let root
const { run, json, audit, observed, saved } = renderedProject(() => root)

const token = id => ({ token: id })
const contract = base => ({
  schemaVersion: 1,
  id: "card",
  title: "Card",
  sources: { code: { path: "components/card.tsx" } },
  anatomy: { root: { type: "container", element: "div" } },
  props: {},
  styles: { root: { base: { color: token("ink"), ...base } } },
})
const rendered = (url, rest) => ({
  baseUrl: served.url,
  components: { card: { url, elements: { root: ".card" } } },
  ...rest,
})
const project = (url, base, rest) => {
  root = makeTempRoot("dd-real-pages-", {
    "design-delta.json": {
      paths: { componentsDir: "components", contractsDir: "components" },
      rendered: rendered(url, rest),
    },
    "components/card.tsx":
      "export function Card() { return <div className='card' /> }\n",
    "components/card.contract.json": contract(base),
  })
}

const PAPER = { background: token("paper") }
const NEAR = { all: token("near") }

describe("read in a real browser", () => {
  it.each(["/themed", "/themed-nested"])(
    "follows a token the page's theme gives to the component itself (%s)",
    async url => {
      project(url, PAPER)
      expect(await observed()).toEqual([])
    },
    60000,
  )

  it("still calls a token the component gives itself hardcoded", async () => {
    project("/own", { ...PAPER, borderRadius: NEAR })
    expect(await observed()).toEqual([
      'raw-value: "root" declares the token "near" for "borderRadius" [startStart, startEnd, endStart, endEnd], but the page shows a hardcoded 3px: no custom property moves it',
      'raw-value: "root" declares the token "paper" for "background", but the page shows a hardcoded rgb(3, 2, 1): no custom property moves it',
    ])
  }, 60000)

  it("does so when the component reads another of them only on hover", async () => {
    project("/own-on-hover", PAPER)
    expect(await observed()).toContain(
      'raw-value: "root" declares the token "paper" for "background", but the page shows a hardcoded rgb(3, 2, 1): no custom property moves it',
    )
  }, 60000)

  it("takes no rule for every element as a theme", async () => {
    project("/reset")
    expect(await observed()).toEqual([
      expect.stringMatching(
        /^undeclared-value: "root" shows a hardcoded .*"boxShadow"/,
      ),
    ])
  }, 60000)

  it("takes the value a stylesheet starts from, and still reports one typed into a media query", async () => {
    const gap = token("near")
    project(
      "/wide",
      { gap, padding: NEAR, margin: NEAR },
      { dark: { class: "dark" } },
    )
    expect(await observed()).toEqual([
      // Dark mode changes it at every width.
      'raw-value: "root" declares the token "near" for "gap" [row, column], but the page shows a hardcoded 5px in dark mode: no custom property moves it',
      'undeclared-value: "root" shows a hardcoded 37px for "padding" on a wide page, though a narrow one follows the declared token',
    ])
  }, 60000)

  it("finds the token in the gradient that paints a background", async () => {
    project("/gradient", PAPER)
    expect(await observed()).toEqual([])
  }, 60000)

  it("reports a gradient with its colors typed in", async () => {
    project("/typed-gradient", PAPER)
    expect(await observed()).toEqual([
      'raw-value: "root" declares the token "paper" for "background", but the page shows a hardcoded linear-gradient(rgb(1, 2, 3), rgb(1, 2, 3)): no custom property moves it',
    ])
  }, 60000)

  it.each([
    ["/unstyled", "/gone.css did not load (404)"],
    ["/cut-off", "/cut.css did not load (net::ERR_EMPTY_RESPONSE)"],
  ])(
    "does not read a page whose own stylesheet did not load (%s)",
    async (url, why) => {
      project(url)
      expect(await json("observe")).toMatchObject({
        counts: { components: 1, read: 0 },
        failures: [
          { id: "card", reason: `${served.url}${url}: its stylesheet ${why}` },
        ],
      })
    },
    60000,
  )

  it("reads one that lacks only another origin's", async () => {
    project("/no-fonts")
    expect(await observed()).toEqual([])
  }, 60000)
})

// The probe's text runs in the browser above, where coverage cannot see it.
describe("the probe, on a stand-in for a component with tokens of its own", () => {
  afterEach(() => {
    delete globalThis.document
  })

  // A card that is given the page's tokens again, by `rules`: what its color
  // and its background then follow.
  const follows = (rules, { matching, style }) => {
    const variables = { "--ink": "red", "--paper": "white", "--link": "blue" }
    const html = new FakeElement(null, { variables })
    const card = new FakeElement(html, {
      variables,
      matching,
      style,
      styles: {
        color: v => v("--ink"),
        "background-image": v => `linear-gradient(${v("--paper")})`,
      },
    })
    globalThis.document = {
      styleSheets: [{ cssRules: rules }],
      adoptedStyleSheets: [],
      createElement: () => new FakeElement(null, { matching: ["*"] }),
      querySelectorAll: () => [],
      querySelector: () => card,
    }
    const [{ styles }] = probe({ root: ".card" }).elements
    expect(card.style.cssText).toBe(style ?? "")
    return ["color", "background-image"].flatMap(
      name => styles.find(({ property }) => property === name).follows,
    )
  }
  const rule = (selectorText, cssText, cssRules) => ({
    selectorText,
    style: Object.assign(cssText.match(/--\w+(?=:)/g) ?? [], { cssText }),
    cssRules,
  })
  const ALL = "--ink: red; --paper: white; --link: blue"

  it.each([
    ["a theme's rule", [rule(".light", ALL)], [".light"]],
    [
      "one nested in another",
      [rule("div", "margin: 0", [rule("&.light", ALL)])],
      ["div", ":is(div).light"],
    ],
  ])("follows what %s gives it", (_, rules, matching) => {
    expect(follows(rules, { matching })).toEqual(["--ink", "--paper"])
  })

  it.each([
    [
      "a rule for tokens it uses",
      [rule(".card", "--ink: red; --paper: white")],
    ],
    [
      "a rule with one it uses on hover",
      [
        rule(".card", ALL),
        rule(".card:hover", "color: var(--link)"),
        rule(".card:not(:hover)", "margin: 0"),
      ],
    ],
    ["a rule for every element", [rule("*", ALL)]],
    ["a rule for something else", [rule(".menu", ALL)]],
  ])("follows nothing given by %s", (_, rules) => {
    expect(follows(rules, { matching: [".card", "*"] })).toEqual([])
  })

  it("keeps what its style attribute gives, whatever the theme says", () => {
    const style = "--ink: red "
    expect(
      follows([rule(".light", ALL)], { matching: [".light"], style }),
    ).toEqual(["--paper"])
  })
})

describe("a page that breaks when it is made narrow", () => {
  it("is read at its own width, and says why not at the other", async () => {
    project("/wide", { gap: token("near") })
    writeUnder(
      root,
      "node_modules/playwright/index.js",
      `let width
      module.exports = { chromium: { launch: async () => ({ close: async () => {},
        newContext: async () => ({ newPage: async () => ({
          on() {}, setViewportSize: async size => { width = size.width },
          goto: async () => null, waitForFunction: async () => {}, close: async () => {},
          evaluate: async () => {
            if (width < 1280) throw new Error("the page crashed")
            return { reach: { checked: [], disabled: [], hover: [], focus: [], within: [] },
              variables: ["--near"], used: [], elements: [{ name: "root", styles: [] }] }
          },
        }) }) }) } }`,
    )
    await run("observe")
    expect(saved().components[0].narrow).toEqual({
      reason: "it could not be read: the page crashed",
    })
  })
})

describe("a snapshot saved before pages were read narrow", () => {
  it("is still read, and says what it lacks", async () => {
    project("/wide", { gap: token("near") })
    await run("observe")
    const { components, ...rest } = saved()
    const [{ narrow, ...component }] = components
    expect(narrow.elements).toHaveLength(1)
    writeJsonUnder(root, SNAPSHOT, { ...rest, components: [component] })
    const { diagnostics, findings } = await audit()
    expect(diagnostics).toEqual([
      expect.objectContaining({ code: "rendered-snapshot-no-narrow" }),
    ])
    expect(renderedLines(findings)).toContain(
      'token-mismatch: "root" declares the token "near" for "gap" [row, column], but on the page it follows --far',
    )
  }, 60000)
})

describe("judging a page read at two widths", () => {
  const gap = (value, follows) => ({
    name: "root",
    styles: ["row-gap", "column-gap"].map(property => ({
      property,
      value,
      set: true,
      follows,
    })),
  })
  const judge = narrow =>
    renderedLines(
      runRenderedCheck(
        [{ id: "card", contract: contract({ gap: token("near") }) }],
        [
          {
            id: "card",
            variables: ["--near", "--far"],
            elements: [gap("24px", ["--far"])],
            states: [],
            narrow,
          },
        ],
        { rendered: rendered("/wide") },
      ).findings,
    ).filter(line => line.includes("gap"))

  it("keeps the finding when the narrow page does not follow the token either, or was not read", () => {
    const mismatch = [
      'token-mismatch: "root" declares the token "near" for "gap" [row, column], but on the page it follows --far',
    ]
    expect(judge({ elements: [gap("4px", [])] })).toEqual(mismatch)
    expect(judge({ reason: "it could not be read" })).toEqual(mismatch)
    expect(judge({ elements: [gap("8px", ["--near"])] })).toEqual([])
  })
})
