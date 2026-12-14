/**
 * cov-sources-code-lint.test.js — the delegated token lint's defaults and its
 * failure path, through real files and the real parser.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, sep } from "node:path"

import { censusTokenLint } from "../src/sources/code.mjs"

let root
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "dd-cov-lint-"))
  writeFileSync(
    join(root, "tokens.json"),
    JSON.stringify({ a: { $type: "color", $value: "#ffffff" } }),
  )
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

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
