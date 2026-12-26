/**
 * rendered-imported-files.test.js — a page saved by `observe` answers only for
 * the code it was drawn from. Once a file that a component's code imports
 * changes, `audit` and `verify` name the file and the components it puts out
 * of date, and score nothing from their pages.
 */

import { readFileSync, rmSync } from "node:fs"
import { join } from "node:path"

import { importedFiles } from "../src/cli/rendered-pages.mjs"
import { runMain } from "./helpers/cli-capture.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  writeJsonUnder,
  writeUnder,
} from "./helpers/temp-dir.mjs"

const SNAPSHOT = ".agents/design-delta/snapshots/rendered-styles.json"
const AGAIN = "changed since it was observed — run `design-delta observe`"

const DRIVER = `module.exports = { chromium: { launch: async () => ({
  close: async () => {},
  newContext: async () => ({ newPage: async () => ({
    goto: async () => null, waitForFunction: async () => {}, close: async () => {},
    evaluate: async () => ({ reach: { checked: [], disabled: [], hover: [], focus: [], within: [] },
      variables: ["--primary"], used: ["--spare"], elements: [{ name: "root", styles: [
        { property: "background-color", value: "red", set: true, follows: [] },
      ] }] }),
  }) }),
}) } }`

const contract = id => ({
  schemaVersion: 1,
  id,
  title: id[0].toUpperCase() + id.slice(1),
  sources: { code: { path: `ui/${id}.tsx`, styles: `ui/${id}.css` } },
  anatomy: { root: { type: "container", element: "div" } },
  props: {},
  styles: { root: { base: { background: { token: "primary" } } } },
})

const FILES = {
  "tsconfig.json": { compilerOptions: { paths: { "@/*": ["./*"] } } },
  "styles/theme.css": ":root { --primary: blue; --spare: red }",
  "ui/card.css": ".card { color: red }",
  "ui/menu.css": ".menu { color: red }",
  // Card takes its classes through another file, Menu from an alias.
  "ui/card.tsx": `import "../lib/setup"
    import "../styles/theme.css"
    import "./card.css"
    import { useState } from "react"
    import { classes } from "../lib/classes"
    import type { Size } from "../lib/types"
    import { type Tone, type Shade } from "../lib/tones"
    import logo from "../lib/logo.svg"
    export function Card() { return <div className={classes.card} /> }\n`,
  "ui/menu.tsx": `import { menu } from "@/lib/menu"
    import "../lib/setup"
    export function Menu() { return <div className={menu} /> }\n`,
  "lib/setup.ts": "export {}\n",
  "lib/classes.ts": `import { base } from "./base"
    export { type Tone, base as again } from "./base"
    export const classes = { card: base }\n`,
  "lib/base.ts": `import { classes } from "./classes"
    export const base = "bg-red"\n`,
  "lib/menu.ts": 'export const menu = "bg-blue"\n',
  "lib/types.ts": "export type Size = string\n",
  "lib/tones.ts": "export type Tone = string\n",
  "lib/logo.svg": "<svg/>",
  "node_modules/react/index.js": "module.exports = {}",
}

let root
afterEach(() => removeTempRoot(root))

const project = async () => {
  root = makeTempRoot("dd-imported-", {
    "node_modules/playwright/index.js": DRIVER,
    "design-delta.json": {
      paths: {
        componentsDir: "ui",
        contractsDir: "contracts",
        styleRoots: ["styles"],
      },
      rendered: {
        baseUrl: "http://localhost:1",
        components: Object.fromEntries(
          ["card", "menu"].map(id => [
            id,
            { url: `/${id}`, elements: { root: "div" } },
          ]),
        ),
      },
    },
    "contracts/card.contract.json": contract("card"),
    "contracts/menu.contract.json": contract("menu"),
    ...FILES,
  })
  expect((await run("observe")).code).toBe(0)
}

const run = (...argv) =>
  runMain([...argv, "--quiet", "--config", join(root, "design-delta.json")])
const json = async (...argv) =>
  JSON.parse((await run(...argv, "--json")).stdout)
const outOfDate = async () =>
  (await json("audit", "--styles")).skipped?.renderedOutOfDate
const saved = () => JSON.parse(readFileSync(join(root, SNAPSHOT), "utf8"))

