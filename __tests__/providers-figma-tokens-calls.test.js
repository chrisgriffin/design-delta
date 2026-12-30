/**
 * providers-figma-tokens-calls.test.js — #329: the calls the Figma provider
 * ships for reading variables and text styles with `use_figma` return what
 * `ingest` reads. They are taken from the page's text and run against a made-up
 * file, so a wrong one fails here and not in a consumer's snapshot.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { buildTokenGatherPlan } from "../src/providers/figma/agent/plan.mjs"
import {
  censusTokensFromRaw,
  indexTokens,
} from "../src/providers/figma/normalize.mjs"

const ROOT = join(import.meta.dirname, "..")
const PAGE = readFileSync(
  join(ROOT, "src/providers/figma/agent/tokens-without-desktop.md"),
  "utf8",
)
const [VARIABLES, TEXT_STYLES] = [
  ...PAGE.matchAll(/^```js\n([\s\S]*?)^```/gm),
].map(([, code]) => code)

const alias = id => ({ type: "VARIABLE_ALIAS", id })
const BLACK = { r: 0, g: 0, b: 0, a: 1 }

const theme = {
  id: "C:theme",
  name: "theme",
  modes: [
    { modeId: "1:0", name: "light" },
    { modeId: "1:1", name: "dark" },
  ],
  defaultModeId: "1:0",
}
const library = {
  id: "C:library",
  name: "library",
  modes: [
    { modeId: "9:1", name: "dark" },
    { modeId: "9:0", name: "light" },
  ],
  defaultModeId: "9:0",
}

const variable = (id, name, resolvedType, collection, valuesByMode) => ({
  id: `VariableID:${id}`,
  key: `key-${id}`,
  name,
  resolvedType,
  variableCollectionId: collection.id,
  valuesByMode,
})

// In the library `step` aliases `raw`, by an id only the library knows.
const LIBRARY = [
  variable("9:1", "black", "COLOR", library, { "9:0": BLACK, "9:1": BLACK }),
  variable("9:2", "step", "FLOAT", library, {
    "9:0": alias("VariableID:9:3"),
    "9:1": alias("VariableID:9:3"),
  }),
  variable("9:3", "raw", "FLOAT", library, { "9:0": 16, "9:1": 20 }),
]
const LOCAL = [
  variable("1:1", "opacity/scrim", "FLOAT", theme, { "1:0": 90, "1:1": 50 }),
  variable("1:2", "bg/scrim", "COLOR", theme, {
    "1:0": {
      color: alias("VariableID:key-9:1/4:1"),
      opacity: alias("VariableID:1:1"),
    },
    "1:1": {
      color: alias("VariableID:key-9:1/4:1"),
      opacity: alias("VariableID:1:1"),
    },
  }),
  variable("1:3", "size/md", "FLOAT", theme, {
    "1:0": alias("VariableID:key-9:2/4:2"),
    "1:1": alias("VariableID:key-9:2/4:2"),
  }),
  variable("1:4", "size/gone", "FLOAT", theme, {
    "1:0": alias("VariableID:key-0:0/4:3"),
    "1:1": 3,
  }),
]

const byId = id =>
  [...LOCAL, ...LIBRARY].find(
    v => v.id === id || id.startsWith(`VariableID:${v.key}/`),
  ) ?? null

const figmaWith = (collections, variables) => ({
  variables: {
    getLocalVariableCollectionsAsync: async () => collections,
    getLocalVariablesAsync: async () => variables,
    getVariableByIdAsync: async id => byId(id),
    getVariableCollectionByIdAsync: async id =>
      [theme, library].find(c => c.id === id) ?? null,
  },
  getLocalTextStylesAsync: async () => [
    {
      name: "body/md",
      fontName: { family: "Inter", style: "Regular" },
      fontSize: 16,
      lineHeight: { unit: "PERCENT", value: 150 },
      letterSpacing: { unit: "PIXELS", value: 0 },
      textCase: "ORIGINAL",
      textDecoration: "NONE",
    },
  ],
})

/** What a session gets back from one of the page's calls. */
async function run(code, figma) {
  const answer = await new Function(
    "figma",
    `return (async () => {${code}})()`,
  )(figma)
  return JSON.parse(JSON.stringify(answer))
}

describe("#329 Figma's tokens read with use_figma", () => {
  it("stands in for the tools the plan names, where the refresh skill looks", () => {
    const skill = readFileSync(
      join(ROOT, "skills/design-delta-refresh/SKILL.md"),
      "utf8",
    )
    const { targets } = buildTokenGatherPlan(["abc"], "raw")

    expect(skill).toContain("src/providers/<provider>/agent/")
    expect(targets.map(t => PAGE.includes(`\`${t.tool}\``))).toEqual([
      true,
      true,
    ])
  })

  it("returns variables ingest resolves in each mode, through a library file", async () => {
    const payload = await run(VARIABLES, figmaWith([theme], LOCAL))
    const source = await run(VARIABLES, figmaWith([library], LIBRARY))
    const index = indexTokens([payload, source])
    const { tokens } = censusTokensFromRaw(payload, {
      tool: "figma_get_variables",
      index,
    })
    const values = Object.fromEntries(tokens.map(t => [t.name, t.values]))

    expect(payload.total).toBe(LOCAL.length)
    expect(values["size/md"]).toEqual({ light: 16, dark: 20 })
    expect(values["bg/scrim"]).toEqual({
      light: "#000000E6",
      dark: "#00000080",
    })
  })

  it("leaves a value no file answers for unresolved, never guessed", async () => {
    const { data } = await run(VARIABLES, figmaWith([theme], LOCAL))
    const gone = data.variables.find(v => v.name === "size/gone")

    expect(gone.resolvedValuesByMode.light?.value).toBeUndefined()
  })

  it("returns text styles ingest reads", async () => {
    const payload = await run(TEXT_STYLES, figmaWith([theme], LOCAL))
    const { tokens, skipped } = censusTokensFromRaw(payload, {
      tool: "figma_get_text_styles",
    })

    expect(skipped).toBe(0)
    expect(tokens).toHaveLength(1)
    expect(tokens[0]).toMatchObject({ name: "body/md", kind: "textStyle" })
    expect(tokens[0].value).toContain("lineHeight: 150%")
  })
})
