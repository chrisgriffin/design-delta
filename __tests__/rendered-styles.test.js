/**
 * rendered-styles.test.js — styles checked in the rendered page (ADR-007,
 * issue #221): `observe` reads real pages in a real headless browser, and
 * `audit` and `verify` judge what it saved.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { runObserve } from "../src/cli/commands/observe.mjs"
import { runRenderedCheck } from "../src/modules/rendered.mjs"
import { loadFirstPeer, loadPeer } from "../src/sources/peer.mjs"
import { observePages } from "../src/sources/rendered/browser.mjs"
import { probe } from "../src/sources/rendered/probe.mjs"
import { runCommand } from "./helpers/cli-capture.mjs"
import { FakeElement } from "./helpers/fake-dom.mjs"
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
  :root {
    --primary: rgb(10 20 30); --on-primary: white; --spacing: 0.25rem;
    --weight: 400; --channels: 222 47% 11%; --radius: 8px;
  }
  body { color: #222 }
  main { --radius: 6px }
  button { all: unset; box-sizing: border-box; transition: all 1s }`

// The same button three times: `/bound` follows every token, `/fixed` types
// most of them in, `/late` is drawn by script, its icon after the button, and
// styles only its background. `/borders` has the reset most sites start from.
const PAGES = {
  "/bound": `<style>${TOKENS}
    .button { background-color: var(--primary); color: hsl(var(--channels));
      padding: var(--spacing) calc(var(--spacing) * 3); font-weight: var(--weight);
      border-radius: calc(var(--radius) - 2px); height: calc(var(--spacing) * 9);
      width: 100%; margin: 0 auto; max-width: none }
    .icon { border: 1px solid var(--primary) }
  </style><main><button class="button">Save <i class="icon">+</i></button></main>`,
  "/fixed": `<style>${TOKENS}
    .button { background-color: rgb(10, 20, 30); color: var(--on-primary);
      padding: 4px var(--spacing); --radius: 3px; border-radius: var(--radius) }
  </style><main><button class="button" style="height: 37px">Save</button></main>`,
  "/late": `<style>${TOKENS} .button { background-color: var(--primary) }</style><main></main>
    <script>setTimeout(() => { document.querySelector("main").innerHTML =
      '<button class="button">Save</button>' }, 100)
      setTimeout(() => { document.querySelector("button").innerHTML =
      '<i class="icon">+</i>' }, 300)</script>`,
  "/borders": `<style>
    :root { --line: rgb(10 20 30); --thin: 2px; --type: 500 14px/20px Inter }
    * { border: 0 solid #e5e7eb }
    .card { font: var(--type) }
    .top { border: 5px solid red; border-top: var(--thin) solid var(--line) }
    .typed { border: 2px solid var(--line) }
    .bound { border: var(--thin) solid var(--line) }
  </style><main><div class="card"><button class="top">A</button>
    <button class="typed">B</button><button class="bound">C</button></div></main>`,
}

const token = id => ({ token: id })
const STYLES = {
  root: {
    base: {
      background: token("primary"),
      color: token("channels"),
      padding: { all: token("spacing") },
      fontWeight: token("weight"),
      borderRadius: token("radius"),
    },
  },
}

const served = servePages((url, response) => {
  response.statusCode = PAGES[url] ? 200 : 500
  response.setHeader("content-type", "text/html")
  response.end(PAGES[url] ?? "broken")
})

let root
afterEach(() => {
  if (root) removeTempRoot(root)
  root = undefined
})

const titled = id => id[0].toUpperCase() + id.slice(1)

const anatomyOf = parts =>
  Object.fromEntries(
    ["root", ...parts].map(name => [
      name,
      {
        type: "container",
        element: "button",
        ...(name === "root" ? { children: parts } : {}),
      },
    ]),
  )

const contract = (id, styles) => ({
  schemaVersion: 1,
  id,
  title: titled(id),
  sources: { code: { path: `components/${id}.tsx` } },
  anatomy: anatomyOf(Object.keys(styles ?? {}).filter(name => name !== "root")),
  props: {},
  ...(styles ? { styles } : {}),
})

const code = id =>
  `export function ${titled(id)}() { return <button className="button" /> }\n`

// A project with one component per page named, and a contract for each but
// `nobody`.
const project = (components, { styles = STYLES, config, files } = {}) => {
  root = makeTempRoot("dd-rendered-", {
    "design-delta.json": {
      paths: { componentsDir: "components", contractsDir: "components" },
      rendered: { baseUrl: served.url, components },
      ...config,
    },
    ...Object.fromEntries(
      Object.keys(components)
        .filter(id => id !== "nobody" && !id.startsWith("_"))
        .flatMap(id => [
          [`components/${id}.tsx`, code(id)],
          [`components/${id}.contract.json`, contract(id, styles)],
        ]),
    ),
    ...files,
  })
}

const page = (url, elements = { root: ".button" }, rest = {}) => ({
  url,
  elements,
  ...rest,
})

const run = runAgainst(() => root)
const json = async (command, ...flags) =>
  JSON.parse((await run(command, "--json", ...flags)).stdout)

// A saved page, without opening one.
const save = snapshot => writeJsonUnder(root, SNAPSHOT, snapshot)
const saved = () => JSON.parse(readFileSync(join(root, SNAPSHOT), "utf8"))

// A browser driver the project "installs", so no real one is opened.
const driver = (chromium, name = "playwright") => ({
  [`node_modules/${name}/index.js`]: `module.exports = { chromium: { launch: ${chromium} } }`,
})
const NO_BROWSER = driver(
  `async options => { throw new Error((options ? "no chrome" : "no chromium") + "\\nmore") }`,
)

// One that opens `/up` and finds nothing there, and refuses the rest.
const OPENS = `async options => {
      if (!options) throw new Error("no chromium")
      return {
        close: async () => {},
        newContext: async () => ({ newPage: async () => ({
          on() {}, setViewportSize: async () => {}, goto: async url => { if (!url.endsWith("/up")) throw new Error("refused " + url); return null },
          waitForFunction: async () => {}, close: async () => {},
          evaluate: async () => ({ reach: { checked: [], disabled: [], hover: [], focus: [], within: [] }, variables: [], elements: [] }),
        }) }),
      }
    }`

describe("read in a real browser", () => {
  it("reports each hardcoded style, and none that follows its token", async () => {
    project({
      bound: page("/bound", { root: ".button", icon: ".icon" }),
      fixed: page("/fixed"),
      late: page(`${served.url}/late`, { root: ".button", icon: ".icon" }),
    })
    expect(await run("observe")).toEqual({
      code: 0,
      stdout: `design-delta observe: wrote ${SNAPSHOT} (3 of 3 component(s) read)\n`,
      stderr: "",
    })

    const audit = await json("audit", "--styles")
    expect(lines(audit.findings)).toEqual([
      'raw-value: "root" declares the token "channels" for "color", but the page shows a hardcoded rgb(34, 34, 34): no custom property moves it',
      // The same value as the token's, typed in, is still typed in.
      'raw-value: "root" declares the token "primary" for "background", but the page shows a hardcoded rgb(10, 20, 30): no custom property moves it',
      'raw-value: "root" declares the token "radius" for "borderRadius" [startStart, startEnd, endStart, endEnd], but the page shows a hardcoded 0px: no custom property moves it',
      // The component gives the token's custom property a value of its own.
      'raw-value: "root" declares the token "radius" for "borderRadius" [startStart, startEnd, endStart, endEnd], but the page shows a hardcoded 3px: no custom property moves it',
      'raw-value: "root" declares the token "spacing" for "padding" [blockStart, blockEnd, inlineStart, inlineEnd], but the page shows a hardcoded 0px: no custom property moves it',
      'raw-value: "root" declares the token "spacing" for "padding" [blockStart, blockEnd], but the page shows a hardcoded 4px: no custom property moves it',
      'raw-value: "root" declares the token "weight" for "fontWeight", but the page shows a hardcoded 400: no custom property moves it',
      'raw-value: "root" declares the token "weight" for "fontWeight", but the page shows a hardcoded 400: no custom property moves it',
      'token-mismatch: "root" declares the token "channels" for "color", but on the page it follows --on-primary',
      'undeclared-value: "icon" shows a hardcoded 1px for "borderWidth", which the contract does not declare',
      'undeclared-value: "root" shows a hardcoded 37px for "height", which the contract does not declare',
    ])
    expect(
      audit.findings.filter(
        ({ entity, severity }) => entity === "bound.root" && severity,
      ),
    ).toEqual([])
    expect(audit.counts.renderedComponents).toBe(3)
    expect(audit.skipped).toBeUndefined()
    // They were read on their page, so nothing says their styling was not.
    expect(
      audit.findings.filter(f => f.ruleId === "styles/styling-unread"),
    ).toEqual([])
    expect((await json("verify")).unchecked).toEqual([])
  }, 60000)

  it("judges a border side by side, and only where one is drawn", async () => {
    const border = { width: token("thin"), color: token("line") }
    project(
      {
        card: page("/borders", {
          root: ".card",
          top: ".top",
          typed: ".typed",
          bound: ".bound",
        }),
      },
      {
        styles: {
          top: { base: { border } },
          typed: { base: { borderWidth: { all: token("thin") } } },
          bound: { base: { border } },
        },
      },
    )
    await run("observe")
    expect(lines((await json("audit", "--styles")).findings)).toEqual([
      'raw-value: "top" declares the token "line" for "border.color", but the page shows a hardcoded rgb(255, 0, 0): no custom property moves it',
      'raw-value: "top" declares the token "thin" for "border.width", but the page shows a hardcoded 5px: no custom property moves it',
      // The width a browser gives every button, typed in all the same.
      'raw-value: "typed" declares the token "thin" for "borderWidth" [blockStart, blockEnd, inlineStart, inlineEnd], but the page shows a hardcoded 2px: no custom property moves it',
    ])
  }, 60000)

  it("says why each page it could not read was not", async () => {
    root = makeTempRoot("dd-rendered-")
    const target = (id, url, elements = { root: ".button" }) => ({
      id,
      url,
      elements,
    })
    const { skipped, results } = await observePages(
      [
        target("status", `${served.url}/missing`),
        target("absent", `${served.url}/bound`, { root: ".nope" }),
        target("part", `${served.url}/bound`, { root: ".button", x: ".nope" }),
        target("selector", `${served.url}/bound`, { root: ".button", x: "[[" }),
        target("page", `${served.url}/bound`, { root: "html" }),
        target("refused", "http://127.0.0.1:1/"),
      ],
      { root, timeout: 1000 },
    )
    expect(skipped).toBeNull()
    expect(results.map(({ id, reason }) => [id, reason])).toEqual([
      ["status", `${served.url}/missing answered 500`],
      [
        "absent",
        `${served.url}/bound: no element matches ".nope" (root) on the page`,
      ],
      [
        "part",
        `${served.url}/bound: no element matches ".nope" (x) on the page`,
      ],
      ["selector", `${served.url}/bound: "[[" (x) is not a valid CSS selector`],
      ["page", `${served.url}/bound: "html" (root) is the whole page`],
      ["refused", expect.stringMatching(/could not be read: .*net::ERR_/)],
    ])
  }, 60000)
})

describe("observe, without a page to read", () => {
  it("needs a config with a `rendered` block", async () => {
    root = makeTempRoot("dd-rendered-", { "design-delta.json": {} })
    expect(await run("observe")).toMatchObject({
      code: 1,
      stderr:
        "design-delta observe: the config names no pages — add a `rendered` block\n",
    })
    expect((await run("observe", "--nope")).code).toBe(1)
    writeFileSync(join(root, "design-delta.json"), "{")
    expect((await run("observe")).code).toBe(1)
  })

  it("leaves the last snapshot alone when no browser opens", async () => {
    project({ save: page("/bound") }, { files: NO_BROWSER })
    save({ kept: true })
    const config = join(root, "design-delta.json")
    const { code: exit, stderr } = await runCommand(runObserve, [], { config })
    expect(exit).toBe(1)
    expect(stderr).toBe(
      'design-delta observe: no browser to open pages with: no chromium. Install one with "npx playwright install chromium"\n',
    )
    expect(await run("observe")).toMatchObject({ code: 1, stderr })
    expect(saved()).toEqual({ kept: true })
  })

  it("writes the reason in place of what the page showed", async () => {
    project(
      {
        _comment: "a note",
        nobody: page("/up"),
        down: page("/down"),
        up: page("/up"),
        bad: page("http://"),
      },
      { files: driver(OPENS, "playwright-core") },
    )
    const flags = ["--base-url", "http://other.test"]
    expect(await json("observe", ...flags)).toEqual({
      command: "observe",
      snapshotPath: SNAPSHOT,
      counts: { components: 4, read: 1 },
      failures: [
        {
          id: "bad",
          reason: '"http://" is not a URL under "http://other.test"',
        },
        {
          id: "down",
          reason:
            "http://other.test/down could not be read: refused http://other.test/down",
        },
        { id: "nobody", reason: 'no valid contract has the id "nobody"' },
      ],
    })
    const { code: exit, stdout } = await run("observe", ...flags)
    expect(exit).toBe(1)
    expect(stdout).toContain(
      '(1 of 4 component(s) read)\n  not read  bad: "http://" is not',
    )
    expect(saved().components.map(({ id }) => id)).toEqual([
      "bad",
      "down",
      "nobody",
      "up",
    ])

    // `verify` does not pass over them, and `audit` names each one.
    const { unchecked } = await json("verify")
    expect(unchecked).toEqual([
      {
        surface: "rendered pages",
        reason: expect.stringMatching(/^bad: .*; down: .*; nobody: no valid/),
      },
    ])
    expect((await run("verify")).code).toBe(1)
    expect(lines((await json("audit", "--styles")).findings)).toEqual([
      expect.stringContaining('"root" declares styles, which were not checked'),
      expect.stringContaining('the rendered styles of "bad" were not checked'),
      expect.stringContaining('the rendered styles of "down" were not checked'),
      expect.stringContaining('styles of "nobody" were not checked: no valid'),
    ])
  })

  it("says a relative page needs a base URL", async () => {
    project(
      { save: page("/bound") },
      {
        config: { rendered: { components: { save: page("/bound") } } },
        files: driver("async () => ({ newContext() {}, close() {} })"),
      },
    )
    expect((await json("observe")).failures).toEqual([
      {
        id: "save",
        reason:
          '"/bound" is not a full URL, and neither `rendered.baseUrl` nor --base-url is set',
      },
    ])
  })

  it("asks for the driver when the project has none", async () => {
    root = makeTempRoot("dd-rendered-", {
      "node_modules/playwright/index.js": "throw new Error('broken')",
    })
    const none = await observePages([], { root, drivers: ["not-a-driver"] })
    expect(none.results).toEqual([])
    expect(none.skipped).toMatch(/^install playwright-core to observe pages/)
    expect(loadPeer("not-a-driver")).toBeNull()
  })

  // The engine resolves `ajv` itself; the project has only the second name.
  it("takes any driver the project has before one only the engine has", () => {
    root = makeTempRoot("dd-rendered-", {
      "node_modules/own-driver/index.js": "module.exports = { own: true }",
    })
    expect(loadFirstPeer(["ajv", "own-driver"], { root })).toEqual({
      own: true,
    })
    expect(loadFirstPeer(["ajv", "not-a-driver"], { root })).toBeTruthy()
  })
})

describe("a snapshot that does not answer for the code", () => {
  const entry = (id, rest) => ({
    id,
    url: "/bound",
    selectors: { root: ".button" },
    ...rest,
  })
  const snapshot = components => ({
    schemaVersion: 1,
    engineVersion: "0.0.0",
    components,
  })
  const AGAIN = "run `design-delta observe`"

  it("is a skip when there is none, or it cannot be read", async () => {
    project({ save: page("/bound") })
    const none = `no ${SNAPSHOT} — ${AGAIN}`
    const audit = await json("audit", "--styles")
    expect(audit.skipped.rendered).toBe(none)
    expect(lines(audit.findings)).toEqual([
      `unchecked: the rendered styles of "save" were not checked: ${none}`,
    ])
    expect((await run("verify")).code).toBe(1)

    save({ schemaVersion: 1 })
    expect((await json("audit", "--styles")).skipped.rendered).toMatch(
      /failed schema validation: \(root\) must have .* — run `design-delta observe`$/,
    )
    save(snapshot([{ id: 1 }]))
    expect((await json("audit", "--styles")).skipped.rendered).toMatch(
      /\/components\/0/,
    )
  })

  it("says so for a component edited, moved or added since", async () => {
    project({
      edited: page("/bound"),
      moved: page("/fixed"),
      added: page("/bound"),
    })
    const read = { variables: [], elements: [], sourceHash: "0".repeat(64) }
    save(snapshot([entry("edited", read), entry("moved", read)]))
    const audit = await json("audit", "--styles")
    expect(audit.skipped.rendered).toBe(
      `added: it was never observed — ${AGAIN}`,
    )
    expect(lines(audit.findings)).toEqual([
      `unchecked: the rendered styles of "added" were not checked: it was never observed — ${AGAIN}`,
      `unchecked: the rendered styles of "edited" were not checked: its code changed since it was observed — ${AGAIN}`,
      `unchecked: the rendered styles of "moved" were not checked: its page or selectors changed since it was observed — ${AGAIN}`,
    ])
  })

  it("reads a page for a contract that names no code", async () => {
    project(
      { save: page("/bound") },
      {
        files: {
          "components/save.contract.json": {
            ...contract("save"),
            sources: undefined,
          },
        },
      },
    )
    save(
      snapshot([
        entry("save", {
          variables: [],
          elements: [],
          sourceHash: "0".repeat(64),
        }),
      ]),
    )
    expect(lines((await json("audit", "--styles")).findings)).toEqual([
      expect.stringContaining("its code changed since"),
    ])
  })

  it("leaves an exemption alone while a page is unread", async () => {
    const exempt = {
      exemptions: {
        "styles/rendered-raw-value": [{ entity: "save.root", reason: "r" }],
      },
    }
    const stale = async () => {
      const { findings, evaluatedRules } = await json("audit", "--styles")
      return [
        findings.some(f => f.ruleId === "coverage/stale-exemption"),
        evaluatedRules.filter(id => id.startsWith("styles/rendered")),
      ]
    }
    project(
      { save: page("/up") },
      {
        config: {
          rendered: { baseUrl: served.url, components: { save: page("/up") } },
          ...exempt,
        },
        files: driver(OPENS),
      },
    )
    expect(await stale()).toEqual([false, ["styles/rendered-unchecked"]])
    await run("observe")
    // Read, but with no element for "root": still no evidence either way.
    const [isStale, rules] = await stale()
    expect(isStale).toBe(false)
    expect(rules).toHaveLength(4)
  })

  // A page read in full can still leave one binding unchecked.
  it("leaves an exemption alone on a binding the page could not answer", async () => {
    const SHOWS = `async options => {
      if (!options) throw new Error("no chromium")
      const follows = JSON.parse(require("node:fs").readFileSync(
        require("node:path").join(__dirname, "../../follows.json"), "utf8"))
      return {
        close: async () => {},
        newContext: async () => ({ newPage: async () => ({
          on() {}, setViewportSize: async () => {}, goto: async () => null, waitForFunction: async () => {}, close: async () => {},
          evaluate: async () => ({ reach: { checked: [], disabled: [], hover: [], focus: [], within: [] }, variables: [], elements: [{ name: "root", styles: [
            { property: "background-color", value: "red", set: true, follows },
          ] }] }),
        }) }),
      }
    }`
    const subject = { element: "root", property: "background" }
    project(
      { save: page("/up") },
      {
        config: {
          exemptions: {
            "styles/rendered-raw-value": [
              { entity: "save.root", subject, reason: "r" },
            ],
          },
        },
        files: { ...driver(SHOWS), "follows.json": "[]" },
      },
    )
    const stale = async () => {
      await run("observe")
      const { findings } = await json("audit", "--styles")
      return findings.some(f => f.ruleId === "coverage/stale-exemption")
    }
    // A typed colour, and the page has no "--primary" to try it with.
    expect(await stale()).toBe(false)
    writeFileSync(join(root, "follows.json"), '["--primary"]')
    expect(await stale()).toBe(true)
  })

  it("is not read under --staged, which does not fail for it", async () => {
    project({ save: page("/bound") })
    const { execFileSync } = await import("node:child_process")
    execFileSync("git", ["init", "-q"], { cwd: root })
    execFileSync("git", ["add", "."], { cwd: root })
    const audit = await json("audit", "--styles", "--staged")
    expect(audit.skipped.rendered).toMatch(/^not compared under --staged/)
    expect(lines(audit.findings)).toEqual([])
    // `skipped.rendered` says it; "styling not read" would repeat it wrongly.
    expect(audit.findings.map(f => f.ruleId)).not.toContain(
      "styles/styling-unread",
    )
    expect(
      (await json("verify", "--staged")).unchecked.map(u => u.surface),
    ).not.toContain("rendered pages")
  })

  it("is not looked for when the config names no page, or styles are off", async () => {
    project({ save: page("/bound") }, { config: { rendered: undefined } })
    expect((await json("audit")).skipped.rendered).toBeUndefined()
    removeTempRoot(root)
    project({ save: page("/bound") })
    expect((await json("audit", "--tokens")).skipped.rendered).toBeUndefined()
    expect(existsSync(join(root, SNAPSHOT))).toBe(false)
  })
})

describe("judging what a page showed", () => {
  const style = (property, value, follows = [], set = true) => ({
    property,
    value,
    set,
    follows,
  })
  const ALL = [
    "background-color color font-family font-size font-weight line-height",
    "row-gap column-gap width min-width max-width height min-height max-height",
    ...["top", "right", "bottom", "left"].map(
      side =>
        `${side} padding-${side} margin-${side} border-${side}-width border-${side}-color`,
    ),
    "border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius",
  ].flatMap(names => names.split(" "))

  // `shown` replaces the unset styles of an element that sets nothing.
  const judge = (styles, shown, { props, page: rendered = {} } = {}) => {
    const { findings, judged } = runRenderedCheck(
      [{ id: "save", contract: { ...contract("save", styles), props } }],
      [
        {
          id: "save",
          variables: ["--gap", "--ink", "--line", "--other"],
          elements: Object.entries(shown).map(([name, given]) => ({
            name,
            styles: ALL.map(
              property =>
                given.find(s => s.property === property) ??
                style(property, "auto", [], false),
            ).filter(s => s.set || !s.property.startsWith("border-")),
          })),
        },
      ],
      { rendered: { components: { save: { ...rendered } } } },
    )
    return [lines(findings), judged.get("save")]
  }

  it("takes the variants that match the page's props, later ones winning", () => {
    const styles = {
      root: {
        base: { color: token("ink") },
        variants: [
          { when: { tone: "loud" }, color: token("other") },
          { when: { tone: "quiet" }, color: token("line") },
        ],
      },
    }
    const props = { tone: { type: "enum", default: "loud" } }
    const shown = { root: [style("color", "red", ["--other"])] }
    expect(judge(styles, shown, { props })).toEqual([[], 1])
    const quiet = { props, page: { props: { tone: "quiet" } } }
    expect(judge(styles, shown, quiet)).toEqual([
      [
        'token-mismatch: "root" declares the token "line" for "color", but on the page it follows --other',
      ],
      1,
    ])
  })

  it("leaves a literal the contract sanctions, and says what it could not ask", () => {
    const styles = {
      root: {
        base: {
          color: "raw(#111111)",
          background: token("nowhere"),
          border: { color: token("line") },
          gap: token("gap"),
        },
      },
      label: { base: { color: token("ink") } },
    }
    const shown = {
      root: [
        style("color", "rgb(17, 17, 17)"),
        style("background-color", "red"),
        style("row-gap", "4px", ["--gap"]),
        style("column-gap", "4px", ["--gap"]),
      ],
      icon: [],
    }
    expect(judge(styles, shown)).toEqual([
      [
        'unchecked: "label" declares styles, which were not checked on the page: the config gives no selector for it',
        'unchecked: "root" declares the token "line" for "border.color", which was not checked on the page: no border is drawn',
        'unchecked: "root" declares the token "nowhere" for "background", which was not checked on the page: the page has no custom property "--nowhere"',
      ],
      1,
    ])
  })

  it("passes over a comment key among the styles", () => {
    const styles = { _note: "why", root: { base: { color: token("ink") } } }
    const shown = { root: [style("color", "red", ["--ink"])] }
    expect(judge(styles, shown)).toEqual([[], 1])
  })

  it("reports a hardcoded side beside one that follows another variable", () => {
    const styles = { root: { base: { border: { color: token("line") } } } }
    const shown = {
      root: [
        style("border-top-color", "red", ["--other"]),
        style("border-bottom-color", "rgb(200, 0, 0)"),
      ],
    }
    expect(judge(styles, shown)).toEqual([
      [
        'raw-value: "root" declares the token "line" for "border.color", but the page shows a hardcoded rgb(200, 0, 0): no custom property moves it',
        'token-mismatch: "root" declares the token "line" for "border.color", but on the page it follows --other',
      ],
      2,
    ])
  })

  it("reads every side and part a declared style covers", () => {
    const styles = {
      root: {
        base: {
          margin: { inlineEnd: token("gap") },
          inset: { blockStart: token("gap") },
          border: { width: token("line") },
          font: token("ink"),
        },
      },
    }
    const shown = {
      root: [
        style("margin-right", "4px", ["--gap"]),
        style("top", "4px", ["--other"]),
        style("border-bottom-width", "2px"),
        style("font-size", "14px", ["--ink"]),
      ],
    }
    expect(judge(styles, shown)).toEqual([
      [
        'raw-value: "root" declares the token "line" for "border.width", but the page shows a hardcoded 2px: no custom property moves it',
        'token-mismatch: "root" declares the token "gap" for "inset" [blockStart], but on the page it follows --other',
      ],
      4,
    ])
  })

  it("lets a variant replace a style the base spells another way", () => {
    const styles = {
      root: {
        base: {
          border: { width: token("line") },
          font: token("ink"),
          lineHeight: "raw(1)",
        },
        variants: [
          { when: { size: "lg" }, borderWidth: { all: token("gap") } },
          { when: { size: "lg" }, fontSize: token("other") },
        ],
      },
    }
    const shown = {
      root: [
        ...["top", "right", "bottom", "left"].map(side =>
          style(`border-${side}-width`, "4px", ["--gap"]),
        ),
        style("font-size", "20px", ["--other"]),
        style("font-family", "Inter", ["--ink"]),
        style("line-height", "1"),
      ],
    }
    const props = { size: { type: "enum", default: "lg" } }
    expect(judge(styles, shown, { props })).toEqual([[], 3])
  })

  it("says nothing of a token id that names no custom property", () => {
    const { findings } = runRenderedCheck(
      [
        {
          id: "save",
          contract: contract("save", {
            root: { base: { color: token("acme") } },
          }),
        },
      ],
      [{ id: "save", variables: [], elements: [{ name: "root", styles: [] }] }],
      {
        conventions: { cssVarPrefix: "--acme-" },
        rendered: { components: { save: {} } },
      },
    )
    expect(findings).toEqual([])
  })

  it("shows a pill's radius as a stylesheet writes it (issue #243)", () => {
    const radius = ["top-left", "top-right"].map(corner =>
      style(`border-${corner}-radius`, "3.35544e+07px"),
    )
    expect(judge(undefined, { root: radius })).toEqual([
      [
        'undeclared-value: "root" shows a hardcoded calc(infinity * 1px) for "borderRadius", which the contract does not declare',
      ],
      0,
    ])
  })

  it("reports an undeclared value only when it is a decision", () => {
    const quiet = [
      ["width", "100%"],
      ["height", "auto"],
      ["max-width", "none"],
      ["min-width", "0px"],
      ["min-height", "fit-content"],
      ["background-color", "rgba(0, 0, 0, 0)"],
      ["color", "oklch(0.5 0.1 20 / 0)"],
    ].map(([property, value]) => style(property, value))
    expect(judge(undefined, { root: quiet })).toEqual([[], 0])
    expect(
      judge(undefined, {
        root: [
          style("padding-top", "13px"),
          style("padding-left", "9px"),
          style("height", "36px", ["--gap"]),
        ],
      }),
    ).toEqual([
      [
        'undeclared-value: "root" shows a hardcoded 13px 9px for "padding", which the contract does not declare',
      ],
      0,
    ])
  })
})

// The probe's text runs in the browser above, where coverage cannot see it.
describe("the probe, on a stand-in for the page", () => {
  const html = new FakeElement(null, { style: "--gap: 4px important" })
  const main = new FakeElement(html, { variables: { "--ink": "#123456" } })
  const button = new FakeElement(main, {
    style: "height: 37px",
    focusable: true,
    styles: {
      color: v => v("--ink"),
      "padding-top": v => v("--gap"),
      "border-top-style": "solid",
      "border-top-width": "1px",
      "border-right-style": "solid",
      "border-right-width": "0px",
      "border-top-color": v => (v("--ink") === "?" ? "none" : "red"),
      "border-left-style": "none",
      "border-left-width": "3px",
      height: "37px",
    },
  })
  const icon = new FakeElement(button, {
    styles: { width: "9px", "pointer-events": "none" },
  })
  const found = { html, button, icon }

  // A rule's or an attribute's declarations, as `cssText` gives them.
  const css = (cssText, rest = {}) => ({
    style: Object.assign([...cssText.matchAll(/--\w+(?=:)/g)].flat(), {
      cssText,
    }),
    ...rest,
  })
  const SHEETS = [
    { cssRules: [css("color: var(--ink)"), css("--gap: 4px; --gap: 5px")] },
    {
      cssRules: [
        { styleSheet: { cssRules: [css("margin: 0")] } },
        { cssRules: [css("gap: var(--between, 1px)")] },
      ],
    },
    {
      get cssRules() {
        throw new Error("another origin's")
      },
    },
  ]

  beforeEach(() => {
    globalThis.document = {
      styleSheets: SHEETS,
      adoptedStyleSheets: [{ cssRules: [css("--between: var(--gap)")] }],
      createElement: () => new FakeElement(null),
      querySelectorAll: () => [css("height: 37px")],
      querySelector(selector) {
        if (selector === "[[") throw new Error("not a selector")
        return found[selector] ?? null
      },
    }
  })
  afterEach(() => {
    delete globalThis.document
  })

  it("reports what each style follows, and puts the page back", () => {
    const inline = [html, main, button, icon].map(e => e.style.cssText)
    const { reach, variables, used, elements } = probe({
      root: "button",
      icon: "icon",
    })
    expect(reach).toEqual({
      hover: ["root"],
      focus: ["root"],
      within: ["root"],
    })
    expect(variables).toEqual(["--gap", "--ink"])
    // `--between` is read by a rule though nothing gives it to the component.
    expect(used).toEqual(["--between", "--gap", "--ink"])
    const [first, second] = elements.map(({ styles }) =>
      Object.fromEntries(styles.map(s => [s.property, [s.set, s.follows]])),
    )
    expect(first).toMatchObject({
      color: [true, ["--ink"]],
      "padding-top": [true, ["--gap"]],
      "border-top-color": [true, []],
      height: [true, []],
      width: [false, []],
    })
    // Neither a side of zero width nor one with no style is drawn.
    expect(Object.keys(first).filter(p => /^border-.*-color/.test(p))).toEqual([
      "border-top-color",
      "border-bottom-color",
    ])
    expect(second.width).toEqual([true, []])
    expect([html, main, button, icon].map(e => e.style.cssText)).toEqual(inline)
  })

  it("reads again only the styles whose value is another now", () => {
    const selectors = { root: "button", icon: "icon" }
    const { elements } = probe(selectors)
    const [height] = elements[0].styles.filter(s => s.property === "height")
    height.value = "36px"
    const again = probe(selectors, elements)
    expect(again.elements).toEqual([
      { name: "root", styles: [{ ...height, value: "37px" }] },
      { name: "icon", styles: [] },
    ])
    expect(again.used).toEqual([])
  })

  it("reads again a style whose value stayed but that other custom properties move now", () => {
    const selectors = { root: "button", icon: "icon" }
    const { elements } = probe(selectors)
    const of = property =>
      elements[0].styles.find(style => style.property === property)
    of("border-top-color").follows = ["--gap", "--ink"] // every one held
    of("height").follows = ["--gone"] // one the page no longer gives
    of("color").follows = [] // and one that moves it now
    expect(probe(selectors, elements).elements[0].styles).toEqual([
      { ...of("color"), follows: ["--ink"] },
      { ...of("border-top-color"), follows: [] },
      { ...of("height"), follows: [] },
    ])
  })

  it.each([
    [{ root: "[[" }, '"[[" (root) is not a valid CSS selector'],
    [{ root: "gone" }, 'no element matches "gone" (root) on the page'],
    [{ root: "html" }, '"html" (root) is the whole page'],
  ])("answers %j with a reason", (selectors, error) => {
    expect(probe(selectors)).toEqual({ error })
  })
})
