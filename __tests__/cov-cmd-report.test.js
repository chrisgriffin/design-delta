/**
 * cov-cmd-report.test.js — the `design-delta report` paths
 * `cli-report.test.js` does not reach: the terminal rendering's decisions
 * block, an audit that produced no result, an empty `report.timeZone`, an
 * absolute `--out`, and an `--out` that cannot be written.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { runReport } from "../src/cli/commands/report.mjs"
import {
  createSyntheticProject,
  SYNTHETIC_PATHS,
} from "./helpers/synthetic-project.mjs"

function capture() {
  const out = []
  const err = []
  return {
    io: {
      stdout: { write: chunk => out.push(String(chunk)) },
      stderr: { write: chunk => err.push(String(chunk)) },
    },
    out: () => out.join(""),
    err: () => err.join(""),
  }
}

async function report(project, argv) {
  const c = capture()
  const cwd = process.cwd()
  process.chdir(project.root)
  try {
    const code = await runReport(argv, {
      io: c.io,
      globalOpts: { config: project.configPath },
    })
    return { code, stdout: c.out(), stderr: c.err() }
  } finally {
    process.chdir(cwd)
  }
}

async function withProject(overrides, fn) {
  const project = createSyntheticProject(overrides)
  try {
    return await fn(project)
  } finally {
    project.cleanup()
  }
}

describe("report --format terminal", () => {
  it("lists exempted findings under their decisions", async () => {
    await withProject(
      { exemptions: { "tokens/token-unreferenced": ["acme.color.danger"] } },
      async project => {
        const { code, stdout } = await report(project, ["--format", "terminal"])
        expect(code).toBe(0)
        expect(stdout).toMatch(
          /\n\nDECISIONS — 1\n {2}waived \(1\)\n {4}acme\.color\.danger {2}tokens\/token-unreferenced\n/,
        )
      },
    )
  })
})

describe("report — an audit that produced nothing", () => {
  it("exits with the audit's own code and says there was no result", async () => {
    await withProject(
      { rules: { "tokens/no-such-rule": "off" } },
      async project => {
        const { code, stdout, stderr } = await report(project, [
          "--format",
          "terminal",
        ])
        expect(code).toBe(1)
        expect(stdout).toBe("")
        expect(stderr).toMatch(/^design-delta audit: .*tokens\/no-such-rule/)
        expect(stderr).toMatch(
          /design-delta report: the audit produced no readable result\n$/,
        )
      },
    )
  })
})

describe("report — timestamps and output paths", () => {
  it("an empty report.timeZone renders the timestamp in UTC", async () => {
    await withProject({ report: { timeZone: "" } }, async project => {
      const { code } = await report(project, ["--format", "md"])
      expect(code).toBe(0)
      const md = readFileSync(
        join(project.root, SYNTHETIC_PATHS.reportDir, "drift-report.md"),
        "utf8",
      )
      expect(md).toMatch(/_Generated \d{4}-\d{2}-\d{2}, \d{2}:\d{2}_/)
    })
  })

  it("writes an absolute --out as given", async () => {
    const elsewhere = mkdtempSync(join(tmpdir(), "design-delta-cov-report-"))
    try {
      await withProject({}, async project => {
        const target = join(elsewhere, "nested", "out.md")
        const { code, stderr } = await report(project, [
          "--format",
          "md",
          "--no-timestamp",
          "--out",
          target,
        ])
        expect(code).toBe(0)
        expect(stderr).toBe(`wrote ${target}\n`)
        expect(readFileSync(target, "utf8")).toMatch(/^# /)
      })
    } finally {
      rmSync(elsewhere, { recursive: true, force: true })
    }
  })

  it("exits 1 naming the target when --out cannot be written", async () => {
    await withProject({}, async project => {
      writeFileSync(join(project.root, "blocker"), "a file, not a folder\n")
      const { code, stderr } = await report(project, [
        "--format",
        "md",
        "--no-timestamp",
        "--out",
        "blocker/out.md",
      ])
      expect(code).toBe(1)
      expect(stderr).toMatch(
        // The code differs by platform (EEXIST on macOS, ENOTDIR on Linux).
        /^design-delta report: could not write blocker\/out\.md: (EEXIST|ENOTDIR)\b/,
      )
    })
  })
})
