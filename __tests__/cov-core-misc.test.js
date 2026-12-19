/**
 * cov-core-misc.test.js — the small `core/` paths the main suite leaves
 * unpinned: malformed exemption entries, a severity outside the counted set,
 * default arguments, an unknown pile, renderer events with no detail, and
 * report inputs with fields missing.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { applyExemptions } from "../src/core/exemptions.mjs"
import { countBySeverity } from "../src/core/findings.mjs"
import { computeHealthScore } from "../src/core/health-score.mjs"
import { pileOf } from "../src/core/piles.mjs"
import { plainRenderer, ttyRenderer } from "../src/core/progress.mjs"
import { recommendationFor } from "../src/core/recommendations.mjs"
import {
  renderDecisionsHuman,
  renderDesignBasis,
  renderFindingsMarkdown,
  renderFindingsPrComment,
  renderFindingsSarif,
} from "../src/core/report.mjs"
import {
  createRegistry,
  defineRule,
  resolveRuleConfig,
} from "../src/core/rules.mjs"
import { readState } from "../src/core/state.mjs"
import { compareVersions } from "../src/core/version.mjs"

const finding = over => ({
  ruleId: "components/prop-missing",
  severity: "error",
  surface: "components",
  side: "code",
  entity: "Widget",
  message: "m",
  ...over,
})

describe("applyExemptions — malformed entries", () => {
  it("reads a null finding list as empty", () => {
    const result = applyExemptions(null, { "components/prop-missing": ["W"] })
    expect(result.exempted).toBe(0)
    expect(result.findings.map(f => f.ruleId)).toEqual([
      "coverage/stale-exemption",
    ])
  })

  it("ignores an entry with no entity, and a rule whose value is not a list", () => {
    const result = applyExemptions([finding()], {
      "components/prop-missing": [{ reason: "no entity" }, 7],
      "components/other": "Widget",
    })
    expect(result).toEqual({
      findings: [finding()],
      exempted: 0,
      decided: [],
    })
  })

  it("reads a subject with no string value as no subject at all", () => {
    const result = applyExemptions([finding()], {
      "components/prop-missing": [{ entity: "Widget", subject: { prop: 5 } }],
    })
    expect(result.findings).toEqual([])
    expect(result.decided[0].decision).toEqual({
      kind: "waived",
      reason: null,
      issue: null,
      exemption: "Widget",
    })
  })

  it("keeps a null finding and reports the exemption it did not match as stale", () => {
    const result = applyExemptions([null], {
      "components/prop-missing": ["Widget"],
    })
    expect(result.exempted).toBe(0)
    expect(result.findings[0]).toBeNull()
    expect(result.findings[1]).toMatchObject({
      ruleId: "coverage/stale-exemption",
      entity: "Widget",
    })
  })
})

describe("countBySeverity", () => {
  it("counts nothing for a severity outside the three", () => {
    expect(countBySeverity([finding({ severity: "off" })])).toEqual({
      error: 0,
      warn: 0,
      review: 0,
    })
  })
})

describe("computeHealthScore defaults", () => {
  it("scores a run with no findings and no counts the same with or without an argument", () => {
    expect(computeHealthScore()).toEqual(computeHealthScore({}))
    expect(computeHealthScore().total).toBe(
      Object.values(computeHealthScore().pillars).reduce((a, b) => a + b, 0),
    )
  })
})

describe("pileOf with invalid contracts", () => {
  it("keeps a code finding with no string entity in the code pile", () => {
    expect(
      pileOf(finding({ entity: undefined }), {
        invalidContracts: { ids: ["Widget"] },
      }),
    ).toBe("code")
  })

  it("matches by file when no ids are given", () => {
    expect(
      pileOf(finding({ entity: "ui/widget.contract.json" }), {
        invalidContracts: { files: ["ui/widget.contract.json"] },
      }),
    ).toBe("contract")
    expect(
      pileOf(finding(), { invalidContracts: { files: ["elsewhere.json"] } }),
    ).toBe("code")
  })
})

describe("recommendationFor an unknown pile", () => {
  it("falls back to the review pile's options", () => {
    expect(recommendationFor("x/y", "nowhere")).toEqual(
      recommendationFor("x/y", "review"),
    )
  })
})

describe("progress renderers — events with no detail", () => {
  const sink = () => {
    const out = []
    return { out, stream: { write: text => out.push(text) } }
  }

  it("prints the plain fallback wording, and the bare task for an unknown event", () => {
    const { out, stream } = sink()
    const render = plainRenderer(stream)
    render({ type: "task:update", task: "t" })
    render({ type: "task:skip", task: "t" })
    render({ type: "other", task: "t" })
    expect(out).toEqual([
      "[design-delta] t: update\n",
      "[design-delta] t: skipped\n",
      "[design-delta] t\n",
    ])
  })

  it("draws the tty lines with no detail, and ignores an unknown event", () => {
    const { out, stream } = sink()
    const render = ttyRenderer(stream)
    render({ type: "task:update", task: "t" })
    render({ type: "task:done", task: "t" })
    render({ type: "task:skip", task: "u" })
    render({ type: "other", task: "t" })
    expect(out).toEqual([
      "[design-delta] t\n",
      "[design-delta] t: done\n",
      "[design-delta] u: skipped\n",
    ])
  })

  it("defaults the tty renderer's stream to stderr", () => {
    expect(typeof ttyRenderer()).toBe("function")
  })
})

describe("report renderers — missing fields", () => {
  it("prints a decision's reason and issue when it has them", () => {
    const text = renderDecisionsHuman([
      {
        ...finding(),
        decision: { kind: "tracked", reason: "later", issue: "o/r#1" },
      },
    ])
    expect(text).toBe(
      "DECISIONS — 1\n  tracked (1)\n    Widget  components/prop-missing — later (o/r#1)",
    )
  })

  it("names no basis for a provenance block with neither snapshot", () => {
    expect(renderDesignBasis({})).toBe("none")
  })

  it("renders a markdown report from a null result with no options", () => {
    const md = renderFindingsMarkdown(null)
    expect(md).toContain("**0 finding(s)**")
    expect(md).toContain("## Findings\n\nNone.")
  })

  it("lists what was not checked", () => {
    const md = renderFindingsMarkdown({
      findings: [],
      skipped: { styles: "no stylesheet found" },
    })
    expect(md).toContain(
      "### Not checked\n\n- **styles** — no stylesheet found\n",
    )
  })

  it("writes a SARIF location with no region when the line is not an integer, and an unknown severity as a warning", () => {
    const sarif = JSON.parse(
      renderFindingsSarif([
        finding({ severity: "odd", data: { file: "ui/w.css", line: "4" } }),
      ]),
    )
    const [result] = sarif.runs[0].results
    expect(result.level).toBe("warning")
    expect(result.locations).toEqual([
      { physicalLocation: { artifactLocation: { uri: "ui/w.css" } } },
    ])
  })

  it("renders a PR comment from a null result", () => {
    expect(renderFindingsPrComment(null)).toContain("**0 finding(s)**")
  })
})

describe("rules — edge inputs", () => {
  it("names an undefined rule definition in its error", () => {
    expect(() => defineRule(undefined)).toThrow(
      "rule definition must be an object — got undefined",
    )
  })

  it("resolves a rule's default when no rules config is given", () => {
    const registry = createRegistry([
      {
        id: "x/y",
        surface: "components",
        defaultSeverity: "warn",
        description: "d",
      },
    ])
    expect(resolveRuleConfig("x/y", undefined, registry)).toEqual({
      severity: "warn",
      options: {},
    })
  })
})

describe("readState — label defaults to the path", () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "dd-cov-state-"))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it("names the path itself in a parse error", () => {
    const path = join(dir, "state.json")
    writeFileSync(path, "{")
    const result = readState(path)
    expect(result.present).toBe(true)
    expect(result.state).toBeNull()
    expect(result.errors[0]).toMatch(
      new RegExp(
        `^${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} could not be parsed: `,
      ),
    )
  })
})

describe("compareVersions", () => {
  it("reads a missing segment on the right as 0", () => {
    expect(compareVersions("1.0.0", "1")).toBe(0)
    expect(compareVersions("1.0.1", "1")).toBe(1)
  })
})
