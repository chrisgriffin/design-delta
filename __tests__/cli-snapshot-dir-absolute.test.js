/**
 * cli-snapshot-dir-absolute.test.js — an absolute `paths.snapshotDir` is used
 * as given, and a relative one still resolves against the project root
 * (issue #310). Each command that reads or writes a snapshot is run against
 * both shapes.
 */

import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"

import { runMain, withSyntheticProject } from "./helpers/cli-capture.mjs"
import { EYEBROW } from "./helpers/figma-raw.mjs"
import { runAgainst } from "./helpers/rendered-pages.mjs"
import { SYNTHETIC_FILE_KEYS } from "./helpers/synthetic-project.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  useTempRoot,
  writeJsonUnder,
} from "./helpers/temp-dir.mjs"

const RAW_ENVELOPE = {
  provider: "figma",
  providerVersion: "1",
  planHash: "test-plan-hash",
  fileKey: "ACME123",
  gatheredAt: "2026-08-18T00:00:00.000Z",
  payload: [EYEBROW],
}

const UNPARSEABLE = "{ not json"

// A directory outside every project root, for an absolute `snapshotDir`.
const outside = useTempRoot("dd-snapshot-dir-")

// Each shape: the `snapshotDir` the config names, and where it lands. A
// relative one resolves against the working directory, which names the temp
// root by its real path even when the OS temp directory is a link (#321).
const SHAPES = [
  ["absolute", () => outside.root, () => outside.root],
  ["relative", () => "snap", root => join(realpathSync(root), "snap")],
]

// `fn(project, dir)` in a figma project whose `snapshotDir` is `given`;
// `dir` is the directory the snapshots should be read from and written to.
const inShape = (given, at, fn, overrides = {}) =>
  withSyntheticProject(project => fn(project, at(project.root)), {
    design: { provider: "figma" },
    paths: { snapshotDir: given() },
    ...overrides,
  })

describe.each(SHAPES)(
  "a %s paths.snapshotDir (#310, #321)",
  (shape, given, at) => {
    it("is where ingest writes the census", async () => {
      await inShape(given, at, async (project, dir) => {
        writeJsonUnder(project.root, "raw.json", RAW_ENVELOPE)
        const { code, stdout } = await runMain(["ingest", "raw.json", "--json"])
        expect(code).toBe(0)
        const written = join(dir, "design-components.json")
        expect(JSON.parse(readFileSync(written, "utf8")).components).toEqual([
          expect.objectContaining({ name: "Eyebrow" }),
        ])
        expect(JSON.parse(stdout).snapshotPath).toBe(
          shape === "absolute" ? written : "snap/design-components.json",
        )
        if (shape === "absolute")
          expect(existsSync(join(project.root, outside.root.slice(1)))).toBe(
            false,
          )
      })
    })

    it("is where gather plans the raw files", async () => {
      await inShape(given, at, async (_project, dir) => {
        const { code, stdout } = await runMain(["gather", "--tokens"])
        expect(code).toBe(0)
        const rawDir = shape === "absolute" ? join(dir, "raw") : "snap/raw"
        expect(JSON.parse(stdout).targets.map(t => t.outputPath)).toEqual([
          `${rawDir}/${SYNTHETIC_FILE_KEYS.components}-variables.json`,
          `${rawDir}/${SYNTHETIC_FILE_KEYS.components}-text-styles.json`,
        ])
      })
    })

    it("is where ingest reads the raw file gather planned", async () => {
      await inShape(given, at, async () => {
        const plan = JSON.parse((await runMain(["gather"])).stdout)
        const [{ outputPath }] = plan.targets
        writeJsonUnder("/", resolve(outputPath), RAW_ENVELOPE)
        const { code, stderr } = await runMain(["ingest", outputPath])
        expect(stderr).toBe("")
        expect(code).toBe(0)
      })
    })

    it("is where audit reads the design census", async () => {
      await inShape(given, at, async (_project, dir) => {
        const file = join(dir, "design-tokens.json")
        writeFileSync(file, UNPARSEABLE)
        const { stdout } = await runMain(["audit", "--tokens", "--json"])
        expect(stdout).toContain(`${file} could not be parsed`)
      })
    })

    it("is where snapshot reads the design census", async () => {
      await inShape(given, at, async (_project, dir) => {
        const file = join(dir, "design-components.json")
        writeFileSync(file, UNPARSEABLE)
        const { stderr } = await runMain(["snapshot"])
        expect(stderr).toContain(
          `designHash not recorded — ${file} could not be parsed`,
        )
      })
    })

    it("is where lint reads the design census", async () => {
      await inShape(
        given,
        at,
        async (_project, dir) => {
          const file = join(dir, "design-tokens.json")
          writeFileSync(file, UNPARSEABLE)
          const { stdout } = await runMain(["lint", "--json"])
          expect(stdout).toContain(`${file} could not be parsed`)
        },
        { lint: { designNames: { variablePattern: "^[a-z]" } } },
      )
    })
  },
)

// A browser that opens every page and finds the token the contract asks for.
const DRIVER = `module.exports = { chromium: { launch: async () => ({
  close: async () => {},
  newContext: async () => ({ newPage: async () => ({
    on() {}, setViewportSize: async () => {},
    goto: async () => null, waitForFunction: async () => {}, close: async () => {},
    evaluate: async () => ({ reach: { checked: [], disabled: [], hover: [], focus: [], within: [] }, variables: ["--primary"], elements: [{ name: "root", styles: [
      { property: "background-color", value: "blue", set: true, follows: [] },
    ] }] }),
  }) }),
}) } }`

describe.each(SHAPES)(
  "a %s paths.snapshotDir, for rendered pages (#310)",
  (shape, given, at) => {
    let root
    afterEach(() => removeTempRoot(root))

    it("is where observe writes the pages and audit reads them", async () => {
      root = makeTempRoot("dd-snapshot-dir-observe-", {
        "node_modules/playwright/index.js": DRIVER,
        "design-delta.json": {
          paths: {
            componentsDir: "ui",
            contractsDir: "ui",
            styleRoots: ["styles"],
            snapshotDir: given(),
          },
          rendered: {
            baseUrl: "http://localhost:1",
            components: { card: { url: "/card", elements: { root: "div" } } },
          },
        },
        "styles/theme.css": ":root { --primary: blue }",
        "ui/card.tsx": "export function Card() { return <div /> }\n",
        "ui/card.contract.json": {
          schemaVersion: 1,
          id: "card",
          title: "Card",
          sources: { code: { path: "ui/card.tsx" } },
          anatomy: { root: { type: "container", element: "div" } },
          props: {},
          styles: { root: { base: { background: { token: "primary" } } } },
        },
      })
      const run = runAgainst(() => root)

      const observed = await run("observe", "--json")
      expect(observed.code).toBe(0)
      const file = join(at(root), "rendered-styles.json")
      expect(JSON.parse(readFileSync(file, "utf8")).components).toEqual([
        expect.objectContaining({ id: "card" }),
      ])
      expect(JSON.parse(observed.stdout).snapshotPath).toBe(
        shape === "absolute" ? file : "snap/rendered-styles.json",
      )

      const audit = JSON.parse(
        (await run("audit", "--styles", "--json")).stdout,
      )
      expect(audit.skipped).toBeUndefined()
      expect(audit.counts.renderedBindings).toBe(1)
    })
  },
)
