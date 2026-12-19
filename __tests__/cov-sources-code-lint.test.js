/**
 * cov-sources-code-lint.test.js — the delegated token lint's defaults and its
 * failure path, through real files and the real parser.
 */

import { sep } from "node:path"

import { censusTokenLint } from "../src/sources/code.mjs"
import { makeTempRoot, removeTempRoot } from "./helpers/temp-dir.mjs"

const ONE_COLOR = JSON.stringify({ a: { $type: "color", $value: "#ffffff" } })

let root
beforeAll(() => {
  root = makeTempRoot("dd-cov-lint-", { "tokens.json": ONE_COLOR })
})
afterAll(() => removeTempRoot(root))

const config = { paths: { tokensFile: "tokens.json" } }

describe("censusTokenLint", () => {
  it("delegates nothing with no options", async () => {
    expect(await censusTokenLint(config)).toEqual({
      ok: true,
      violations: [],
      diagnostics: [],
      delegated: false,
    })
  })

  it("reports a rule configuration the parser rejects", async () => {
    const result = await censusTokenLint(config, {
      root: root + sep,
      rules: { "core/valid-color": "bogus" },
    })
    expect(result).toMatchObject({ ok: false, skipped: true, delegated: false })
    expect(result.diagnostics[0].code).toBe("lint-error")
    expect(result.diagnostics[0].message).toMatch(
      /^@terrazzo\/parser could not lint tokens\.json: /,
    )
  })
})
