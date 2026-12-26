/**
 * rendered-speed.test.js — what keeps `observe` quick on a heavy page (issue
 * #281): the rest of the page is hidden while the tokens change. What it finds
 * stays the same.
 */

import { probe } from "../src/sources/rendered/probe.mjs"
import { FakeElement } from "./helpers/fake-dom.mjs"
import { renderedProject, servePages } from "./helpers/rendered-pages.mjs"
import { makeTempRoot } from "./helpers/temp-dir.mjs"

describe("the probe, on a stand-in for a heavy page", () => {
  afterEach(() => {
    delete globalThis.document
  })

  // A button in a `main`, with a paragraph beside `main`, a label beside the
  // button and an icon in it. `shown` holds how many of those were on the page
  // when the button's color was read after a token had been changed.
  function heavyPage(count) {
    const variables = Object.fromEntries(
      Array.from({ length: count }, (_, i) => [`--v${i}`, `rgb(${i}, 9, 9)`]),
    )
    const html = new FakeElement(null, { variables })
    const note = new FakeElement(html, { style: "color: red" })
    const main = new FakeElement(html)
    const label = new FakeElement(main)
    const shown = new Set()
    const color = v => {
      const changed = [...html.style.held.keys()].filter(key => /^--/.test(key))
      if (changed.length > 0)
        shown.add(
          [note, label, icon].filter(
            other => other.style.getPropertyValue("display") !== "none",
          ).length,
        )
      return v("--v7")
    }
    const button = new FakeElement(main, { styles: { color } })
    const icon = new FakeElement(button)
    globalThis.document = {
      styleSheets: [],
      adoptedStyleSheets: [],
      querySelectorAll: () => [],
      querySelector: () => button,
    }
    return { all: [html, note, main, label, button, icon], shown }
  }
  const follows = seen =>
    seen.elements[0].styles.find(({ property }) => property === "color").follows

  it("hides everything else while a token changes, and puts it back", () => {
    const { all, shown } = heavyPage(8)
    const before = all.map(element => element.style.cssText)
    expect(follows(probe({ root: "button" }))).toEqual(["--v7"])
    expect([...shown]).toEqual([0])
    expect(all.map(element => element.style.cssText)).toEqual(before)
    // Not even an empty attribute stays behind.
    expect(all.filter(element => element.hasAttribute("style"))).toEqual([
      all[1],
    ])
  })

  it("leaves the page whole when hiding the rest changes the component", () => {
    const { all, shown } = heavyPage(8)
    const [, note, , , button] = all
    button.styles.width = () =>
      note.style.getPropertyValue("display") === "none" ? "900px" : "300px"
    const seen = probe({ root: "button" })
    expect(follows(seen)).toEqual(["--v7"])
    expect(seen.elements[0].styles).toContainEqual(
      expect.objectContaining({ property: "width", value: "300px" }),
    )
    expect([...shown]).toEqual([3])
    expect(all.filter(element => element.hasAttribute("style"))).toEqual([note])
  })

  // A container rule can switch to another token with the same value, which
  // no value shows: the size of the container does.
  it("leaves the page whole when a container above it resizes", () => {
    const { all, shown } = heavyPage(8)
    const [html, note, main, , button] = all
    html.variables["--v6"] = html.variables["--v7"]
    main.styles["container-type"] = "inline-size"
    const wide = () => note.style.getPropertyValue("display") === "none"
    main.getBoundingClientRect = () => ({
      width: wide() ? 900 : 300,
      height: 9,
    })
    const near = button.styles.color
    button.styles.color = v => (wide() ? v("--v6") : near(v))
    expect(follows(probe({ root: "button" }))).toEqual(["--v7"])
    expect([...shown]).toEqual([3])
  })
})

// The card asks how wide its container is, and the container is as wide as the
// menu beside it leaves: hiding the menu would make it wide.
const PAGES = {
  "/container": `<!doctype html><style>
    :root { --near: rgb(1, 2, 3); --far: rgb(4, 5, 6) }
    body { display: flex; width: 900px; margin: 0 }
    nav { flex: none; width: 600px }
    main { flex: 1; container-type: inline-size }
    .card { color: var(--near) }
    @container (min-width: 500px) { .card { color: var(--far) } }
  </style><nav>Menu</nav><main><div class="card">Card</div></main>`,
  // Both tokens hold one value, so only the container's size tells the rules
  // apart, on the card or on what it inherits from.
  "/same-value": `<!doctype html><style>
    :root { --near: rgb(1, 2, 3); --far: rgb(1, 2, 3) }
    body { display: flex; width: 900px; margin: 0 }
    nav { flex: none; width: 600px }
    main { flex: 1; container-type: inline-size }
    .card, .wrap { color: var(--near) }
    @container (min-width: 500px) { .card, .wrap { color: var(--far) } }
  </style><nav>Menu</nav><main><div class="card">Card</div>
    <div class="wrap"><span class="inner">Inner</span></div></main>`,
}

const served = servePages((url, response) => {
  response.setHeader("content-type", "text/html")
  response.end(PAGES[url])
})

let root
const { observed, saved } = renderedProject(() => root)

describe("read in a real browser", () => {
  it("reads a component as wide as its container is on the page", async () => {
    root = makeTempRoot("dd-speed-", {
      "design-delta.json": {
        paths: { componentsDir: "components", contractsDir: "components" },
        rendered: {
          baseUrl: served.url,
          components: {
            card: { url: "/container", elements: { root: ".card" } },
          },
        },
      },
      "components/card.tsx":
        "export function Card() { return <div className='card' /> }\n",
      "components/card.contract.json": {
        schemaVersion: 1,
        id: "card",
        title: "Card",
        sources: { code: { path: "components/card.tsx" } },
        anatomy: { root: { type: "container", element: "div" } },
        props: {},
        styles: { root: { base: { color: { token: "near" } } } },
      },
    })
    expect(await observed()).toEqual([])
    expect(
      saved().components[0].elements[0].styles.find(
        ({ property }) => property === "color",
      ),
    ).toMatchObject({ value: "rgb(1, 2, 3)", follows: ["--near"] })
  }, 60000)

  it.each([
    ["its own rule", ".card"],
    ["what it inherits from", ".inner"],
  ])(
    "reads a container rule's token on %s when both tokens hold one value",
    async (_, selector) => {
      root = makeTempRoot("dd-speed-", {
        "design-delta.json": {
          paths: { componentsDir: "components", contractsDir: "components" },
          rendered: {
            baseUrl: served.url,
            components: {
              card: { url: "/same-value", elements: { root: selector } },
            },
          },
        },
        "components/card.tsx":
          "export function Card() { return <div className='card' /> }\n",
        "components/card.contract.json": {
          schemaVersion: 1,
          id: "card",
          title: "Card",
          sources: { code: { path: "components/card.tsx" } },
          anatomy: { root: { type: "container", element: "div" } },
          props: {},
          styles: { root: { base: { color: { token: "near" } } } },
        },
      })
      await observed()
      expect(
        saved().components[0].elements[0].styles.find(
          ({ property }) => property === "color",
        ),
      ).toMatchObject({ value: "rgb(1, 2, 3)", follows: ["--near"] })
    },
    60000,
  )
})
