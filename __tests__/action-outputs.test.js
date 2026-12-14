/**
 * `action.yml`'s working directory, outputs, job summary and pins (#154).
 *
 * A monorepo points the action at one package with `working-directory`, a
 * later step reads the counts and the health score from its outputs, a
 * reviewer reads the verdict on the run's summary page, and every action it
 * `uses:` is pinned to a commit rather than a moving tag. The verify step
 * runs `verify --json` and hands the payload to
 * `scripts/action/verify-summary.mjs`, which this suite drives directly.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"

import { jest } from "@jest/globals"
import yaml from "js-yaml"

import {
  main,
  OUTPUTS,
  outputsFor,
  readResult,
  summaryFor,
} from "../scripts/action/verify-summary.mjs"
import { runAsMain } from "./helpers/cov-scripts-run-as-main.mjs"

const SCRIPT = join(process.cwd(), "scripts/action/verify-summary.mjs")

const ACTION_TEXT = readFileSync(join(process.cwd(), "action.yml"), "utf8")
const ACTION = yaml.load(ACTION_TEXT)
const STEPS = ACTION.runs.steps
const VERIFY = STEPS.find(step => step.name === "design-delta verify")

// A `verify --json` payload, shaped as docs/cli.md § verify documents it.
function payload(overrides = {}) {
  return {
    ok: false,
    failOn: "error",
    failBelow: null,
    allowSkipped: false,
    unchecked: [],
    contracts: { ok: true, checked: 3, diagnostics: [] },
    findings: {
      counts: { error: 2, warn: 1, review: 4, exempted: 1 },
      total: 7,
      gating: [
        {
          ruleId: "props/missing",
          severity: "error",
          side: "code",
          entity: "Button",
          message: "prop `size` is in the contract\nbut not the code",
        },
        {
          ruleId: "anatomy/missing",
          severity: "error",
          side: "code",
          entity: "Card",
          message: "no `header` part",
        },
      ],
    },
    healthScore: 82,
    healthScorePillars: null,
    diagnostics: [],
    ...overrides,
  }
}

describe("action.yml working-directory (#154)", () => {
  test("declares working-directory, defaulting to the repository root", () => {
    expect(ACTION.inputs["working-directory"]).toMatchObject({
      required: false,
      default: ".",
    })
  })

  test("every run step runs in it", () => {
    const runSteps = STEPS.filter(step => step.run)
    expect(runSteps.length).toBeGreaterThanOrEqual(3)
    for (const step of runSteps) {
      expect([step.name, step["working-directory"]]).toEqual([
        step.name,
        "${{ inputs.working-directory }}",
      ])
    }
  })

  test("the SARIF upload reads the file the report step wrote inside it", () => {
    const report = STEPS.find(
      step => step.name === "design-delta report --format sarif",
    )
    const upload = STEPS.find(step => step.uses?.includes("upload-sarif"))
    expect(report.id).toBeTruthy()
    expect(report.run).toMatch(/sarif-file=.*>>\s*"\$GITHUB_OUTPUT"/)
    expect(upload.with.sarif_file).toBe(
      `\${{ steps.${report.id}.outputs.sarif-file }}`,
    )
  })
})

describe("action.yml outputs (#154)", () => {
  test("declares the counts and the health score, each read from the verify step", () => {
    expect(VERIFY.id).toBeTruthy()
    expect(Object.keys(ACTION.outputs).sort()).toEqual([...OUTPUTS].sort())
    for (const name of OUTPUTS) {
      expect(ACTION.outputs[name].value).toBe(
        `\${{ steps.${VERIFY.id}.outputs.${name} }}`,
      )
      expect(ACTION.outputs[name].description).toBeTruthy()
    }
  })

  test("the verify step runs verify --json and hands it to the summary script", () => {
    expect(VERIFY.run).toContain("args=(verify --json")
    expect(VERIFY.run).toContain(
      'node "$GITHUB_ACTION_PATH/scripts/action/verify-summary.mjs"',
    )
  })

  test("reads the counts and the score from verify's payload", () => {
    expect(outputsFor(payload())).toEqual({
      "error-count": 2,
      "warn-count": 1,
      "review-count": 4,
      "exempted-count": 1,
      "finding-count": 7,
      "health-score": 82,
    })
  })

  test("an absent health score is an empty output, not 0", () => {
    expect(outputsFor(payload({ healthScore: null }))["health-score"]).toBe("")
  })
})

describe("the job summary (#154)", () => {
  test("names the verdict, the counts, the score and every gating finding", () => {
    const text = summaryFor(payload(), 1)
    expect(text).toContain("design-delta verify: failed")
    expect(text).toContain("| 2 | 1 | 4 | 1 | 82/100 |")
    expect(text).toContain("Findings that fail the gate at `error` (2)")
    expect(text).toContain(
      "- `props/missing` `Button`: prop `size` is in the contract but not the code",
    )
    expect(text).toContain("- `anatomy/missing` `Card`: no `header` part")
  })

  test("a pass with no score says so", () => {
    const text = summaryFor(
      payload({
        ok: true,
        healthScore: null,
        findings: {
          counts: { error: 0, warn: 0, review: 0, exempted: 0 },
          total: 0,
          gating: [],
        },
      }),
      0,
    )
    expect(text).toContain("design-delta verify: passed")
    expect(text).toContain("| 0 | 0 | 0 | 0 | none |")
    expect(text).not.toContain("fail the gate")
  })

  test("lists contract diagnostics and unchecked surfaces", () => {
    const text = summaryFor(
      payload({
        contracts: {
          ok: false,
          checked: 1,
          diagnostics: [{ file: "button.contract.json", message: "bad" }],
        },
        unchecked: [{ surface: "contracts", reason: "no contract loaded" }],
      }),
      1,
    )
    expect(text).toContain("- `button.contract.json` bad")
    expect(text).toContain("- contracts: no contract loaded")
  })

  test("names an unchecked surface as allowed under --allow-skipped", () => {
    const text = summaryFor(
      payload({
        allowSkipped: true,
        unchecked: [{ surface: "styles", reason: "no stylesheet" }],
      }),
      0,
    )
    expect(text).toContain("Not checked (allowed by `--allow-skipped`)")
  })

  test("caps a long gating list and says how many it left out", () => {
    const gating = Array.from({ length: 60 }, (_, i) => ({
      ruleId: "props/missing",
      entity: `C${i}`,
      message: "m",
    }))
    const text = summaryFor(
      payload({ findings: { ...payload().findings, gating } }),
      1,
    )
    expect(text).toContain("- `props/missing` `C49`: m")
    expect(text).not.toContain("`C50`")
    expect(text).toContain("and 10 more")
  })
})

describe("verify-summary main (#154)", () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "dd-action-"))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  function files() {
    const result = join(dir, "verify.json")
    const output = join(dir, "output")
    const summary = join(dir, "summary")
    writeFileSync(output, "earlier=1\n")
    writeFileSync(summary, "")
    return {
      result,
      output,
      summary,
      env: { GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary },
    }
  }

  test("writes the outputs and the summary, and exits with verify's status", () => {
    const f = files()
    writeFileSync(f.result, JSON.stringify(payload()))
    const log = []
    const code = main({
      argv: [f.result, "1"],
      env: f.env,
      log: line => log.push(line),
    })
    expect(code).toBe(1)
    expect(readFileSync(f.output, "utf8")).toBe(
      "earlier=1\nerror-count=2\nwarn-count=1\nreview-count=4\nexempted-count=1\nfinding-count=7\nhealth-score=82\n",
    )
    expect(readFileSync(f.summary, "utf8")).toContain(
      "design-delta verify: failed",
    )
    expect(log.join("\n")).toContain("design-delta verify: failed")
  })

  test("a passing run exits 0", () => {
    const f = files()
    writeFileSync(f.result, JSON.stringify(payload({ ok: true })))
    expect(main({ argv: [f.result, "0"], env: f.env, log: () => {} })).toBe(0)
  })

  test("runs outside Actions, with no output or summary file", () => {
    const f = files()
    writeFileSync(f.result, JSON.stringify(payload({ ok: true })))
    expect(main({ argv: [f.result, "0"], env: {}, log: () => {} })).toBe(0)
  })

  test("no readable result fails the step and says so, even on status 0", () => {
    const f = files()
    writeFileSync(f.result, "design-delta verify: bad config\n")
    const log = []
    expect(
      main({ argv: [f.result, "0"], env: f.env, log: l => log.push(l) }),
    ).toBe(1)
    expect(readFileSync(f.summary, "utf8")).toContain("printed no result")
    expect(readFileSync(f.output, "utf8")).toBe("earlier=1\n")
    expect(log.join("\n")).toContain("printed no result")
  })

  test("a missing result file keeps verify's own non-zero status", () => {
    const f = files()
    expect(main({ argv: [f.result, "2"], env: f.env, log: () => {} })).toBe(2)
  })

  test("an unreadable status is a failure", () => {
    const f = files()
    writeFileSync(f.result, JSON.stringify(payload({ ok: true })))
    expect(main({ argv: [f.result, ""], env: f.env, log: () => {} })).toBe(1)
  })

  // The action runs the consumer's installed design-delta, which may predate
  // `findings.gating` (#148), `unchecked` (#130) or `counts.exempted` (#154):
  // the step keeps verify's own status and writes no `undefined`.
  test.each([
    ["no gating", p => delete p.findings.gating],
    ["no unchecked", p => delete p.unchecked],
    ["no contracts", p => delete p.contracts],
    ["no contract diagnostics", p => delete p.contracts.diagnostics],
    ["no health score", p => delete p.healthScore],
    ["no exempted count", p => delete p.findings.counts.exempted],
    [
      "none of them",
      p => {
        delete p.findings.gating
        delete p.unchecked
        delete p.contracts
        delete p.healthScore
        delete p.findings.counts.exempted
      },
    ],
  ])("an older payload with %s keeps verify's status", (_, strip) => {
    for (const status of [0, 1]) {
      const f = files()
      const older = payload({ ok: status === 0 })
      strip(older)
      writeFileSync(f.result, JSON.stringify(older))
      expect(
        main({ argv: [f.result, String(status)], env: f.env, log: () => {} }),
      ).toBe(status)
      const outputs = readFileSync(f.output, "utf8")
      expect(outputs).not.toContain("undefined")
      for (const name of OUTPUTS)
        expect(outputs).toMatch(new RegExp(`^${name}=`, "m"))
      const summary = readFileSync(f.summary, "utf8")
      expect(summary).not.toContain("undefined")
      expect(summary).toContain(
        `design-delta verify: ${status === 0 ? "passed" : "failed"}`,
      )
    }
  })

  test("an absent exempted count is an empty output and a dash in the summary", () => {
    const f = files()
    const older = payload()
    delete older.findings.counts.exempted
    writeFileSync(f.result, JSON.stringify(older))
    main({ argv: [f.result, "1"], env: f.env, log: () => {} })
    expect(readFileSync(f.output, "utf8")).toContain("exempted-count=\n")
    expect(readFileSync(f.summary, "utf8")).toContain(
      "| 2 | 1 | 4 | - | 82/100 |",
    )
  })

  test("readResult refuses anything but a verify payload", () => {
    expect(readResult("[]")).toBeNull()
    expect(readResult('{"ok":true}')).toBeNull()
    expect(readResult('{"findings":{"counts":7}}')).toBeNull()
    expect(readResult(JSON.stringify(payload()))).toMatchObject({ ok: false })
  })
})

describe("action.yml pins (#154)", () => {
  test("every uses: is a full commit SHA with its version in a comment", () => {
    const uses = ACTION_TEXT.split("\n").filter(line => /^\s*uses:/.test(line))
    expect(uses.length).toBeGreaterThan(0)
    for (const line of uses) {
      expect(line).toMatch(/^\s*uses: [\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d/)
    }
  })
})

describe("verify-summary run directly (#154)", () => {
  test("reads argv and the Actions environment, logs, and exits with the status", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dd-action-main-"))
    const saved = {
      GITHUB_OUTPUT: process.env.GITHUB_OUTPUT,
      GITHUB_STEP_SUMMARY: process.env.GITHUB_STEP_SUMMARY,
    }
    const exit = jest.spyOn(process, "exit").mockImplementation(() => {})
    const write = jest
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true)
    try {
      const result = join(dir, "verify.json")
      writeFileSync(result, JSON.stringify(payload()))
      process.env.GITHUB_OUTPUT = join(dir, "output")
      process.env.GITHUB_STEP_SUMMARY = join(dir, "summary")
      await runAsMain(SCRIPT, [result, "1"])
      expect(exit).toHaveBeenCalledWith(1)
      expect(write.mock.calls.join("")).toContain("design-delta verify: failed")
      expect(readFileSync(process.env.GITHUB_OUTPUT, "utf8")).toContain(
        "health-score=82\n",
      )
    } finally {
      exit.mockRestore()
      write.mockRestore()
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
      }
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
