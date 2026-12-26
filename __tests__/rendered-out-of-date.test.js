/**
 * rendered-out-of-date.test.js — a page saved by `observe` answers only for
 * the styles it was drawn from. Once a stylesheet the pages share, or the
 * tokens, change, `audit` and `verify` say so and score nothing from it.
 */

import { readFileSync, rmSync } from "node:fs"
import { join } from "node:path"

import { runMain } from "./helpers/cli-capture.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  writeJsonUnder,
  writeUnder,
} from "./helpers/temp-dir.mjs"

const SNAPSHOT = ".agents/design-delta/snapshots/rendered-styles.json"
const AGAIN = "changed since it was observed — run `design-delta observe`"

// A browser that opens every page and finds a typed background on it, though
// the page has the token the contract asks for.
const DRIVER = `module.exports = { chromium: { launch: async () => ({
  close: async () => {},
  newContext: async () => ({ newPage: async () => ({
    goto: async () => null, waitForFunction: async () => {}, close: async () => {},
    evaluate: async () => ({ variables: ["--primary"], elements: [{ name: "root", styles: [
      { property: "background-color", value: "red", set: true, follows: [] },
    ] }] }),
  }) }),
}) } }`

const titled = id => id[0].toUpperCase() + id.slice(1)

const contract = (id, styles) => ({
  schemaVersion: 1,
  id,
  title: titled(id),
  sources: {
    code: { path: `ui/${id}.tsx`, ...(styles ? { styles } : {}) },
  },
  anatomy: { root: { type: "container", element: "div" } },
  props: {},
  styles: { root: { base: { background: { token: "primary" } } } },
})

let root
afterEach(() => removeTempRoot(root))

// Two components, `card` and `menu`, each on a page of its own.
const project = async ({ styles = {}, paths = {}, files = {} } = {}) => {
  const ids = ["card", "menu"]
  root = makeTempRoot("dd-out-of-date-", {
    "node_modules/playwright/index.js": DRIVER,
    "design-delta.json": {
      paths: {
        componentsDir: "ui",
        contractsDir: "ui",
        styleRoots: ["styles"],
        ...paths,
      },
      rendered: {
        baseUrl: "http://localhost:1",
        components: Object.fromEntries(
          ids.map(id => [id, { url: `/${id}`, elements: { root: "div" } }]),
        ),
      },
    },
    "styles/theme.css": ":root { --primary: blue }",
    ...Object.fromEntries(
      ids.flatMap(id => [
        [
          `ui/${id}.tsx`,
          `export function ${titled(id)}() { return <div /> }\n`,
        ],
        [`ui/${id}.contract.json`, contract(id, styles[id])],
      ]),
    ),
    ...files,
  })
  expect((await run("observe")).code).toBe(0)
}

const run = (...argv) =>
  runMain([...argv, "--quiet", "--config", join(root, "design-delta.json")])
const json = async (...argv) =>
  JSON.parse((await run(...argv, "--json")).stdout)

const outOfDate = async () =>
  (await json("audit", "--styles")).skipped?.renderedOutOfDate

describe("a page saved before its styles changed", () => {
  it("is named with the file that changed, and scores nothing", async () => {
    await project()
    const before = await json("audit", "--styles")
    expect(before.skipped).toBeUndefined()
    expect(before.counts.renderedBindings).toBe(2)
    expect((await json("verify")).renderedOutOfDate).toBeNull()

    writeUnder(root, "styles/theme.css", ":root { --primary: green }")
    const reason = `styles/theme.css ${AGAIN}`
    const after = await json("audit", "--styles")
    expect(after.skipped).toEqual({
      renderedOutOfDate: `card and menu: ${reason}`,
    })
    expect(after.counts.renderedBindings).toBe(0)
    const rules = after.findings.map(({ ruleId }) => ruleId)
    expect(rules).not.toContain("styles/rendered-raw-value")
    expect(
      after.findings.find(f => f.ruleId === "styles/rendered-unchecked"),
    ).toMatchObject({
      entity: "card",
      message: `the rendered styles of "card" were not checked: ${reason}`,
    })

    const verify = await json("verify")
    expect(verify.renderedOutOfDate).toBe(`card and menu: ${reason}`)
    expect(verify.unchecked).toEqual([])
    expect(verify.healthScorePillars?.valueDiscipline ?? null).toBeNull()
    expect((await run("verify")).stdout).toContain(
      `OLD   rendered pages not scored: card and menu: ${reason}\n`,
    )

    await run("observe")
    expect(await outOfDate()).toBeUndefined()
  })

  it("leaves the others standing when the stylesheet is one component's own", async () => {
    await project({
      styles: { card: "ui/card.css" },
      files: { "ui/card.css": ".card { color: red }" },
    })
    writeUnder(root, "ui/card.css", ".card { color: blue }")
    expect(await outOfDate()).toBe(`card: its code ${AGAIN}`)
  })

  it("counts a stylesheet two contracts name as one they share", async () => {
    await project({
      styles: { card: "ui/all.css", menu: "ui/all.css" },
      files: { "ui/all.css": ".card { color: red }" },
    })
    const { stylesheets } = JSON.parse(
      readFileSync(join(root, SNAPSHOT), "utf8"),
    )
    expect(Object.keys(stylesheets)).toEqual(["styles/theme.css", "ui/all.css"])
  })

  it("notices a file added or removed, in any stylesheet language", async () => {
    await project({ paths: { ignore: ["styles/old"] } })
    writeUnder(root, "styles/old/a.css", "a {}")
    expect(await outOfDate()).toBeUndefined()

    rmSync(join(root, "styles/theme.css"))
    for (const name of ["a.less", "b.scss", "c.sass", "d.styl"])
      writeUnder(root, `styles/${name}`, "a {}")
    expect(await outOfDate()).toBe(
      `card and menu: styles/a.less, styles/b.scss, styles/c.sass and 2 more ${AGAIN}`,
    )
  })

  it.each([
    ["a file", "tokens.json", "tokens.json"],
    ["a folder", "tokens", "tokens/color.json"],
  ])(
    "notices an edit to the tokens, kept in %s",
    async (_, tokensFile, file) => {
      const color = $value => ({ primary: { $type: "color", $value } })
      await project({
        paths: { tokensFile },
        files: { [file]: color("#0000ff") },
      })
      writeJsonUnder(root, file, color("#00ff00"))
      expect(await outOfDate()).toBe(`card and menu: ${file} ${AGAIN}`)
    },
  )

  it("still reads a file an earlier version saved, and says what it lacks", async () => {
    await project()
    const { stylesheets, ...older } = JSON.parse(
      readFileSync(join(root, SNAPSHOT), "utf8"),
    )
    expect(Object.keys(stylesheets)).toEqual(["styles/theme.css"])
    writeJsonUnder(root, SNAPSHOT, older)
    writeUnder(root, "styles/theme.css", ":root {}")
    const audit = await json("audit", "--styles")
    expect(audit.counts.renderedBindings).toBe(2)
    expect(audit.diagnostics).toEqual([
      {
        code: "rendered-snapshot-no-stylesheets",
        file: SNAPSHOT,
        message:
          "an earlier version saved it without the project's stylesheets, so an edit to one is not noticed — run `design-delta observe`",
      },
    ])
  })
})
