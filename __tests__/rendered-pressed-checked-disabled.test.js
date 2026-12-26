/**
 * rendered-pressed-checked-disabled.test.js — the rendered page with its
 * elements pressed, checked and disabled (ADR-007 §7). The pages are read in a
 * real headless browser; what each reading means is judged without one, and
 * the function that holds an element in a state runs against stand-ins too.
 */

import { join } from "node:path"

import { runRenderedCheck } from "../src/modules/rendered.mjs"
import { controls } from "../src/sources/rendered/controls.mjs"

import {
  renderedLines as lines,
  renderedProject,
  servePages,
} from "./helpers/rendered-pages.mjs"
import { makeTempRoot, writeJsonUnder } from "./helpers/temp-dir.mjs"

const SNAPSHOT = ".agents/design-delta/snapshots/rendered-styles.json"

const page = (css, html) => `<!doctype html><html>
  <style>:root { --primary: rgb(10, 20, 30); --ink: rgb(200, 0, 0); --off: rgb(90, 90, 90) }
    .dark { --off: rgb(60, 60, 60) }
    button, input, label { border: 0; margin: 0; padding: 0; transition: all 9s }
    .box { background: var(--primary); color: var(--ink) } ${css}</style>
  <main>${html}</main>
  <script>
    window.seen = []
    for (const type of ["click", "change", "input", "pointerdown", "mousedown"])
      document.addEventListener(type, () => fetch("/heard?" + type), true)
  </script></html>`

const heard = []
const PAGES = {
  "/button": page(
    `.box:hover { background: rgb(1, 1, 1) }
     .box:hover:active { background: rgb(2, 2, 2); color: var(--primary) }
     .box:disabled { background: var(--off); color: rgb(3, 3, 3) }
     .dark .box:disabled { color: rgb(4, 4, 4) }`,
    '<button class="box">Save</button>',
  ),
  "/checkbox": page(
    ".box:checked { background: rgb(5, 5, 5) } .label:has(:checked) { color: rgb(6, 6, 6) }",
    '<label class="label"><input class="box" type="checkbox"> On</label>',
  ),
  "/library": page(
    `.box[data-state=checked] { background: var(--off) }
     .thumb[data-state=checked] { background: rgb(7, 7, 7) }
     .box[data-disabled] { background: rgb(8, 8, 8) }`,
    `<div class="box" role="switch" aria-checked="false" data-state="unchecked">
       <span class="thumb" data-state="unchecked">x</span></div>`,
  ),
  "/scripted": page(
    ".is-off { background: var(--off) }",
    '<button class="box">Save</button>',
  ),
}

const served = servePages((url, response) => {
  if (url.startsWith("/heard")) heard.push(url)
  response.setHeader("content-type", "text/html")
  response.end(PAGES[url])
})

let root
const { run, audit, observed, saved, states } = renderedProject(() => root)

const token = id => ({ token: id })
const part = { type: "container", element: "div" }
const STATE = {
  type: "enum",
  values: ["resting", "hover", "pressed", "checked", "disabled"],
  code: "none",
}
const when = (state, styles) => ({ when: { state }, ...styles })
const contract = styles => ({
  schemaVersion: 1,
  id: "save",
  title: "Save",
  sources: { code: { path: "components/save.tsx" } },
  anatomy: {
    root: { ...part, children: ["thumb"] },
    thumb: part,
  },
  props: { state: STATE },
  styles,
})
const BASE = { background: token("primary"), color: token("ink") }

const project = (url, elements, variants, rendered = {}) => {
  root = makeTempRoot("dd-controls-", {
    "design-delta.json": {
      paths: { componentsDir: "components", contractsDir: "components" },
      rendered: {
        baseUrl: served.url,
        components: { save: { url, elements } },
        ...rendered,
      },
    },
    "components/save.tsx": "export function Save() { return <button /> }\n",
    "components/save.contract.json": contract({
      root: { base: BASE, variants },
    }),
  })
}

const raw = (value, property, ending) =>
  `undeclared-value: "root" shows a hardcoded ${value} for "${property}"${ending}: no custom property moves it`

