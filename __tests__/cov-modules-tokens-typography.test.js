/**
 * cov-modules-tokens-typography.test.js — `src/modules/tokens.mjs`'s
 * canonical typography comparison (issue #380 part 2), driven through
 * `runTokensCheck` with every unit spelling the code side may author and
 * every shape the design side may send. Pure, in-memory fixtures.
 */

import { runTokensCheck } from "../src/modules/tokens.mjs"

const PREFIX = "--acme-"
const ID = "acme.typography.body"

const config = () => ({ conventions: { cssVarPrefix: PREFIX } })
const typography = value => ({ id: ID, $type: "typography", value })
const textStyle = style => ({
  name: "typography/body",
  kind: "textStyle",
  value: "Font(…)",
  style,
})

function run(tokenValue, style) {
  const tokens =
    tokenValue === undefined
      ? [{ id: ID, $type: "typography" }]
      : [typography(tokenValue)]
  return runTokensCheck(
    { ok: true, tokens },
    { ok: true, vars: [] },
    config(),
    { entries: [textStyle(style)] },
  ).filter(f => f.side === "design")
}

const fieldsOf = findings => {
  expect(findings.map(f => f.ruleId)).toEqual(["tokens/design-token-mismatch"])
  return findings[0].data.fields
}

describe("typography — code-side unit spellings all reduce to the canonical form", () => {
  const code = {
    fontFamily: "Inter, sans-serif",
    fontWeight: "600", // a numeric STRING weight
    fontSize: { value: 2, unit: "rem" }, // 32px
    lineHeight: "1.5em", // 48px on a 32px font = 1.5
    letterSpacing: "0.8px", // 0.8 / 32 = 0.025em
  }
  const design = {
    fontFamily: "Inter",
    fontStyle: "SemiBold",
    fontSize: 32,
    lineHeight: { value: 150, unit: "PERCENT" },
    letterSpacing: { value: 2.5, unit: "PERCENT" },
  }

  it("rem object size, em-string line height, px-string spacing and a string weight agree", () => {
    expect(run(code, design)).toEqual([])
  })

  it("still compares every field: a different size is the one field reported", () => {
    expect(fieldsOf(run(code, { ...design, fontSize: 30 }))).toEqual([
      { field: "fontSize", design: 30, code: 32 },
    ])
  })

  it("a plain number size, a unitless dimension object and a bare-number spacing agree", () => {
    const findings = run(
      {
        fontSize: 16,
        lineHeight: { value: 24 }, // no unit reads as px
        letterSpacing: 0.8, // px, divided by the 16px size
      },
      {
        fontSize: 16,
        lineHeight: { value: 24, unit: "PIXELS" },
        letterSpacing: { value: 5, unit: "PERCENT" },
      },
    )
    expect(findings).toEqual([])
  })

  it("a rem-string size and an em-object line height agree; a pt spacing is never compared", () => {
    const value = {
      fontSize: "2rem",
      lineHeight: { value: 1.25, unit: "em" },
      letterSpacing: { value: 1, unit: "pt" },
    }
    const style = {
      fontSize: 32,
      lineHeight: { value: 125, unit: "PERCENT" },
      letterSpacing: { value: 10, unit: "PERCENT" },
    }
    expect(run(value, style)).toEqual([])
    expect(fieldsOf(run(value, { ...style, fontSize: 31 }))).toEqual([
      { field: "fontSize", design: 31, code: 32 },
    ])
  })
})

describe("typography — a field the code side cannot express is left out", () => {
  it("an em size has no font size to resolve against, so size, line height and spacing drop out", () => {
    const value = {
      fontWeight: 700,
      fontSize: { value: 1, unit: "em" },
      lineHeight: "24px",
      letterSpacing: "1px",
    }
    const style = {
      fontStyle: "Bold",
      fontSize: 99,
      lineHeight: { value: 200, unit: "PERCENT" },
      letterSpacing: { value: 50, unit: "PERCENT" },
    }
    expect(run(value, style)).toEqual([])
    expect(fieldsOf(run(value, { ...style, fontStyle: "Regular" }))).toEqual([
      { field: "fontWeight", design: 400, code: 700 },
    ])
  })

  it("an em-string size drops out the same way", () => {
    const value = { fontWeight: 400, fontSize: "2em" }
    expect(run(value, { fontStyle: "Regular", fontSize: 32 })).toEqual([])
    expect(fieldsOf(run(value, { fontStyle: "Bold", fontSize: 32 }))).toEqual([
      { field: "fontWeight", design: 700, code: 400 },
    ])
  })

  it("an unparseable size drops out, and an integer line height still compares at one decimal", () => {
    const value = { fontSize: "large", lineHeight: 1 }
    // 104% rounds to 1.0 at the code side's one decimal: the same ratio.
    expect(
      run(value, { fontSize: 99, lineHeight: { value: 104, unit: "PERCENT" } }),
    ).toEqual([])
    expect(
      fieldsOf(
        run(value, {
          fontSize: 99,
          lineHeight: { value: 140, unit: "PERCENT" },
        }),
      ),
    ).toEqual([{ field: "lineHeight", design: 1.4, code: 1 }])
  })

  it("a keyword line height and spacing (`normal`) are never compared", () => {
    const value = {
      fontSize: 16,
      lineHeight: "normal",
      letterSpacing: "normal",
    }
    const style = {
      fontSize: 16,
      lineHeight: { value: 150, unit: "PERCENT" },
      letterSpacing: { value: 5, unit: "PERCENT" },
    }
    expect(run(value, style)).toEqual([])
    expect(fieldsOf(run(value, { ...style, fontSize: 18 }))).toEqual([
      { field: "fontSize", design: 18, code: 16 },
    ])
  })

  it("an empty family list folds to the empty family, which differs from any named one", () => {
    expect(fieldsOf(run({ fontFamily: [] }, { fontFamily: "Inter" }))).toEqual([
      { field: "fontFamily", design: "inter", code: "" },
    ])
  })
})

describe("typography — nothing comparable falls through to value coverage", () => {
  const untracked = ["tokens/design-value-untracked"]

  it("a typography token with no value", () => {
    const findings = run(undefined, { fontFamily: "Inter", fontSize: 16 })
    expect(findings.map(f => f.ruleId)).toEqual(untracked)
  })

  it("a style that is not an object", () => {
    const findings = run({ fontFamily: "Inter" }, "bold")
    expect(findings.map(f => f.ruleId)).toEqual(untracked)
  })

  it("a style with no field the token also carries", () => {
    const findings = run({ fontFamily: "Inter", fontSize: 16 }, {})
    expect(findings.map(f => f.ruleId)).toEqual(untracked)
  })
})
