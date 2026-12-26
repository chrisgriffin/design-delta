/**
 * token-modes.test.js — a token that holds a value per mode (#255), from the
 * two real sources to the report: `tokens.json` through `@terrazzo/parser` on
 * the code side, `figma_get_variables` through `ingest` on the design side.
 * The comparison on its own is `modules-tokens.test.js`.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { censusTokens } from "../src/sources/code.mjs"
import {
  censusTokensFromRaw,
  indexTokens,
} from "../src/providers/figma/normalize.mjs"
import { runMain, withSyntheticProject } from "./helpers/cli-capture.mjs"

const RULES = ["tokens/design-token-mismatch", "tokens/design-mode-missing"]

const px = value => ({ $type: "dimension", $value: { value, unit: "px" } })
const color = (...components) => ({
  $type: "color",
  $value: { colorSpace: "srgb", components },
})
const moded = ($type, $value, mode) => ({
  $type,
  $value,
  $extensions: { mode },
})

// The issue's first case; `xl` is what its second mode aliases.
const gutterTokens = xl => ({
  spacing: { 16: px(16), 48: px(48) },
  layout: {
    gutter: moded("dimension", "{spacing.16}", { xs: "{spacing.16}", xl }),
  },
})

// The issue's second case.
const COLOR_TOKENS = {
  color: {
    black: color(0, 0, 0),
    white: color(1, 1, 1),
    border: {
      default: moded("color", "{color.black}", {
        dark: "{color.black}",
        light: "{color.white}",
      }),
    },
    "focus-ring": moded("color", "{color.border.default}", {
      dark: "{color.border.default}",
      light: "{color.border.default}",
    }),
  },
}

const alias = id => ({ type: "VARIABLE_ALIAS", id })
const BLACK = { r: 0, g: 0, b: 0, a: 1 }
const WHITE = { r: 1, g: 1, b: 1, a: 1 }
const THEME = {
  id: "C:theme",
  name: "theme",
  defaultModeId: "1:0",
  modes: [
    { modeId: "1:0", name: "dark" },
    { modeId: "1:1", name: "light" },
  ],
}

function variable(id, name, valuesByMode, extra = {}) {
  return {
    id,
    key: `key-${id}`,
    name,
    resolvedType: "COLOR",
    valuesByMode,
    variableCollectionId: THEME.id,
    ...extra,
  }
}

const payloadOf = (variables, variableCollections = [THEME]) => ({
  data: { variables, variableCollections },
})

const BORDER = variable("V:border", "color/border/default", {
  "1:0": BLACK,
  "1:1": WHITE,
})
// What the design tool answers for an alias: the target's default mode, for
// every mode of the variable.
const TOOL_ANSWER = {
  resolvedValuesByMode: {
    dark: { value: "#000000" },
    light: { value: "#000000" },
  },
}
const FOCUS = variable(
  "V:focus",
  "color/focus-ring",
  { "1:0": alias("V:border"), "1:1": alias("V:border") },
  TOOL_ANSWER,
)

async function auditTokens(tokens, designTokens) {
  return withSyntheticProject(
    async project => {
      writeFileSync(project.paths.tokensFile, JSON.stringify(tokens))
      writeFileSync(
        project.paths.designTokensFile,
        JSON.stringify({ tokens: designTokens }),
      )
      const { stdout } = await runMain([
        "audit",
        "--tokens",
        "--json",
        "--config",
        project.configPath,
      ])
      return JSON.parse(stdout).findings.filter(f => RULES.includes(f.ruleId))
    },
    { design: { provider: "figma" } },
  )
}

async function census(doc, config) {
  const root = mkdtempSync(join(tmpdir(), "dd-token-modes-"))
  try {
    writeFileSync(join(root, "tokens.json"), JSON.stringify(doc))
    const result = await censusTokens(
      { paths: { tokensFile: "tokens.json" }, ...config },
      { root },
    )
    expect(result.ok).toBe(true)
    return result
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

// `{id: {mode: css}}` for every token that has modes, from a real parse.
async function censusModes(doc, config) {
  const { tokens } = await census(doc, config)
  return Object.fromEntries(
    tokens
      .filter(token => token.modeCssValues)
      .map(token => [token.id, token.modeCssValues]),
  )
}

const censusFigma = (payload, others = []) =>
  censusTokensFromRaw(payload, {
    tool: "figma_get_variables",
    index: indexTokens([payload, ...others].map(p => ({ payload: p }))),
  }).tokens
const valuesOf = (tokens, name) =>
  tokens.find(token => token.name === name).values

describe("audit — a token with a value per mode (#255)", () => {
  const GUTTER = {
    name: "layout/gutter",
    kind: "variable",
    value: "48",
    resolvedType: "FLOAT",
    values: { xs: 16, xl: 48 },
    collection: "scale",
  }

  it("a variable that agrees in both modes is not a mismatch", async () => {
    expect(await auditTokens(gutterTokens("{spacing.48}"), [GUTTER])).toEqual(
      [],
    )
  })

  it("a wrong value in one mode is one mismatch, naming that mode", async () => {
    const findings = await auditTokens(gutterTokens("{spacing.16}"), [GUTTER])
    expect(findings.map(f => [f.ruleId, f.severity, f.data.mode])).toEqual([
      ["tokens/design-token-mismatch", "error", "xl"],
    ])
    expect(findings[0].message).toContain('token "layout.gutter"')
  })

  it("an alias to a themed token agrees in every mode, on both sides", async () => {
    const design = censusFigma(payloadOf([BORDER, FOCUS]))
    expect(await auditTokens(COLOR_TOKENS, design)).toEqual([])
  })
})

describe("censusTokens — an alias resolves in its own mode (#255)", () => {
  it("reads the target's value in that mode, not its base value", async () => {
    const modes = await censusModes(COLOR_TOKENS)
    expect(modes["color.focus-ring"]).toEqual({ dark: "#000", light: "#fff" })
  })

  it("carries the mode through a chain, past a token that lacks it", async () => {
    const { color: colors } = COLOR_TOKENS
    const modes = await censusModes({
      color: {
        ...colors,
        plain: { $type: "color", $value: "{color.focus-ring}" },
        outline: moded("color", "{color.black}", {
          light: "{color.plain}",
          contrast: "{color.border.default}",
        }),
      },
    })
    // `contrast` is a mode `color.border.default` lacks: its base value.
    expect(modes["color.outline"]).toEqual({ light: "#fff", contrast: "#000" })
  })

  it("resolves a composite's aliased member in the mode too", async () => {
    const shadow = {
      color: "{color.border.default}",
      offsetX: { value: 0, unit: "px" },
      offsetY: { value: 1, unit: "px" },
      blur: { value: 2, unit: "px" },
      spread: { value: 0, unit: "px" },
    }
    const modes = await censusModes({
      ...COLOR_TOKENS,
      shadow: {
        card: moded("shadow", shadow, { dark: shadow, light: shadow }),
      },
    })
    expect(modes["shadow.card"].dark).toMatch(/#000$/)
    expect(modes["shadow.card"].light).toMatch(/#fff$/)
  })
})

describe("censusTokens — the opacity extension in a mode (#255)", () => {
  const OPACITY = {
    conventions: { opacityExtension: "acme.opacity", opacityScale: 100 },
  }
  const number = $value => ({ $type: "number", $value })
  const withOpacity = (opacity, mode) => ({
    ...moded("color", "{color.border.default}", mode),
    $extensions: { mode, "acme.opacity": opacity },
  })
  const both = target => ({ dark: target, light: target })
  const docWith = half => ({
    color: {
      ...COLOR_TOKENS.color,
      scrim: withOpacity("{opacity.half}", both("{color.border.default}")),
      overlay: moded("color", "{color.scrim}", both("{color.scrim}")),
    },
    opacity: { half },
  })

  it("an alias to a color with an opacity keeps it, in each mode", async () => {
    const modes = await censusModes(docWith(number(50)), OPACITY)
    const expected = { dark: "#00000080", light: "#ffffff80" }
    expect(modes["color.scrim"]).toEqual(expected)
    expect(modes["color.overlay"]).toEqual(expected)
  })

  it("an alias with its own opacity multiplies it into its target's, at any depth", async () => {
    const doc = docWith(number(50))
    const over = target => ({
      ...withOpacity("{opacity.half}", both(target)),
      $value: target,
    })
    doc.color.veil = over("{color.scrim}")
    doc.color.shade = over("{color.overlay}")
    const { tokens } = await census(doc, OPACITY)
    for (const id of ["color.veil", "color.shade"]) {
      const token = tokens.find(entry => entry.id === id)
      expect(token.cssValue).toBe("#00000040")
      expect(token.value.alpha).toBe(0.25)
      expect(token.modeCssValues).toEqual({
        dark: "#00000040",
        light: "#ffffff40",
      })
    }
  })

  it("reads the opacity token in each mode, else at its base value", async () => {
    const half = moded("number", 50, { light: 80 })
    const modes = await censusModes(docWith(half), OPACITY)
    const expected = { dark: "#00000080", light: "#fffc" }
    expect(modes["color.scrim"]).toEqual(expected)
    expect(modes["color.overlay"]).toEqual(expected)
  })

  it("an opacity that cannot be read in one mode is reported for that mode", async () => {
    const half = moded("number", 50, { light: 900 })
    const { tokens, diagnostics } = await census(docWith(half), OPACITY)
    const scrim = tokens.find(token => token.id === "color.scrim")
    expect(scrim.modeCssValues).toEqual({ dark: "#00000080", light: "#fff" })
    expect(diagnostics.map(d => [d.code, d.tokenId, d.message])).toEqual([
      [
        "opacity-extension-unresolved",
        "color.scrim",
        expect.stringMatching(/in mode "light" resolves to 900/),
      ],
    ])
  })
})

describe("censusTokensFromRaw — an alias resolves in its own mode (#255)", () => {
  it("reads the target in that mode, over the tool's default-mode answer", () => {
    const tokens = censusFigma(payloadOf([BORDER, FOCUS]))
    expect(valuesOf(tokens, "color/focus-ring")).toEqual({
      dark: "#000000",
      light: "#FFFFFF",
    })
  })

  it("matches the mode by name into another collection, else its default mode", () => {
    const component = {
      id: "C:component",
      name: "component",
      defaultModeId: "2:0",
      modes: [
        { modeId: "2:0", name: "Light" },
        { modeId: "2:1", name: "Contrast" },
      ],
    }
    const ring = variable(
      "V:ring",
      "button/ring",
      { "2:0": alias("V:focus"), "2:1": alias("V:focus") },
      { variableCollectionId: component.id },
    )
    const tokens = censusFigma(
      payloadOf([BORDER, FOCUS, ring], [THEME, component]),
    )
    expect(valuesOf(tokens, "button/ring")).toEqual({
      Light: "#FFFFFF",
      Contrast: "#000000",
    })
  })

  it("keeps the mode into another gathered file", () => {
    const library = payloadOf([BORDER])
    const target = alias("VariableID:key-V:border/1:1")
    const focus = { ...FOCUS, valuesByMode: { "1:0": target, "1:1": target } }
    const tokens = censusFigma(payloadOf([focus]), [library])
    expect(valuesOf(tokens, "color/focus-ring")).toEqual({
      dark: "#000000",
      light: "#FFFFFF",
    })
  })

  it("applies a bound opacity to the color in that mode, directly or through an alias", () => {
    const pair = { color: alias("V:border"), opacity: 50 }
    const scrim = variable("V:scrim", "bg/scrim", { "1:0": pair, "1:1": pair })
    const overlay = variable("V:overlay", "bg/overlay", {
      "1:0": alias("V:scrim"),
      "1:1": alias("V:scrim"),
    })
    const tokens = censusFigma(payloadOf([BORDER, scrim, overlay]))
    const expected = { dark: "#00000080", light: "#FFFFFF80" }
    expect(valuesOf(tokens, "bg/scrim")).toEqual(expected)
    expect(valuesOf(tokens, "bg/overlay")).toEqual(expected)
  })

  it("takes the tool's answer only for a target no gathered file carries", () => {
    const missing = { "1:0": alias("V:gone"), "1:1": alias("V:gone") }
    const tokens = censusFigma(payloadOf([{ ...FOCUS, valuesByMode: missing }]))
    expect(valuesOf(tokens, "color/focus-ring")).toEqual({
      dark: "#000000",
      light: "#000000",
    })
  })

  it("never writes the tool's default-mode answer for a mode it could not follow", () => {
    // `light` of the border is an alias, or a color pair, nothing gathered
    // resolves; the tool answers with the border's dark value.
    for (const unresolvable of [
      alias("V:gone"),
      { color: alias("V:gone"), opacity: 50 },
    ]) {
      const border = {
        ...BORDER,
        valuesByMode: { "1:0": BLACK, "1:1": unresolvable },
      }
      const tokens = censusFigma(payloadOf([border, FOCUS]))
      expect(valuesOf(tokens, "color/focus-ring")).toEqual({
        dark: "#000000",
        light: { alias: "V:border" },
      })
    }
  })

  it("names the default mode, and falls back to a mode's id when its name is not text", () => {
    const odd = {
      ...THEME,
      defaultModeId: "1:1",
      modes: [{ modeId: "1:0", name: 1 }, THEME.modes[1]],
    }
    const focus = censusFigma(payloadOf([BORDER, FOCUS], [odd])).find(
      token => token.name === "color/focus-ring",
    )
    expect(focus).toMatchObject({
      value: "#FFFFFF",
      defaultMode: "light",
      values: { "1:0": "#000000", light: "#FFFFFF" },
    })
  })

  it("an alias between variables whose collection was not gathered still keeps the mode", () => {
    const tokens = censusFigma(payloadOf([BORDER, FOCUS], []))
    expect(valuesOf(tokens, "color/focus-ring")).toEqual({
      "1:0": "#000000",
      "1:1": "#FFFFFF",
    })
  })
})