describe("read in a real browser", () => {
  it("reads a button pressed and disabled, in both themes", async () => {
    project(
      "/button",
      { root: ".box" },
      [when("pressed", { color: token("primary") }), when("disabled", BASE)],
      { dark: { class: "dark" } },
    )
    const declared = (token, property, rest) =>
      `"root" declares the token "${token}" for "${property}", but ${rest}`
    expect(await observed()).toEqual([
      `raw-value: ${declared("ink", "color", "the page shows a hardcoded rgb(3, 3, 3) while disabled: no custom property moves it")}`,
      `token-mismatch: ${declared("primary", "background", "on the page it follows --off while disabled")}`,
      raw("rgb(1, 1, 1)", "background", " on hover"),
      raw("rgb(2, 2, 2)", "background", " while pressed"),
    ])
    expect(states()).toEqual([
      "disabled",
      "hover",
      "focus",
      "pressed",
      "dark",
      "dark disabled",
      "dark hover",
      "dark focus",
      "dark pressed",
    ])
  }, 60000)

  it("checks a native control, seen by whatever is styled around it", async () => {
    project("/checkbox", { root: ".box", thumb: ".label" }, [])
    expect((await observed()).filter(line => line.includes("checked"))).toEqual(
      [
        raw("rgb(5, 5, 5)", "background", " while checked"),
        'undeclared-value: "thumb" shows a hardcoded rgb(6, 6, 6) for "color" while checked: no custom property moves it',
      ],
    )
  }, 60000)

  it("marks a control a library draws the way the library does", async () => {
    project("/library", { root: ".box", thumb: ".thumb" }, [
      when("checked", { background: token("off") }),
    ])
    expect(await observed()).toEqual([
      'undeclared-value: "root" shows a hardcoded rgb(8, 8, 8) for "background" while disabled: no custom property moves it',
      'undeclared-value: "thumb" shows a hardcoded rgb(7, 7, 7) for "background" while checked: no custom property moves it',
    ])
  }, 60000)

  it("does not call a state the page draws by script a fault", async () => {
    // Said once, though dark mode answers the same.
    project(
      "/scripted",
      { root: ".box" },
      [
        when("disabled", { background: token("off") }),
        when("checked", { background: token("off") }),
      ],
      { dark: { class: "dark" } },
    )
    expect(await observed()).toEqual([
      'unchecked: "root" declares styles while checked, which were not checked on the page: no element the config names can be checked',
      'unchecked: "root" declares styles while disabled, which were not checked on the page: nothing on it changes in that state',
    ])
  }, 60000)

  it("clicks nothing", () => {
    expect(heard).toEqual([])
  })

  it("says what a snapshot from before these states does not tell", async () => {
    project("/button", { root: ".box" }, [when("disabled", BASE)])
    await run("observe")
    const { interactions, components, ...older } = saved()
    expect(interactions).toEqual([
      "checked",
      "disabled",
      "hover",
      "focus",
      "pressed",
    ])
    const [{ states: all, ...component }] = components
    writeJsonUnder(root, SNAPSHOT, {
      ...older,
      components: [
        {
          ...component,
          states: all.filter(({ state }) => ["hover", "focus"].includes(state)),
        },
      ],
    })
    const { diagnostics, findings } = await audit()
    expect(diagnostics).toEqual([
      expect.objectContaining({
        code: "rendered-snapshot-fewer-states",
        message:
          "an earlier version saved it before it read pages pressed, checked and disabled, so those are not checked — run `design-delta observe`",
      }),
    ])
    expect(lines(findings)).toEqual([
      'unchecked: "root" declares styles while disabled, which were not checked on the page: an earlier version read the page — run `design-delta observe`',
      raw("rgb(1, 1, 1)", "background", " on hover"),
    ])
  }, 60000)
})

describe("a state that breaks", () => {
  it("is named, and the others stand", async () => {
    project("/button", { root: ".box" }, [])
    const reach = {
      checked: ["root"],
      disabled: ["root"],
      hover: [],
      focus: [],
      within: [],
    }
    const seen = { reach, variables: [], used: [], elements: [] }
    writeJsonUnder(root, "node_modules/playwright/package.json", {
      main: "index.cjs",
    })
    const { writeFileSync } = await import("node:fs")
    writeFileSync(
      join(root, "node_modules/playwright/index.cjs"),
      `const answers = ${JSON.stringify([seen, seen, null, { error: "it went away" }])}
      module.exports = { chromium: { launch: async () => ({ close: async () => {},
        newContext: async () => ({ newPage: async () => ({
          on() {}, setViewportSize: async () => {}, goto: async () => null, waitForFunction: async () => {}, close: async () => {},
          evaluate: async script => {
            if (!script.includes("function probe(")) return null
            const answer = answers.shift()
            if (!answer) throw new Error("the page crashed")
            return answer
          },
        }) }) }) } }`,
    )
    expect(
      (await observed()).filter(line => line.includes("rendered styles")),
    ).toEqual([
      'unchecked: the rendered styles of "save" while checked were not checked: it could not be read: the page crashed',
      'unchecked: the rendered styles of "save" while disabled were not checked: it went away',
    ])
  })
})

