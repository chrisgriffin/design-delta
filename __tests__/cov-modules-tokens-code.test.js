/**
 * cov-modules-tokens-code.test.js — `src/modules/tokens.mjs`'s code side:
 * candidate names, excluded tokens, composite wording of the unreferenced
 * rules, and the emitted-value comparison, driven through `runTokensCheck`
 * and `candidateVarNames` with in-memory fixtures.
 */

import { candidateVarNames, runTokensCheck } from "../src/modules/tokens.mjs"

const PREFIX = "--acme-"
const config = (extra = {}) => ({
  conventions: { cssVarPrefix: PREFIX },
  ...extra,
})
const withRoots = () => config({ paths: { styleRoots: ["tokens/css"] } })
const declared = name => ({
  name,
  declarations: [{ file: "tokens/css/t.css", line: 1 }],
  usages: [],
})
const ruleOf = (findings, ruleId) => findings.filter(f => f.ruleId === ruleId)

describe("candidateVarNames — no token", () => {
  it("derives the one name `undefined` stringifies to, with nothing to expand", () => {
    expect(candidateVarNames(undefined, PREFIX)).toEqual(["--acme-undefined"])
  })
})

describe("excluded tokens", () => {
  it("an excluded id that folds to nothing is skipped; one shared with a token adds to it", () => {
    const findings = runTokensCheck(
      {
        ok: true,
        tokens: [{ id: "acme.color.fg" }],
        excluded: ["acme", "acme.color.fg"],
      },
      { ok: true, vars: [declared("--acme-color-fg")] },
      config(),
    )
    expect(findings.map(f => f.ruleId)).toEqual(["tokens/token-unreferenced"])
  })
})

describe("styleRoots", () => {
  it("a null styleRoots reads as none: unreferenced, never unemitted", () => {
    const findings = runTokensCheck(
      { ok: true, tokens: [{ id: "acme.color.gone" }] },
      { ok: true, vars: [] },
      config({ paths: { styleRoots: null } }),
    )
    expect(findings.map(f => f.ruleId)).toEqual(["tokens/token-unreferenced"])
  })
})

describe("composite wording", () => {
  const composite = id => ({
    id,
    $type: "typography",
    value: { fontSize: "16px" },
  })

  it("an unreferenced component composite names its sub-properties", () => {
    const [finding] = runTokensCheck(
      { ok: true, tokens: [composite("component.card.text")] },
      { ok: true, vars: [] },
      config(),
    )
    expect(finding.ruleId).toBe("tokens/component-token-unreferenced")
    expect(finding.message).toBe(
      `nothing references component token "component.card.text" — no component uses "--acme-component-card-text" or any of its sub-properties, and no other token aliases it`,
    )
  })

  it("an unemitted composite names its sub-properties", () => {
    const [finding] = runTokensCheck(
      { ok: true, tokens: [composite("acme.type.body")] },
      { ok: true, vars: [], missingStyleRoots: [] },
      withRoots(),
    )
    expect(finding.ruleId).toBe("tokens/token-unemitted")
    expect(finding.message).toBe(
      `nothing emits token "acme.type.body" — neither "--acme-type-body" nor any of its sub-properties is declared in the scanned code, no component uses them, and no other token aliases it`,
    )
  })
})

describe("emitted-value-mismatch", () => {
  const emittedAt = (name, value) => ({
    name,
    value,
    file: "tokens/css/t.css",
    selector: ":root",
  })
  const runEmitted = (tokens, emitted) =>
    runTokensCheck(
      { ok: true, tokens },
      {
        ok: true,
        vars: tokens.map(t => ({
          ...declared(`--acme-${t.id.split(".").slice(1).join("-")}`),
          usages: [{ file: "c.css", line: 1 }],
        })),
        emitted,
      },
      withRoots(),
    )

  it("a token that folds to no var is not compared", () => {
    const findings = runTokensCheck(
      { ok: true, tokens: [{ id: "acme", cssValue: "1px" }] },
      { ok: true, vars: [], emitted: [emittedAt("--acme-", "2px")] },
      withRoots(),
    )
    expect(findings).toEqual([])
  })

  it("several mode tokens behind one var are all named", () => {
    const findings = runEmitted(
      [
        { id: "acme/light.color.fg", cssValue: "#000000" },
        { id: "acme/dark.color.fg", cssValue: "#ffffff" },
      ],
      [emittedAt("--acme-color-fg", "#ff0000")],
    )
    const [finding] = ruleOf(findings, "tokens/emitted-value-mismatch")
    expect(finding.data.tokens).toEqual([
      "acme/dark.color.fg",
      "acme/light.color.fg",
    ])
    expect(finding.message).toContain(
      `tokens "acme/dark.color.fg" and "acme/light.color.fg" say`,
    )
  })

  it("a var() chain expands to its first 32 alternates only", () => {
    const hex = i => `#0000${i.toString(16).padStart(2, "0")}`
    const alternates = Array.from({ length: 40 }, (_, i) =>
      emittedAt("--alt", hex(i + 1)),
    )
    const within = runEmitted(
      [{ id: "acme.color.x", cssValue: hex(5) }],
      [emittedAt("--acme-color-x", "var(--alt)"), ...alternates],
    )
    expect(ruleOf(within, "tokens/emitted-value-mismatch")).toEqual([])
    const beyond = runEmitted(
      [{ id: "acme.color.x", cssValue: hex(40) }],
      [emittedAt("--acme-color-x", "var(--alt)"), ...alternates],
    )
    expect(
      ruleOf(beyond, "tokens/emitted-value-mismatch").map(f => f.entity),
    ).toEqual(["--acme-color-x"])
  })
})
