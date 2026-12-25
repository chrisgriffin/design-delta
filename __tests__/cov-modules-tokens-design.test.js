/**
 * cov-modules-tokens-design.test.js — `src/modules/tokens.mjs`'s design side:
 * declared units, per-mode comparison, `ignoreVariables`, collection
 * prefixes and the value-coverage fallbacks, driven through `runTokensCheck`
 * and `candidateTokenIds` with in-memory fixtures.
 */

import { candidateTokenIds, runTokensCheck } from "../src/modules/tokens.mjs"

const PREFIX = "--acme-"

const config = (options = {}, extra = {}) => ({
  conventions: { cssVarPrefix: PREFIX },
  design: { options },
  ...extra,
})

function run(tokens, entries, cfg = config(), report = {}) {
  return runTokensCheck(
    { ok: true, tokens },
    { ok: true, vars: [] },
    cfg,
    { entries },
    report,
  ).filter(f => f.side === "design")
}

const rulesOf = findings => findings.map(f => f.ruleId)

describe("candidateTokenIds — a name with no segments", () => {
  it("returns no candidate for a name made only of separators", () => {
    expect(candidateTokenIds("/", "1", [{ id: "acme.x" }])).toEqual([])
  })
})

describe("declared units (`design.options.units`)", () => {
  it("em: a bare design number compares against an em code value", () => {
    const tokens = [{ id: "acme.lh", cssValue: "1.5em" }]
    const cfg = config({ units: { lh: "em" } })
    expect(run(tokens, [{ name: "lh", value: "1.5" }], cfg)).toEqual([])
    expect(rulesOf(run(tokens, [{ name: "lh", value: "2" }], cfg))).toEqual([
      "tokens/design-token-mismatch",
    ])
  })

  it("rem: a bare design number is read at the 16px root", () => {
    const tokens = [{ id: "acme.gap", cssValue: "16px" }]
    const cfg = config({ units: { gap: "rem" } })
    expect(run(tokens, [{ name: "gap", value: "1" }], cfg)).toEqual([])
    expect(rulesOf(run(tokens, [{ name: "gap", value: "2" }], cfg))).toEqual([
      "tokens/design-token-mismatch",
    ])
  })

  it("s: a bare design number is a duration in seconds", () => {
    const tokens = [{ id: "acme.fade", cssValue: "200ms" }]
    const cfg = config({ units: { fade: "s" } })
    expect(run(tokens, [{ name: "fade", value: "0.2" }], cfg)).toEqual([])
    expect(rulesOf(run(tokens, [{ name: "fade", value: "0.3" }], cfg))).toEqual(
      ["tokens/design-token-mismatch"],
    )
  })

  it("number, against a token that is not a number type: never a verdict, only coverage", () => {
    const tokens = [{ id: "acme.z", cssValue: "10" }]
    const cfg = config({ units: { z: "number" } })
    expect(run(tokens, [{ name: "z", value: "10" }], cfg)).toEqual([])
    expect(rulesOf(run(tokens, [{ name: "z", value: "5" }], cfg))).toEqual([
      "tokens/design-value-untracked",
    ])
  })
})

describe("values with no comparable form fall through to value coverage", () => {
  it("a percentage design value is never a mismatch: covered when code carries it, untracked when not", () => {
    expect(
      run([{ id: "acme.op", cssValue: "50%" }], [{ name: "op", value: "50%" }]),
    ).toEqual([])
    expect(
      rulesOf(
        run(
          [{ id: "acme.op", cssValue: "40%" }],
          [{ name: "op", value: "50%" }],
        ),
      ),
    ).toEqual(["tokens/design-value-untracked"])
  })

  it("an empty code value has no form to compare", () => {
    const findings = run(
      [{ id: "acme.inset.md", cssValue: "" }],
      [{ name: "inset/md", value: "16" }],
    )
    expect(rulesOf(findings)).toEqual(["tokens/design-value-untracked"])
  })
})

