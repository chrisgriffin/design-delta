/**
 * scripts/generate-rules-reference.mjs — renders rule registries into the
 * rule reference. Driven with synthetic rules so ordering and empty-surface
 * handling are pinned, plus the real CLI's `--check` against the committed doc.
 */
import { jest } from "@jest/globals"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import {
  SEVERITIES,
  SURFACES,
  SURFACE_DESCRIPTIONS,
} from "../src/core/findings.mjs"
import { renderRulesReference } from "../scripts/generate-rules-reference.mjs"
import { runAsMain } from "./helpers/cov-scripts-run-as-main.mjs"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const SCRIPT = join(ROOT, "scripts", "generate-rules-reference.mjs")

const rule = (id, surface, description = `Reports ${id}.`) => ({
  id,
  surface,
  defaultSeverity: "warn",
  description,
})

describe("renderRulesReference", () => {
  it("defaults to every registered rule — the committed docs/rules.md", () => {
    expect(renderRulesReference()).toBe(
      readFileSync(join(ROOT, "docs", "rules.md"), "utf8"),
    )
  })

  it("renders only surfaces with rules, in SURFACES order, each sorted by id", () => {
    const [first, second] = SURFACES
    const out = renderRulesReference([
      rule("b-rule", second),
      rule("z-rule", first),
      rule("a-rule", first),
      rule("m-rule", first),
    ])
    expect(out).toContain("There are 4 rules across 2 surfaces.")
    expect(out).toContain(
      `- [\`${first}\`](#${first})\n- [\`${second}\`](#${second})\n\n`,
    )
    expect(out).toContain(
      `### \`${first}\`\n\n${SURFACE_DESCRIPTIONS[first]}\n\n` +
        "| Rule | Default severity | What it reports |\n| --- | --- | --- |\n" +
        "| `a-rule` | warn | Reports a-rule. |\n" +
        "| `m-rule` | warn | Reports m-rule. |\n" +
        "| `z-rule` | warn | Reports z-rule. |\n\n" +
        `### \`${second}\``,
    )
    for (const surface of SURFACES.slice(2)) {
      expect(out).not.toContain(`### \`${surface}\``)
    }
    for (const severity of SEVERITIES)
      expect(out).toContain(`| \`${severity}\` |`)
    expect(out.endsWith("| `b-rule` | warn | Reports b-rule. |\n")).toBe(true)
  })

  it("keeps two rules with the same id in input order and escapes pipes and newlines", () => {
    const [surface] = SURFACES
    const out = renderRulesReference([
      rule("dup", surface, "First | one\nline."),
      rule("dup", surface, "Second."),
    ])
    expect(out).toContain(
      "| `dup` | warn | First \\| one line. |\n| `dup` | warn | Second. |",
    )
  })

  it("renders no surface section at all for no rules", () => {
    const out = renderRulesReference([])
    expect(out).toContain("There are 0 rules across 0 surfaces.")
    expect(out).not.toContain("### ")
  })
})

describe("CLI", () => {
  it("--check passes against the committed docs/rules.md", async () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {})
    try {
      expect(await runAsMain(SCRIPT, ["--check"])).toBe(0)
      expect(log).toHaveBeenCalledWith("OK    docs/rules.md is current")
    } finally {
      log.mockRestore()
    }
  })
})
