/**
 * rendered-token-use.test.js — a token an observed page uses counts as used
 * (issue #245, ADR-007), read in a real browser: how it writes back a rule
 * that uses a custom property is the browser's to say.
 */

import { createServer } from "node:http"
import { join } from "node:path"

import { variablesOnPages } from "../src/cli/rendered-pages.mjs"
import { runMain } from "./helpers/cli-capture.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  writeJsonUnder,
} from "./helpers/temp-dir.mjs"

const NAMES = [
  "primary",
  "hovered",
  "inlined",
  "imported",
  "layered",
  "adopted",
  "scripted",
  "declared",
  "passed-on",
]
// Read by the page's CSS but never given to the component: one it declares on
// itself, and one only a dark rule declares.
const UNGIVEN = ["own", "dark"]
const TOKENS = [...NAMES, ...UNGIVEN].sort()

const PAGE = `<!doctype html><style>
  @import url("/imported.css");
  :root { ${NAMES.map(name => `--${name}: rgb(1 2 3);`).join(" ")}
    --color-primary: var(--primary); --unused: var(--passed-on) }
  @layer utilities {
    .bg-primary { background: var(--color-primary) }
    .other:hover { color: var(--hovered, red) }
    @media (width > 1px) { .card { & b { border: 1px solid var(--layered) } } }
    .bg-primary { --own: rgb(1 2 3); outline-color: var(--own) }
    .dark { --dark: rgb(1 2 3) }
    .dark .bg-primary { color: var(--dark) }
  }
</style>
<link rel="stylesheet" href="http://other.localhost:PORT/imported.css">
<main style="color: var(--inlined)"><button class="bg-primary">Save</button></main>
<script>
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(".x { outline-color: var(--adopted) }")
  document.adoptedStyleSheets = [sheet]
</script>`

let server
let port
beforeAll(async () => {
  server = createServer(({ url }, response) => {
    const css = url.endsWith(".css")
    response.setHeader("content-type", css ? "text/css" : "text/html")
    response.end(
      css ? "a { fill: var(--imported) }" : PAGE.replace("PORT", port),
    )
  })
  await new Promise(done => server.listen(0, "127.0.0.1", done))
  port = server.address().port
})
afterAll(() => new Promise(done => server.close(done)))

let root
afterEach(() => removeTempRoot(root))

const run = async (command, ...flags) => {
  const { stdout } = await runMain([
    command,
    ...flags,
    "--json",
    "--quiet",
    "--config",
    join(root, "design-delta.json"),
  ])
  return JSON.parse(stdout)
}

const project = () => {
  root = makeTempRoot("dd-token-use-", {
    "design-delta.json": {
      paths: { componentsDir: "ui", contractsDir: "ui" },
      conventions: { cssVarPrefix: "--" },
      rendered: {
        baseUrl: `http://127.0.0.1:${port}`,
        components: { button: { url: "/", elements: { root: "button" } } },
      },
    },
    "tokens.json": Object.fromEntries(
      TOKENS.map(name => [
        name,
        {
          $type: "color",
          $value: { colorSpace: "srgb", components: [0, 0, 0] },
        },
      ]),
    ),
    "ui/button.tsx":
      'export const Button = () => <button className="bg-primary" />\n',
    "ui/button.contract.json": {
      schemaVersion: 1,
      id: "button",
      title: "Button",
      sources: { code: { path: "ui/button.tsx" } },
      props: {},
    },
    "ui/card.tsx": 'export const Card = () => <div className="card" />\n',
    "ui/card.contract.json": {
      schemaVersion: 1,
      id: "card",
      title: "Card",
      sources: { code: { path: "ui/card.tsx" } },
      props: {},
    },
  })
}

const unreferenced = async (...flags) =>
  (await run("audit", ...flags)).findings
    .filter(({ ruleId }) => ruleId === "tokens/token-unreferenced")
    .map(({ entity }) => entity)

describe("a token used only on a rendered page (issue #245)", () => {
  it("counts once the page's CSS uses it, and not when it is only declared", async () => {
    project()
    expect(await unreferenced()).toEqual(TOKENS)

    expect((await run("observe")).failures).toEqual([])
    const left = ["declared", "passed-on", "scripted"]
    expect(await unreferenced()).toEqual(left)
    // The token surface alone reads the page too.
    expect(await unreferenced("--tokens")).toEqual(left)

    // An edit to the component makes its page out of date: no evidence.
    writeJsonUnder(root, "ui/button.tsx", "export const Button = () => <b />\n")
    expect(await unreferenced()).toEqual(TOKENS)
  }, 60000)

  it("drops what the page's CSS reads once another component changes", async () => {
    project()
    expect((await run("observe")).failures).toEqual([])
    // The page's CSS is every component's: a class card.tsx drops may be the
    // last one that read a token, so the list is out of date.
    writeJsonUnder(root, "ui/card.tsx", "export const Card = () => <div />\n")
    const after = await unreferenced()
    expect(after).toEqual(expect.arrayContaining(["hovered", "own", "dark"]))
    // The button's own styles still stand: its own files are unchanged.
    expect(after).not.toContain("primary")
  }, 60000)
})

describe("the custom properties on observed pages", () => {
  it("are the ones used and the ones that move a style", () => {
    const elements = [{ name: "root", styles: [{ follows: ["--scripted"] }] }]
    expect([
      ...variablesOnPages([
        { id: "old", elements },
        { id: "new", used: ["--a"], elements: [] },
        { id: "unread", reason: "no page" },
      ]),
    ]).toEqual(["--scripted", "--a"])
  })
})
