/**
 * rendered-states.test.js — the rendered page on hover, on keyboard focus and
 * in dark mode (ADR-007). The pages with a fault in them are read
 * in a real headless browser; what each reading means is judged without one.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { variablesOnPages } from "../src/cli/rendered-pages.mjs"
import { runRenderedCheck } from "../src/modules/rendered.mjs"

import {
  renderedLines as lines,
  runAgainst,
  servePages,
} from "./helpers/rendered-pages.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  writeJsonUnder,
} from "./helpers/temp-dir.mjs"

const SNAPSHOT = ".agents/design-delta/snapshots/rendered-styles.json"

const TOKENS = `
  :root { --primary: rgb(10, 20, 30); --ink: rgb(200, 0, 0); --ring: rgb(0, 0, 9);
    --lift: 0 1px 2px rgb(0, 0, 0) }
  .dark, [data-theme=dark] { --primary: rgb(1, 1, 1); --ink: rgb(250, 250, 250) }`
const page = (css, html = "") => `<!doctype html>
  <html class="light sans"><style>${TOKENS} ${css}</style>
  <main>${html || '<button class="button">Save <i class="icon">+</i></button>'}</main></html>`
const BOUND = `.button { background: var(--primary); color: var(--ink);
  border: 0; box-shadow: var(--lift); transition: all 9s }`

const PAGES = {
  "/bound": page(`${BOUND}
    .button:hover { background: var(--ink) }
    .button:focus-visible { outline: 2px solid var(--ring) }`),
  "/fixed": page(`${BOUND}
    .button:hover { background: rgb(238, 238, 238) }
    .button:hover .icon { color: rgb(9, 8, 7) }
    .button:focus-visible { outline: 2px solid rgb(0, 0, 255) }
    .light .button { color: var(--ink) }
    .dark .button { color: rgb(255, 255, 255) }
    .dark .button:hover { background: rgb(51, 51, 51) }`),
  "/parts": page(
    `.field:hover { background: rgb(1, 2, 3) }
     .field:focus-within { background: rgb(4, 5, 6) }
     .off { pointer-events: none } .off:hover { background: rgb(7, 8, 9) }`,
    '<div class="field"><input class="input"><button class="off" disabled>x</button></div>',
  ),
  "/media": page(`${BOUND}
    @media (prefers-color-scheme: dark) { .button { background: rgb(3, 3, 3) } }`),
  "/attribute": page(`${BOUND}
    [data-theme=dark] .button { box-shadow: 0 0 4px rgb(5, 5, 5) }`),
  "/same": page(`:root { --ink-hover: rgb(200, 0, 0) }
    .button { color: var(--ink); background: rgb(10, 20, 30); border: 0 }
    .button:hover { color: var(--ink-hover); background: var(--primary) }`),
  "/cancel": page(`:root { --a: 16px; --b: 16px }
    .button { padding-left: calc(var(--a) - var(--b) + 13px) }`),
}

const served = servePages((url, response) => {
  response.setHeader("content-type", "text/html")
  response.end(PAGES[url])
})

let root
afterEach(() => {
  if (root) removeTempRoot(root)
  root = undefined
})

const token = id => ({ token: id })
const STYLES = {
  root: {
    base: {
      background: token("primary"),
      color: token("ink"),
      boxShadow: token("lift"),
    },
  },
}
const part = { type: "container", element: "div" }
const contract = (id, { styles = STYLES, parts = [] } = {}) => ({
  schemaVersion: 1,
  id,
  title: "Save",
  sources: { code: { path: "components/save.tsx" } },
  anatomy: {
    root: { ...part, ...(parts.length > 0 ? { children: parts } : {}) },
    ...Object.fromEntries(parts.map(name => [name, part])),
  },
  props: {},
  ...(styles ? { styles } : {}),
})

function project(url, elements, { dark, files, ...options } = {}) {
  const { root: _root, ...parts } = elements
  root = makeTempRoot("dd-states-", {
    "design-delta.json": {
      paths: { componentsDir: "components", contractsDir: "components" },
      rendered: {
        baseUrl: served.url,
        ...(dark ? { dark } : {}),
        components: { save: { url, elements } },
      },
    },
    "components/save.tsx":
      "export function Save() { return <button className='button' /> }\n",
    "components/save.contract.json": contract("save", {
      parts: Object.keys(parts),
      ...options,
    }),
    ...files,
  })
}

const run = runAgainst(() => root)
const audit = async () =>
  JSON.parse((await run("audit", "--styles", "--json")).stdout)
const observed = async () => {
  expect(await run("observe")).toMatchObject({ code: 0, stderr: "" })
  return lines((await audit()).findings)
}
const saved = () => JSON.parse(readFileSync(join(root, SNAPSHOT), "utf8"))
const states = () => saved().components[0].states.map(({ state }) => state)

const BUTTON = { root: ".button", icon: ".icon" }

// Every state a button is read in, in order. It cannot be checked.
const ALL = [
  "disabled",
  "hover",
  "focus",
  "pressed",
  "dark",
  "dark disabled",
  "dark hover",
  "dark focus",
  "dark pressed",
]

describe("read in a real browser", () => {
  it("says nothing when every state follows a token", async () => {
    project("/bound", BUTTON, { dark: { class: "dark" } })
    expect(await observed()).toEqual([])
    expect(states()).toEqual(ALL)
  }, 60000)

  it("reports each value typed in for one state, once", async () => {
    project("/fixed", BUTTON, { dark: { class: "dark" } })
    expect(await observed()).toEqual([
      'raw-value: "root" declares the token "ink" for "color", but the page shows a hardcoded rgb(255, 255, 255) in dark mode: no custom property moves it',
      'undeclared-value: "icon" shows a hardcoded rgb(9, 8, 7) for "color" on hover: no custom property moves it',
      'undeclared-value: "root" shows a hardcoded rgb(0, 0, 255) for "outlineColor" on keyboard focus: no custom property moves it',
      'undeclared-value: "root" shows a hardcoded rgb(238, 238, 238) for "background" on hover: no custom property moves it',
      'undeclared-value: "root" shows a hardcoded rgb(51, 51, 51) for "background" on hover in dark mode: no custom property moves it',
    ])
  }, 60000)

  it("reads no dark mode the config does not ask for", async () => {
    project("/fixed", BUTTON)
    expect((await observed()).join()).not.toContain("dark")
    expect(states()).toEqual(["disabled", "hover", "focus", "pressed"])
  }, 60000)

  it("focuses only what can take focus, and hovers what a pointer reaches", async () => {
    project(
      "/parts",
      { root: ".field", input: ".input", off: ".off" },
      { styles: null },
    )
    const found = (await observed()).filter(line => /rgb\([1-9]/.test(line))
    expect(found).toEqual([
      'undeclared-value: "root" shows a hardcoded rgb(1, 2, 3) for "background" on hover: no custom property moves it',
      'undeclared-value: "root" shows a hardcoded rgb(4, 5, 6) for "background" on keyboard focus: no custom property moves it',
    ])
  }, 60000)

  it("asks for dark the way a page can listen: a media query or an attribute", async () => {
    project("/media", BUTTON, { dark: {} })
    expect(await observed()).toEqual([
      'raw-value: "root" declares the token "primary" for "background", but the page shows a hardcoded rgb(3, 3, 3) in dark mode: no custom property moves it',
    ])
    removeTempRoot(root)
    project("/attribute", BUTTON, {
      dark: { _note: "a comment", "data-theme": "dark" },
    })
    expect(await observed()).toEqual([
      'raw-value: "root" declares the token "lift" for "boxShadow", but the page shows a hardcoded rgb(5, 5, 5) 0px 0px 4px 0px in dark mode: no custom property moves it',
    ])
    expect(saved().dark).toEqual({ "data-theme": "dark" })
  }, 60000)
})

describe("read in a real browser, the cases a quick reading gets wrong", () => {
  it("reads a hover value equal to the one at rest for the token it follows there", async () => {
    const save = contract("save", {
      styles: {
        root: {
          base: { color: token("ink") },
          variants: [
            {
              when: { state: "hover" },
              color: token("ink-hover"),
              background: token("primary"),
            },
          ],
        },
      },
    })
    save.props = {
      state: { type: "enum", values: ["resting", "hover"], code: "none" },
    }
    project("/same", BUTTON, {
      files: { "components/save.contract.json": save },
    })
    expect(await observed()).toEqual([
      'undeclared-value: "root" shows a hardcoded rgb(10, 20, 30) for "background", which the contract does not declare',
    ])
  }, 60000)

  it("finds the variables a style follows when they cancel out", async () => {
    project("/cancel", BUTTON, { styles: null })
    expect(await observed()).toEqual([])
    const { styles } = saved().components[0].elements.find(
      ({ name }) => name === "root",
    )
    expect(
      styles.find(({ property }) => property === "padding-left").follows,
    ).toEqual(["--a", "--b"])
  }, 60000)

  it("keeps what the other states showed when one cannot be entered", async () => {
    project("/fixed", BUTTON, { dark: { "data theme": "dark" } })
    const found = await observed()
    expect(found).toEqual([
      expect.stringMatching(
        /^unchecked: the rendered styles of "save" in dark mode were not checked: it could not be read: .*InvalidCharacterError/,
      ),
      'undeclared-value: "icon" shows a hardcoded rgb(9, 8, 7) for "color" on hover: no custom property moves it',
      'undeclared-value: "root" shows a hardcoded rgb(0, 0, 255) for "outlineColor" on keyboard focus: no custom property moves it',
      'undeclared-value: "root" shows a hardcoded rgb(238, 238, 238) for "background" on hover: no custom property moves it',
    ])
    expect(states()).toEqual(["disabled", "hover", "focus", "pressed", "dark"])
  }, 60000)
})

describe("a page that breaks in one state", () => {
  // A driver whose probe answers in turn, and whose developer protocol fails
  // each call `fails` names: a method, or a forced pseudo-class ("none" when
  // the element is let go).
  const answers = (list, fails = []) => `
    const answers = ${JSON.stringify(list)}
    const fails = ${JSON.stringify(fails)}
    const send = async (method, params) => {
      const call = method === "CSS.forcePseudoState"
        ? params.forcedPseudoClasses[0] ?? "none" : method
      if (fails.includes(call)) throw new Error(call + " failed")
      return method === "DOM.getDocument" ? { root: { nodeId: 1 } } : { nodeId: 2 }
    }
    module.exports = { chromium: { launch: async () => ({
      close: async () => {},
      newContext: async () => ({ newCDPSession: async () => ({ send }), newPage: async () => ({
        goto: async () => null, waitForFunction: async () => {},
        close: async () => {}, emulateMedia: async () => {},
        evaluate: async script => script.includes("function probe(") ? answers.shift() : null,
      }) }),
    }) } }`

  it("keeps the page at rest, and says which state was not read", async () => {
    const rest = {
      reach: { checked: [], disabled: [], hover: [], focus: [], within: [] },
      variables: [],
      used: [],
      elements: [{ name: "root", styles: [] }],
    }
    project("/bound", BUTTON, {
      styles: null,
      dark: { class: "dark" },
      files: {
        "node_modules/playwright/index.js": answers([
          rest,
          { error: "it went away" },
        ]),
      },
    })
    expect(await observed()).toEqual([
      'unchecked: the rendered styles of "save" in dark mode were not checked: it went away',
    ])
  })

  const reachable = {
    reach: {
      checked: [],
      disabled: [],
      hover: ["root"],
      focus: ["root"],
      within: ["root"],
    },
    variables: [],
    used: [],
    elements: [{ name: "root", styles: [] }],
  }
  const breaking = (list, fails, elements = BUTTON) =>
    project("/bound", elements, {
      styles: null,
      dark: { class: "dark" },
      files: { "node_modules/playwright/index.js": answers(list, fails) },
    })

  it("says which states could not be entered, and reads dark mode still", async () => {
    breaking([reachable, reachable], ["DOM.querySelector"])
    const unread = state =>
      `unchecked: the rendered styles of "save"${state} were not checked: it could not be read: DOM.querySelector failed`
    expect(await observed()).toEqual(
      [
        " on hover",
        " on keyboard focus",
        " while pressed",
        " on hover in dark mode",
        " on keyboard focus in dark mode",
        " while pressed in dark mode",
      ]
        .map(unread)
        .sort(),
    )
    expect(states()).toEqual(ALL.filter(state => !state.endsWith("disabled")))
  })

  it("reads no dark mode while an element may still be held on focus", async () => {
    breaking([reachable, reachable], ["hover", "none"], { root: ".button" })
    expect(await observed()).toEqual([
      'unchecked: the rendered styles of "save" in dark mode were not checked: it could not be read: none failed',
      'unchecked: the rendered styles of "save" on hover were not checked: it could not be read: hover failed',
      'unchecked: the rendered styles of "save" while pressed were not checked: it could not be read: hover failed',
    ])
    expect(states()).toEqual(["hover", "focus", "pressed", "dark"])
  })
})

describe("a snapshot that does not cover the states", () => {
  const rest = () => {
    const { dark, components, ...snapshot } = saved()
    const [{ states: _states, ...component }] = components
    return { ...snapshot, components: [component] }
  }

  it("is told to observe again, and says so when dark mode was added", async () => {
    project("/bound", BUTTON)
    await run("observe")
    writeJsonUnder(root, SNAPSHOT, rest())
    const { diagnostics, findings } = await audit()
    expect(lines(findings)).toEqual([])
    expect(diagnostics.map(({ code }) => code)).toEqual([
      "rendered-snapshot-no-states",
    ])

    const config = JSON.parse(
      readFileSync(join(root, "design-delta.json"), "utf8"),
    )
    config.rendered.dark = { class: "dark" }
    writeJsonUnder(root, "design-delta.json", config)
    expect(lines((await audit()).findings)).toEqual([
      expect.stringContaining(
        "`rendered.dark` changed since it was observed — run `design-delta observe`",
      ),
    ])
  }, 60000)
})

describe("judging a state", () => {
  const style = (property, value, follows = [], set = true) => ({
    property,
    value,
    set,
    follows,
  })
  const INK = { root: { base: { color: token("ink") } } }
  const judge = (elements, seen, styles = INK, props) => {
    const { findings, judged } = runRenderedCheck(
      [{ id: "save", contract: { ...contract("save", { styles }), props } }],
      [
        {
          id: "save",
          variables: ["--primary", "--ink", "--lift"],
          interactions: ["checked", "disabled", "hover", "focus", "pressed"],
          elements: [{ name: "root", styles: elements }],
          states: seen.map(([state, ...changed]) => ({
            state,
            elements: [{ name: "root", styles: changed }],
          })),
        },
      ],
      {
        rendered: { components: { save: { url: "/", elements: {} } } },
      },
    )
    return { lines: lines(findings), findings, judged: judged.get("save") }
  }

  // The state is one the browser puts it in, not a prop the code takes.
  const HOVER = { type: "enum", values: ["resting", "hover"], code: "none" }
  const FOCUS = { type: "enum", values: ["focused"], code: "none" }
  const judgeStyled = (variants, elements, seen) =>
    judge(
      elements,
      seen,
      { root: { base: { color: token("ink") }, variants } },
      {
        state: HOVER,
        focus: FOCUS,
        size: { type: "string" },
        note: { type: "string", code: "none" }, // names no state
      },
    )
  const ink = style("color", "red", ["--ink"])

  it("holds a hovered element to the variant declared for hover", () => {
    const variants = [
      { when: { state: "hover" }, color: token("primary") },
      { when: { focus: "focused" }, background: token("primary") },
    ]
    const onFocus = ["focus", style("background-color", "blue", ["--primary"])]
    const bound = judgeStyled(
      variants,
      [ink],
      [["hover", style("color", "blue", ["--primary"])], onFocus],
    )
    expect(bound.lines).toEqual([])
    expect(bound.judged).toBe(3)

    // Nothing changes on hover, a color is typed in, or another token is used.
    const wrong = (...styles) =>
      judgeStyled(variants, [ink], [["hover", ...styles], onFocus]).lines
    expect(wrong()).toEqual([
      'token-mismatch: "root" declares the token "primary" for "color", but on the page it follows --ink on hover',
    ])
    expect(wrong(style("color", "blue"))).toEqual([
      'raw-value: "root" declares the token "primary" for "color", but the page shows a hardcoded blue on hover: no custom property moves it',
    ])
  })

  it("holds it to the same variant in dark mode", () => {
    const variants = [{ when: { state: "hover" }, color: token("primary") }]
    const { lines: found } = judgeStyled(
      variants,
      [ink],
      [
        ["hover", style("color", "blue", ["--primary"])],
        ["dark", style("color", "white", ["--ink"])],
        ["dark hover"],
      ],
    )
    expect(found).toEqual([
      'token-mismatch: "root" declares the token "primary" for "color", but on the page it follows --ink on hover in dark mode',
    ])
  })

  it("says so when the page has nothing to hover or to focus", () => {
    const variants = [
      { when: { state: "hover" }, color: token("primary") },
      { when: { focus: "focused" }, color: token("primary") },
    ]
    expect(judgeStyled(variants, [ink], []).lines).toEqual([
      'unchecked: "root" declares styles on hover, which were not checked on the page: no pointer reaches an element the config names',
      'unchecked: "root" declares styles on keyboard focus, which were not checked on the page: no element the config names can take focus',
    ])
  })

  it("scores a declared token once in each theme, and not on hover", () => {
    const { lines: found, judged } = judge(
      [style("color", "red", ["--ink"])],
      [
        ["hover", style("color", "blue", ["--primary"])],
        ["dark", style("color", "blue", ["--primary"])],
      ],
    )
    expect(found).toEqual([
      'token-mismatch: "root" declares the token "ink" for "color", but on the page it follows --primary in dark mode',
    ])
    expect(judged).toBe(2)
  })

  it("scores a binding and a hardcoded value the same in dark mode as at rest", () => {
    const styles = {
      root: { base: { color: token("ink"), background: token("primary") } },
    }
    const atRest = [
      style("color", "red", ["--ink"]),
      style("background-color", "white"),
    ]
    const { lines: found, judged } = judge(atRest, [["dark"]], styles)
    expect(found).toEqual([
      'raw-value: "root" declares the token "primary" for "background", but the page shows a hardcoded white: no custom property moves it',
    ])
    expect(judged).toBe(2)
    expect(judge(atRest, [], styles).judged).toBe(2)
  })

  it("does not repeat in dark mode, or on hover there, what was already said", () => {
    const { lines: found, judged } = judge(
      [style("color", "red"), style("height", "37px")],
      [
        ["hover", style("height", "38px")],
        ["dark", style("color", "blue")],
        ["dark hover", style("height", "38px")],
      ],
    )
    expect(found).toEqual([
      'raw-value: "root" declares the token "ink" for "color", but the page shows a hardcoded red: no custom property moves it',
      'undeclared-value: "root" shows a hardcoded 37px for "height", which the contract does not declare',
      'undeclared-value: "root" shows a hardcoded 38px for "height" on hover: no custom property moves it',
    ])
    expect(judged).toBe(1)
  })

  it("names the state, so an exemption for one leaves the others", () => {
    const onHover = [["hover", style("width", "9px")]]
    const [{ data }] = judge([], onHover, null).findings
    expect(data.subject).toEqual({
      element: "root",
      property: "width",
      state: "hover",
    })
    const [atRest] = judge([style("width", "9px")], [], null).findings
    expect(atRest.data.subject).toEqual({ element: "root", property: "width" })
  })
})

it("counts a token used only in one state as used, unless the state was not read", () => {
  const moved = follows => [
    { name: "root", styles: [{ property: "color", value: "red", follows }] },
  ]
  expect([
    ...variablesOnPages([
      { reason: "out of date" },
      {
        used: ["--a"],
        elements: moved(["--b"]),
        states: [
          { state: "hover", elements: moved(["--c"]) },
          { state: "dark", reason: "it went away" },
        ],
      },
    ]),
  ]).toEqual(["--a", "--b", "--c"])
})