describe("judging a pressed element", () => {
  const style = (property, value, follows = []) => ({
    property,
    value,
    set: true,
    follows,
  })
  const judge = (variants, seen) =>
    lines(
      runRenderedCheck(
        [{ id: "save", contract: contract({ root: { base: {}, variants } }) }],
        [
          {
            id: "save",
            variables: ["--primary"],
            elements: [{ name: "root", styles: [] }],
            states: Object.entries(seen).map(([state, styles]) => ({
              state,
              elements: [{ name: "root", styles }],
            })),
            interactions: ["checked", "disabled", "hover", "focus", "pressed"],
          },
        ],
        { rendered: { components: { save: { url: "/", elements: {} } } } },
      ).findings,
    )

  it("leaves to hover what hover already shows, or declares", () => {
    const grey = style("background-color", "grey")
    expect(judge([], { hover: [grey], pressed: [grey] })).toEqual([
      raw("grey", "background", " on hover"),
    ])
    expect(
      judge([when("hover", { background: "raw(grey)" })], {
        hover: [grey],
        pressed: [grey, style("color", "red")],
      }),
    ).toEqual([raw("red", "color", " while pressed")])
  })

  it("reports what pressed changes from what hover showed for a style hover declares", () => {
    const hover = style("background-color", "rgb(10, 20, 30)", ["--primary"])
    const variants = [when("hover", { background: token("primary") })]
    expect(judge(variants, { hover: [hover], pressed: [hover] })).toEqual([])
    expect(
      judge(variants, {
        hover: [hover],
        pressed: [style("background-color", "rgb(51, 51, 51)")],
      }),
    ).toEqual([raw("rgb(51, 51, 51)", "background", " while pressed")])
    // A dark pressed answers to the dark hover.
    expect(
      judge(variants, {
        hover: [hover],
        "dark hover": [hover],
        "dark pressed": [style("background-color", "rgb(51, 51, 51)")],
      }),
    ).toEqual([
      raw("rgb(51, 51, 51)", "background", " while pressed in dark mode"),
    ])
  })

  it("reads an observation saved before pressed, checked and disabled", () => {
    const findings = runRenderedCheck(
      [
        {
          id: "save",
          contract: contract({
            root: {
              base: {},
              variants: [when("pressed", { color: "raw(red)" })],
            },
          }),
        },
      ],
      [
        {
          id: "save",
          variables: [],
          elements: [{ name: "root", styles: [] }],
          states: [],
        },
      ],
      { rendered: { components: { save: { url: "/", elements: {} } } } },
    ).findings
    expect(lines(findings)).toEqual([
      'unchecked: "root" declares styles while pressed, which were not checked on the page: an earlier version read the page — run `design-delta observe`',
    ])
  })
})

