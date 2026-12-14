/**
 * cov-sources-code-lint-entries.test.js — how a lint entry is normalized and
 * traced to its token when the entry is missing parts. The parser's own rules
 * always send a label, a message and a ranged node, so its `lintRunner` is
 * replaced with one that reports entries lacking each, around a real parse.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { jest } from "@jest/globals"
import * as parser from "@terrazzo/parser"

jest.unstable_mockModule("@terrazzo/parser", () => ({
  ...parser,
  lintRunner: async ({ tokens, logger }) => {
    const [token] = Object.values(tokens)
    const { filename, node } = token.source
    logger.warn({})
    logger.warn({ label: 7, message: "b" })
    logger.warn({ label: "core/x", message: "a" })
    logger.error({
      label: "core/x",
      message: "elsewhere",
      filename: "file:///elsewhere.json",
      node: { range: node.range, value: "v" },
    })
    logger.error({
      label: "core/x",
      message: "inside",
      filename,
      node: { range: node.range, value: "v" },
    })
  },
}))

const { censusTokenLint } = await import("../src/sources/code.mjs")

let root
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "dd-cov-lint-entries-"))
  writeFileSync(
    join(root, "tokens.json"),
    JSON.stringify({ a: { $type: "color", $value: "#ffffff" } }),
  )
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

it("normalizes partial entries and traces only the provably contained one", async () => {
  const result = await censusTokenLint(
    { paths: { tokensFile: "tokens.json" } },
    { root, rules: { "core/valid-color": "error" } },
  )
  expect(
    result.violations.map(v => [v.ruleId, v.entity, v.message, v.level]),
  ).toEqual([
    ["core/unknown", undefined, "", "warn"],
    ["core/unknown", undefined, "b", "warn"],
    ["core/x", undefined, "a", "warn"],
    ["core/x", undefined, "elsewhere", "error"],
    ["core/x", "a", "inside", "error"],
  ])
  expect(result.violations.every(v => v.file === "tokens.json")).toBe(true)
})