describe("a page saved before a file its code imports changed", () => {
  it("lists what each component imports, and nothing a style cannot come from", async () => {
    await project()
    const { imported, components } = saved()
    expect(components.map(({ id, imports }) => [id, imports])).toEqual([
      ["card", ["lib/base.ts", "lib/classes.ts", "lib/setup.ts"]],
      ["menu", ["lib/menu.ts", "lib/setup.ts"]],
    ])
    expect(Object.keys(imported)).toEqual([
      "lib/base.ts",
      "lib/classes.ts",
      "lib/menu.ts",
      "lib/setup.ts",
    ])
  })

  it("is named with that file, and scores nothing", async () => {
    await project()
    const before = await json("audit", "--styles")
    expect(before.skipped).toBeUndefined()
    expect(before.counts.renderedBindings).toBe(2)

    writeUnder(root, "lib/base.ts", 'export const base = "bg-green"\n')
    const reason = `lib/base.ts ${AGAIN}`
    const after = await json("audit", "--styles")
    expect(after.skipped).toEqual({ renderedOutOfDate: `card: ${reason}` })
    expect(after.counts.renderedBindings).toBe(1)
    expect((await json("verify")).renderedOutOfDate).toBe(`card: ${reason}`)

    await run("observe")
    expect(await outOfDate()).toBeUndefined()

    // One they both import puts both out of date.
    writeUnder(root, "lib/setup.ts", "export const ready = true\n")
    expect(await outOfDate()).toBe(`card and menu: lib/setup.ts ${AGAIN}`)
  })

  it("notices one that is gone, and names it beside a stylesheet", async () => {
    await project()
    rmSync(join(root, "lib/menu.ts"))
    expect(await outOfDate()).toBe(`menu: lib/menu.ts ${AGAIN}`)
    writeUnder(root, "styles/theme.css", ":root { --primary: green }")
    expect(await outOfDate()).toBe(
      `card: styles/theme.css ${AGAIN}; menu: lib/menu.ts and styles/theme.css ${AGAIN}`,
    )
  })

  it("is left alone by a file that holds only types, or an image", async () => {
    await project()
    for (const file of ["lib/types.ts", "lib/tones.ts", "lib/logo.svg"])
      writeUnder(root, file, "edited")
    expect(await outOfDate()).toBeUndefined()
  })

  it("no longer proves a token used by the page of another component", async () => {
    await project()
    writeJsonUnder(root, "tokens.json", {
      spare: {
        $type: "color",
        $value: { colorSpace: "srgb", components: [0, 0, 0] },
      },
    })
    const config = JSON.parse(
      readFileSync(join(root, "design-delta.json"), "utf8"),
    )
    config.conventions = { cssVarPrefix: "--" }
    writeJsonUnder(root, "design-delta.json", config)
    await run("observe")
    const unused = async () =>
      (await json("audit")).findings.filter(
        ({ ruleId }) => ruleId === "tokens/token-unreferenced",
      ).length
    expect(await unused()).toBe(0)
    writeUnder(root, "lib/menu.ts", 'export const menu = "bg-green"\n')
    expect(await unused()).toBe(1)
  })

  it("still reads a file an earlier version saved, and says what it lacks", async () => {
    await project()
    const { imported, components, ...older } = saved()
    expect(Object.keys(imported)).toHaveLength(4)
    writeJsonUnder(root, SNAPSHOT, {
      ...older,
      components: components.map(({ imports: _imports, ...rest }) => rest),
    })
    writeUnder(root, "lib/menu.ts", "edited")
    const { counts, diagnostics } = await json("audit", "--styles")
    expect(counts.renderedBindings).toBe(2)
    expect(diagnostics).toEqual([
      {
        code: "rendered-snapshot-no-imports",
        file: SNAPSHOT,
        message:
          "an earlier version saved it without the files each component's code imports, so an edit to one is not noticed — run `design-delta observe`",
      },
    ])
  })
})

it("follows nothing from a component with no code, or none that can be read", async () => {
  await project()
  const at = path => ({
    contract: path ? { sources: { code: { path } } } : { sources: {} },
  })
  const { imported, importsOf } = importedFiles(
    root,
    [
      { id: "none" },
      { id: "design", ...at() },
      { id: "gone", ...at("ui/gone.tsx") },
    ],
    {},
  )
  expect(imported).toEqual({})
  expect([...importsOf]).toEqual([
    ["none", []],
    ["design", []],
    ["gone", []],
  ])
})