describe("per-mode comparison", () => {
  const light = (id, cssValue) => ({ id: `acme/light.${id}`, cssValue })
  const dark = (id, cssValue) => ({ id: `acme/dark.${id}`, cssValue })

  it("a null or blank mode value is not compared; the folded value decides, naming every mode's value", () => {
    const tokens = [light("color.fg", "#000000"), dark("color.fg", "#ffffff")]
    const values = { light: null, dark: "  " }
    expect(
      run(tokens, [{ name: "color/fg", value: "#000000", values }]),
    ).toEqual([])
    const [finding, ...rest] = run(tokens, [
      { name: "color/fg", value: "#123456", values },
    ])
    expect(rest).toEqual([])
    expect(finding.ruleId).toBe("tokens/design-token-mismatch")
    expect(finding.message).toContain(
      `does not match the token's values "#ffffff", "#000000"`,
    )
  })

  it("a mode whose kinds differ, or whose code token has no CSS value, is skipped", () => {
    const tokens = [
      light("space.md", "16px"),
      { id: "acme/dark.space.md" }, // no cssValue
    ]
    const values = { light: "#ffffff", dark: "16" }
    expect(run(tokens, [{ name: "space/md", value: "16", values }])).toEqual([])
  })

  it("a mode one set head declares twice is compared on the first token only", () => {
    const tokens = [
      { id: "acme/Light.color.fg", cssValue: "#000000" },
      { id: "acme/light.color.fg", cssValue: "#ff0000" },
    ]
    expect(
      run(tokens, [
        { name: "color/fg", value: "#000000", values: { light: "#000000" } },
      ]),
    ).toEqual([])
  })

  it("several design-only modes are each reported, in folded-name order", () => {
    const findings = run(
      [light("color.fg", "#000000")],
      [
        {
          name: "color/fg",
          value: "#000000",
          values: { light: "#000000", dim: "#111111", dark: "#222222" },
        },
      ],
    )
    expect(rulesOf(findings)).toEqual([
      "tokens/design-mode-missing",
      "tokens/design-mode-missing",
    ])
    expect(findings.map(f => f.data.mode).sort()).toEqual(["dark", "dim"])
    expect(findings.every(f => f.data.missingOn === "code")).toBe(true)
  })

  it("a per-mode tokenMap entry with no shared mode name stays silent and counts as matched", () => {
    const report = {}
    const findings = run(
      [{ id: "acme.layout.sm.gutter", cssValue: "16px" }],
      [{ name: "space/gutter", value: "99" }],
      config({
        tokenMap: { "space/gutter": { sm: "acme.layout.sm.gutter" } },
      }),
      report,
    )
    expect(findings).toEqual([])
    expect(report.tokenParity.matched).toBe(1)
  })
})

describe("ignoreVariables, quoting and collections", () => {
  it("a plain pattern ignores by substring; an invalid regex ignores nothing", () => {
    const findings = run(
      [],
      [
        { name: "legacy/x", value: "#abcdef" },
        { name: "a(b", value: "#abcdef" },
      ],
      config({ ignoreVariables: ["legacy", "/(/"] }),
    )
    expect(findings.map(f => [f.ruleId, f.entity])).toEqual([
      ["tokens/design-value-untracked", "a(b"],
    ])
  })

  it("a single-quoted design value is unquoted before it is matched by value", () => {
    const [finding] = run(
      [{ id: "acme.font.brand", cssValue: "comic" }],
      [{ name: "font/other", value: "'Comic'" }],
    )
    expect(finding.ruleId).toBe("tokens/design-token-unmatched")
    expect(finding.data.sameValue).toEqual(["acme.font.brand"])
  })

  it("a collection prefix whose path is no token falls back to name matching", () => {
    const report = {}
    const findings = run(
      [{ id: "acme.theme.color.fg", cssValue: "#000000" }],
      [{ name: "color/fg", collection: "Brand", value: "#000000" }],
      config(
        {},
        {
          tokenMapping: {
            collections: { brand: { collection: "Brand", prefix: "acme" } },
          },
        },
      ),
      report,
    )
    expect(findings).toEqual([])
    expect(report.tokenParity.matched).toBe(1)
  })

  it("a null collections block maps nothing", () => {
    const report = {}
    const findings = run(
      [{ id: "acme.color.fg", cssValue: "#000000" }],
      [{ name: "color/fg", value: "#000001" }],
      config({}, { tokenMapping: { collections: null } }),
      report,
    )
    expect(findings).toEqual([])
    expect(report.tokenParity.matched).toBe(1)
  })
})

describe("absent censuses", () => {
  it("no config, no token census and no var census report nothing", () => {
    expect(runTokensCheck(undefined, undefined)).toEqual([])
  })

  it("a design census with no entries yields zero parity", () => {
    const report = {}
    expect(runTokensCheck({}, {}, config(), {}, report)).toEqual([])
    expect(report.tokenParity).toEqual({
      matched: 0,
      mismatched: 0,
      ambiguous: 0,
      designOnly: 0,
      codeOnly: 0,
    })
  })
})