describe("holding an element in a state", () => {
  // Enough of an element for the function, which asks for nothing else.
  class Fake {
    constructor(tagName, attributes = {}, properties = {}) {
      this.tagName = tagName
      this.held = { ...attributes }
      Object.assign(this, properties)
    }
    getAttribute(name) {
      return this.held[name] ?? null
    }
    hasAttribute(name) {
      return name in this.held
    }
    setAttribute(name, value) {
      this.held[name] = value
    }
    removeAttribute(name) {
      delete this.held[name]
    }
  }
  const on = (page, state, read) => {
    global.document = {
      querySelector: name => page[name],
      querySelectorAll: () =>
        Object.values(page).filter(({ tagName }) => tagName === "INPUT"),
    }
    try {
      const selectors = Object.fromEntries(
        Object.keys(page).map(name => [name, name]),
      )
      return controls(selectors, state, read)
    } finally {
      delete global.document
    }
  }
  const radio = checked =>
    new Fake("INPUT", {}, { type: "radio", checked, disabled: false })

  it("names what can be checked and what can be disabled", () => {
    const box = new Fake("INPUT", {}, { type: "checkbox", disabled: false })
    expect(
      on({
        box,
        label: new Fake("LABEL", {}, { control: box }),
        text: new Fake("INPUT", {}, { type: "text", disabled: false }),
        item: new Fake("DIV", { role: "menuitem" }),
        toggle: new Fake("DIV", { role: "switch" }),
        thumb: new Fake("SPAN", { "data-state": "unchecked" }),
        open: new Fake("DIV", { "data-state": "open" }),
        other: new Fake("DIV", { "data-unchecked": "" }),
        off: new Fake("A", { "aria-disabled": "false" }),
        plain: new Fake("DIV"),
      }),
    ).toEqual({
      checked: ["box", "label", "toggle", "thumb", "other"],
      disabled: [
        "box",
        "label",
        "text",
        "item",
        "toggle",
        "thumb",
        "other",
        "off",
      ],
    })
  })

  it("holds it only while it is read, and puts everything back", () => {
    const first = radio(true)
    const second = radio(false)
    // One of a group, as a browser keeps them.
    let chosen = first
    for (const one of [first, second])
      Object.defineProperty(one, "checked", {
        get: () => chosen === one,
        set: value => {
          if (value) chosen = one
          else if (chosen === one) chosen = null
        },
      })
    const label = new Fake("LABEL", {}, { control: second })
    const thumb = new Fake("SPAN", {
      "data-state": "unchecked",
      "data-unchecked": "",
      "aria-checked": "false",
    })
    const seen = on(
      { label, thumb, plain: new Fake("DIV") },
      "checked",
      () => ({
        second: second.checked,
        label: { ...label.held },
        thumb: { ...thumb.held },
      }),
    )
    const marks = {
      "aria-checked": "true",
      "data-checked": "true",
      "data-selected": "true",
    }
    expect(seen).toEqual({
      second: true,
      label: marks,
      thumb: { ...marks, "data-state": "checked" },
    })
    expect(second.held).toEqual({})
    expect(label.held).toEqual({})
    expect(thumb.held).toEqual({
      "data-state": "unchecked",
      "data-unchecked": "",
      "aria-checked": "false",
    })

    chosen = first
    on({ first, second }, "checked", () => null)
    expect(chosen).toBe(first)
  })

  it("reads each radio button of one group in a pass of its own", () => {
    const sizes = ["small", "large"].map(() => radio(false))
    // One of a group, as a browser keeps them.
    let chosen = null
    for (const one of sizes) {
      one.name = "size"
      Object.defineProperty(one, "checked", {
        get: () => chosen === one,
        set: value => {
          if (value) chosen = one
          else if (chosen === one) chosen = null
        },
      })
    }
    const [small, large] = sizes
    const box = new Fake("INPUT", {}, { type: "checkbox", checked: false })
    const passes = []
    const seen = on(
      { small, label: new Fake("LABEL", {}, { control: small }), large, box },
      "checked",
      () => {
        passes.push(sizes.map(one => one.checked))
        return {
          variables: [],
          elements: [small, small, large, box].map(one => ({
            checked: one.checked,
          })),
        }
      },
    )
    // The label stands for the radio it names, so they share a pass.
    expect(passes).toEqual([
      [true, false],
      [false, true],
    ])
    expect(seen.elements).toEqual([
      { checked: true },
      { checked: true },
      { checked: true },
      { checked: true },
    ])
    expect(chosen).toBe(null)
    expect(box.checked).toBe(false)

    // A pass the page could not read is the answer.
    const lost = { error: "gone" }
    expect(on({ small, large }, "checked", () => lost)).toBe(lost)
    expect(on({ plain: new Fake("DIV") }, "checked", () => lost)).toBe(lost)
  })

  it("puts it back when reading fails", () => {
    const button = new Fake("BUTTON", {}, { disabled: false })
    const item = new Fake("DIV", { role: "option" })
    expect(() =>
      on({ button, item }, "disabled", () => {
        expect(button.disabled).toBe(true)
        expect(item).not.toHaveProperty("disabled")
        expect(item.held).toMatchObject({ "aria-disabled": "true" })
        throw new Error("no")
      }),
    ).toThrow("no")
    expect(button.disabled).toBe(false)
    expect(button.held).toEqual({})
    expect(item.held).toEqual({ role: "option" })
  })
})
