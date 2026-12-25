/**
 * tokens-false-results.test.js — issue #134: token checks that failed
 * silently (one bad leaf emptied the whole census) or falsely (equal values
 * reported as different).
 *
 * The census half runs `censusTokens` (and `censusTokenLint`, which shares
 * its exclusion) on a temp tokens file; the comparison half runs the pure
 * `runTokensCheck` on hand-built censuses.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { censusTokenLint, censusTokens } from "../src/sources/code.mjs"
import { canonicalCssValue, runTokensCheck } from "../src/modules/tokens.mjs"

const PREFIX = "--acme-"

// ---------------------------------------------------------------------------
// 1. A bad leaf excludes only itself.
// ---------------------------------------------------------------------------

let dir
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "dd-134-"))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function census(doc) {
  const tokensFile = join(dir, "tokens.json")
  writeFileSync(tokensFile, JSON.stringify(doc, null, 2))
  return censusTokens({ paths: { tokensFile } }, { root: dir })
}

const color = $value => ({ $type: "color", $value })
const base = { ok: color("#ff0000"), other: color("#00ff00") }

describe("#134 — a bad alias excludes only its leaf, and the census continues", () => {
  it("excludes a token whose alias reaches an excluded one, with the one it reaches", async () => {
    const result = await census({
      base,
      sys: {
        a: color("{base.missing}"),
        b: color("{sys.a}"),
        c: color("{base.ok}"),
      },
    })
    expect(result.ok).toBe(true)
    expect(result.excluded).toEqual(["sys.a", "sys.b"])
    expect(result.tokens.map(t => t.id)).toEqual([
      "base.ok",
      "base.other",
      "sys.c",
    ])
    expect(result.diagnostics.map(d => [d.code, d.tokenId])).toEqual([
      ["unresolvable-alias", "sys.a"],
      ["alias-to-excluded-token", "sys.b"],
    ])
  })

  it("excludes a token whose bare $extensions.mode value is an unresolvable alias", async () => {
    const result = await census({
      base,
      sys: {
        a: {
          ...color("{base.ok}"),
          $extensions: { mode: { dark: "{base.missing}" } },
        },
        b: {
          ...color("{base.ok}"),
          $extensions: { mode: { dark: "{base.other}" } },
        },
      },
    })
    expect(result.ok).toBe(true)
    expect(result.excluded).toEqual(["sys.a"])
    expect(result.tokens.map(t => t.id)).toContain("sys.b")
    expect(result.diagnostics[0]).toEqual(
      expect.objectContaining({
        code: "unresolvable-alias",
        tokenId: "sys.a",
        mode: "dark",
      }),
    )
  })

  it("excludes a $root token with an unresolvable alias, and keeps its group's other tokens", async () => {
    const result = await census({
      base,
      sys: { color: { $root: color("{base.missing}"), x: color("{base.ok}") } },
    })
    expect(result.ok).toBe(true)
    expect(result.excluded).toEqual(["sys.color"])
    expect(result.tokens.map(t => t.id)).toEqual([
      "base.ok",
      "base.other",
      "sys.color.x",
    ])
  })

  it("keeps a healthy $root token that another token aliases", async () => {
    const result = await census({
      base,
      sys: {
        color: { $root: color("{base.ok}"), x: color("{sys.color.$root}") },
      },
    })
    expect(result.ok).toBe(true)
    expect(result.excluded).toEqual([])
    expect(result.tokens.map(t => t.id)).toEqual(
      expect.arrayContaining(["sys.color", "sys.color.x"]),
    )
  })

  // A `$root` token is a token like any other, so every walk that folds or
  // checks an alias reaches it: a sibling-mode-set alias on one folds exactly
  // as it would on a leaf, in its default value and in a mode override, and
  // an alias AT a `$root` folds too.
  describe("a $root token's alias in sibling mode sets folds like a leaf's", () => {
    const modeSets = group => ({
      sys: {},
      "sys/light": { base: color("#ffffff"), ...group },
      "sys/dark": { base: color("#000000"), ...group },
    })

    it.each([
      [
        "its default value",
        { c: { $root: color("{sys.base}"), x: color("{sys.base}") } },
        ["c", "c.x"],
      ],
      [
        "a mode override",
        {
          c: {
            $root: {
              ...color("#123456"),
              $extensions: { mode: { hc: "{sys.base}" } },
            },
          },
        },
        ["c"],
      ],
      [
        "an alias at a $root",
        {
          c: { $root: color("{sys.base}") },
          d: color("{sys.c.$root}"),
        },
        ["c", "d"],
      ],
    ])("in %s", async (_label, group, ids) => {
      const result = await census(modeSets(group))
      expect(result.ok).toBe(true)
      expect(result.excluded).toEqual([])
      expect(result.diagnostics).toEqual([])
      expect(result.tokens.map(t => t.id)).toEqual(
        expect.arrayContaining(
          ["sys/light", "sys/dark"].flatMap(set =>
            ids.map(id => `${set}.${id}`),
          ),
        ),
      )
    })
  })

  it("excludes a token whose $value is null, and what aliases it", async () => {
    const result = await census({
      base,
      sys: { empty: color(null), b: color("{sys.empty}") },
    })
    expect(result.ok).toBe(true)
    expect(result.excluded).toEqual(["sys.b", "sys.empty"])
    expect(result.tokens.map(t => t.id)).toEqual(["base.ok", "base.other"])
    expect(result.diagnostics.map(d => d.code).sort()).toEqual([
      "alias-to-excluded-token",
      "token-value-missing",
    ])
  })

  it("the lint census excludes the same leaves", async () => {
    const tokensFile = join(dir, "tokens.json")
    writeFileSync(
      tokensFile,
      JSON.stringify({
        base,
        sys: { a: color("{base.missing}"), b: color("{sys.a}") },
      }),
    )
    const result = await censusTokenLint(
      { paths: { tokensFile } },
      { root: dir, rules: { "core/valid-color": "error" } },
    )
    expect(result.ok).toBe(true)
    expect(result.excluded).toEqual(["sys.a", "sys.b"])
  })

  it("a parse error's message carries the parser's first line only", async () => {
    const result = await census({
      base,
      sys: { a: color("{sys.b}"), b: color("{sys.a}") },
    })
    expect(result.ok).toBe(false)
    const [diagnostic] = result.diagnostics
    expect(diagnostic.code).toBe("parse-error")
    expect(diagnostic.message).not.toContain("\n")
    expect(diagnostic.message).toMatch(/could not parse .*tokens\.json: \S/)
  })
})

// ---------------------------------------------------------------------------
// 2–4. A design value against its one code token.
// ---------------------------------------------------------------------------

function designFindings(tokens, entries) {
  return runTokensCheck(
    { ok: true, tokens },
    { ok: true, vars: [] },
    { conventions: { cssVarPrefix: PREFIX } },
    { entries },
  ).filter(f => f.ruleId === "tokens/design-token-mismatch")
}

describe("#134 — design values compare as equal when they are", () => {
  it("compares font families by the first family", () => {
    const token = {
      id: "acme.fontFamily.sans",
      $type: "fontFamily",
      cssValue: '"Acme Sans", system-ui',
    }
    expect(
      designFindings(
        [token],
        [{ name: "fontFamily/sans", value: "Acme Sans" }],
      ),
    ).toEqual([])
    expect(
      designFindings(
        [token],
        [{ name: "fontFamily/sans", value: "Acme Serif" }],
      ).map(f => f.entity),
    ).toEqual(["fontFamily/sans"])
  })

  it("reads a bare number as a length only for a dimension token", () => {
    const lineHeight = {
      id: "acme.lineHeight.body",
      $type: "number",
      cssValue: "1.5",
    }
    const opacity = {
      id: "acme.opacity.half",
      $type: "number",
      cssValue: "0.5",
    }
    expect(
      designFindings([lineHeight], [{ name: "lineHeight/body", value: "24" }]),
    ).toEqual([])
    expect(
      designFindings([opacity], [{ name: "opacity/half", value: "50" }]),
    ).toEqual([])
    const space = { id: "acme.space.md", $type: "dimension", cssValue: "16px" }
    expect(
      designFindings([space], [{ name: "space/md", value: "16" }]),
    ).toEqual([])
    expect(
      designFindings([space], [{ name: "space/md", value: "24" }]).map(
        f => f.entity,
      ),
    ).toEqual(["space/md"])
  })

  it("still compares a bare number on a scale the token or the project fixes", () => {
    const weight = {
      id: "acme.fontWeight.strong",
      $type: "fontWeight",
      cssValue: "700",
    }
    const layer = { id: "acme.zIndex.modal", $type: "number", cssValue: "1000" }
    const opacity = {
      id: "acme.opacity.half",
      $type: "number",
      cssValue: "0.5",
    }
    const findings = (token, name, value, units) =>
      runTokensCheck(
        { ok: true, tokens: [token] },
        { ok: true, vars: [] },
        {
          conventions: { cssVarPrefix: PREFIX },
          design: { provider: "x", options: { units } },
        },
        { entries: [{ name, value }] },
      )
        .filter(f => f.ruleId === "tokens/design-token-mismatch")
        .map(f => f.entity)
    // A weight's scale is fixed by its type: no declaration needed.
    expect(findings(weight, "fontWeight/strong", "700")).toEqual([])
    expect(findings(weight, "fontWeight/strong", "400")).toEqual([
      "fontWeight/strong",
    ])
    expect(
      findings({ ...weight, cssValue: "bold" }, "fontWeight/strong", "700"),
    ).toEqual([])
    // A `number` token compares once the project declares the scale.
    expect(findings(layer, "zIndex/modal", "10")).toEqual([])
    expect(findings(layer, "zIndex/modal", "10", { zIndex: "number" })).toEqual(
      ["zIndex/modal"],
    )
    expect(
      findings(layer, "zIndex/modal", "1000", { zIndex: "number" }),
    ).toEqual([])
    expect(findings(opacity, "opacity/half", "50", { opacity: "%" })).toEqual(
      [],
    )
    expect(findings(opacity, "opacity/half", "40", { opacity: "%" })).toEqual([
      "opacity/half",
    ])
    // A length declaration never makes a ratio comparable.
    expect(findings(opacity, "opacity/half", "24", { opacity: "px" })).toEqual(
      [],
    )
  })

  it("compares a bare weight per mode the same way", () => {
    const tokens = [
      {
        id: "acme/light.fontWeight.body",
        $type: "fontWeight",
        cssValue: "400",
      },
      {
        id: "acme/dark.fontWeight.body",
        $type: "fontWeight",
        cssValue: "300",
      },
    ]
    const perMode = values => [
      { name: "fontWeight/body", value: values.Light, values },
    ]
    expect(
      designFindings(tokens, perMode({ Light: "400", Dark: "300" })),
    ).toEqual([])
    expect(
      designFindings(tokens, perMode({ Light: "400", Dark: "700" })).map(
        f => f.data.mode,
      ),
    ).toEqual(["Dark"])
  })

  it("compares colors within one step (1/255) per channel", () => {
    const token = {
      id: "acme.color.accent",
      $type: "color",
      cssValue: "#9cbfff",
    }
    expect(
      designFindings([token], [{ name: "color/accent", value: "#9CC0FF" }]),
    ).toEqual([])
    expect(
      designFindings([token], [{ name: "color/accent", value: "#9CC1FF" }]).map(
        f => f.entity,
      ),
    ).toEqual(["color/accent"])
  })

  it("compares a text style's line height at the token's precision", () => {
    const token = {
      id: "acme.typography.body",
      $type: "typography",
      value: {
        fontFamily: ["Acme Sans"],
        fontSize: { value: 16, unit: "px" },
        lineHeight: 1.33,
      },
    }
    const style = px => ({
      name: "Typography/body",
      kind: "textStyle",
      value: "Font(…)",
      style: {
        fontFamily: "Acme Sans",
        fontSize: 16,
        lineHeight: { value: px, unit: "PIXELS" },
      },
    })
    // 21.28 / 16 = 1.33; 21.3 / 16 = 1.33125, which is 1.33 at two places.
    expect(designFindings([token], [style(21.3)])).toEqual([])
    // 22 / 16 = 1.375, which is 1.38.
    const [finding] = designFindings([token], [style(22)])
    expect(finding.data.fields).toEqual([
      { field: "lineHeight", design: 1.375, code: 1.33 },
    ])
  })
})

// ---------------------------------------------------------------------------
// 5. An emitted value against its token.
// ---------------------------------------------------------------------------

function emittedFindings(token, value) {
  const name = `${PREFIX}x`
  return runTokensCheck(
    { ok: true, tokens: [{ id: "acme.x", ...token }] },
    {
      ok: true,
      vars: [
        {
          name,
          declarations: [{ file: "theme/t.css", line: 1 }],
          usages: [{ file: "ui/x.css", line: 1 }],
        },
      ],
      emitted: [{ name, value, file: "theme/t.css", selector: ":root" }],
      missingStyleRoots: [],
    },
    { conventions: { cssVarPrefix: PREFIX }, paths: { styleRoots: ["theme"] } },
  ).filter(f => f.ruleId === "tokens/emitted-value-mismatch")
}

describe("#134 — CSS-equal colors, times and weights compare equal", () => {
  it.each([
    ["color", "#f00", "red"],
    ["color", "#663399", "rebeccapurple"],
    ["color", "#ff0000", "rgb(255 0 0)"],
    ["color", "1px solid #f00", "1px solid red"],
    ["duration", "150ms", ".15s"],
    ["duration", "0.5s", "500ms"],
    [
      "cubicBezier",
      "cubic-bezier(.4, 0, .2, 1)",
      "cubic-bezier(0.4, 0, 0.2, 1)",
    ],
    ["fontWeight", "700", "bold"],
    ["fontWeight", "400", "normal"],
    ["number", "0.50", "0.5"],
  ])("%s: token %s and emitted %s agree", ($type, cssValue, value) => {
    expect(emittedFindings({ $type, cssValue }, value)).toEqual([])
  })

  it.each([
    ["color", "#f00", "blue"],
    ["duration", "150ms", ".2s"],
    ["fontWeight", "700", "normal"],
  ])("%s: token %s and emitted %s still differ", ($type, cssValue, value) => {
    expect(emittedFindings({ $type, cssValue }, value)).toHaveLength(1)
  })

  it("reads a weight keyword as a number only for a fontWeight token", () => {
    expect(canonicalCssValue("bold")).toBe("bold")
  })
})
