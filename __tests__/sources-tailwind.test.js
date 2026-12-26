/**
 * sources-tailwind.test.js — a component styled with Tailwind v4 utility
 * classes, read on its rendered page (issue #142, ADR-007). The page carries
 * the CSS Tailwind v4 compiles: `@theme` variables on `:root` and utilities in
 * a layer, so a class in `className` is a token binding the browser resolves.
 */

import { createServer } from "node:http"
import { join } from "node:path"

import { runMain } from "./helpers/cli-capture.mjs"
import { makeTempRoot, removeTempRoot } from "./helpers/temp-dir.mjs"

// What `@theme { --color-primary: …; --spacing: … }` and the utilities the
// components use compile to.
const CSS = `
  @layer theme { :root, :host { --color-primary: rgb(10 20 30); --spacing: 0.25rem } }
  @layer base { button { all: unset; box-sizing: border-box } }
  @layer utilities {
    .bg-primary { background-color: var(--color-primary) }
    .p-4 { padding: calc(var(--spacing) * 4) }
    .p-\\[13px\\] { padding: 13px }
    .h-\\[37px\\] { height: 37px }
  }`

const CLASSES = {
  themed: "bg-primary p-4",
  arbitrary: "bg-primary p-[13px] h-[37px]",
}

const html = classes =>
  `<!doctype html><style>${CSS}</style><main><button class="${classes}">Save</button></main>`

let server
let baseUrl
beforeAll(async () => {
  server = createServer(({ url }, response) => {
    const classes = CLASSES[url.slice(1)]
    response.statusCode = classes ? 200 : 404
    response.setHeader("content-type", "text/html")
    response.end(classes ? html(classes) : "missing")
  })
  await new Promise(done => server.listen(0, "127.0.0.1", done))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})
afterAll(() => new Promise(done => server.close(done)))

let root
afterEach(() => removeTempRoot(root))

const titled = id => id[0].toUpperCase() + id.slice(1)

const project = () => {
  root = makeTempRoot("dd-tailwind-", {
    "design-delta.json": {
      paths: { componentsDir: "ui", contractsDir: "ui" },
      conventions: { cssVarPrefix: "--" },
      rendered: {
        baseUrl,
        components: Object.fromEntries(
          Object.keys(CLASSES).map(id => [
            id,
            { url: `/${id}`, elements: { root: "button" } },
          ]),
        ),
      },
    },
    "tokens.json": {
      color: {
        primary: {
          $type: "color",
          $value: { colorSpace: "srgb", components: [0, 0, 0] },
        },
      },
      spacing: { $type: "dimension", $value: { value: 0.25, unit: "rem" } },
    },
    ...Object.fromEntries(
      Object.entries(CLASSES).flatMap(([id, classes]) => [
        [
          `ui/${id}.tsx`,
          `export const ${titled(id)} = () => <button className="${classes}" />\n`,
        ],
        [
          `ui/${id}.contract.json`,
          {
            schemaVersion: 1,
            id,
            title: titled(id),
            sources: { code: { path: `ui/${id}.tsx` } },
            anatomy: { root: { type: "container", element: "button" } },
            props: {},
            styles: {
              root: {
                base: {
                  background: { token: "color.primary" },
                  padding: { all: { token: "spacing" } },
                },
              },
            },
          },
        ],
      ]),
    ),
  })
}

const audit = async () => {
  const { stdout } = await runMain([
    "audit",
    "--json",
    "--quiet",
    "--config",
    join(root, "design-delta.json"),
  ])
  return JSON.parse(stdout).findings
}

const observe = () =>
  runMain(["observe", "--quiet", "--config", join(root, "design-delta.json")])

describe("Tailwind v4 utility classes (issue #142)", () => {
  it("bind a component to the @theme tokens its classes use", async () => {
    project()
    expect((await observe()).code).toBe(0)
    const findings = await audit()
    expect(
      findings.filter(
        ({ entity, ruleId }) =>
          entity.startsWith("themed") && ruleId.startsWith("styles/rendered"),
      ),
    ).toEqual([])
    // The token is used only through a class, and the page counts it.
    expect(
      findings
        .filter(({ ruleId }) => ruleId === "tokens/token-unreferenced")
        .map(({ entity }) => entity),
    ).toEqual([])
  }, 60000)

  it("report an arbitrary value as a hardcoded one", async () => {
    project()
    expect((await observe()).code).toBe(0)
    const raw = (await audit())
      .filter(({ entity }) => entity.startsWith("arbitrary"))
      .filter(({ ruleId }) => ruleId.startsWith("styles/rendered"))
      .map(({ ruleId, message }) => `${ruleId}: ${message}`)
      .sort()
    expect(raw).toEqual([
      'styles/rendered-raw-value: "root" declares the token "spacing" for "padding" [blockStart, blockEnd, inlineStart, inlineEnd], but the page shows a hardcoded 13px: no custom property moves it',
      'styles/rendered-undeclared-value: "root" shows a hardcoded 37px for "height", which the contract does not declare',
    ])
  }, 60000)
})
