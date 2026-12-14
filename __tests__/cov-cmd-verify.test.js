/**
 * cov-cmd-verify.test.js — the human (non-`--json`) output of `design-delta
 * verify` in the states `cli-verify.test.js` and `cli-staged.test.js` only
 * cover as JSON: an invalid contract, a skipped surface let through by
 * `--allow-skipped`, and a `--staged` run's health-score line.
 */

import { execFileSync } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { runVerify } from "../src/cli/commands/verify.mjs"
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

async function verify(project, argv = []) {
  const c = capture()
  const cwd = process.cwd()
  process.chdir(project.root)
  try {
    const code = await runVerify(argv, {
      io: c.io,
      globalOpts: { config: project.configPath },
    })
    return { code, stdout: c.out(), stderr: c.err() }
  } finally {
    process.chdir(cwd)
  }
}

async function withProject(fn) {
  const project = createSyntheticProject()
  try {
    return await fn(project)
  } finally {
    project.cleanup()
  }
}

const lines = stdout => stdout.split("\n")

describe("verify — human output", () => {
  it("fails on an invalid contract and lists its diagnostic", async () => {
    await withProject(async project => {
      writeFileSync(
        join(project.paths.contractsDir, "broken.spec.json"),
        "{ not json",
      )
      const { code, stdout } = await verify(project, ["--fail-on", "none"])
      expect(code).toBe(1)
      const out = lines(stdout)
      expect(out[0]).toBe(
        `FAIL  1 contract diagnostic(s) under ${SYNTHETIC_PATHS.contractsDir}`,
      )
      expect(out[1]).toMatch(
        new RegExp(
          `^ {8}${SYNTHETIC_PATHS.contractsDir}/broken\\.spec\\.json `,
        ),
      )
      expect(out).toContain(
        "OK    findings never fail the gate (--fail-on none)",
      )
      expect(out.at(-2)).toBe("verify FAILED")
    })
  })

  it("--allow-skipped prints a skipped surface as SKIP and says it does not gate", async () => {
    await withProject(async project => {
      // The project's own `typescript` is a major outside the engine's peer
      // range, so the components surface is skipped with a stated reason.
      const ts = join(project.root, "node_modules", "typescript")
      mkdirSync(ts, { recursive: true })
      writeFileSync(
        join(ts, "package.json"),
        JSON.stringify({
          name: "typescript",
          version: "99.0.0",
          main: "index.js",
        }),
      )
      writeFileSync(
        join(ts, "index.js"),
        'module.exports = { version: "99.0.0" }\n',
      )

      const gated = await verify(project, ["--fail-on", "none"])
      expect(gated.code).toBe(1)
      expect(gated.stdout).toMatch(/^FAIL {2}components not checked: /m)

      const { code, stdout } = await verify(project, [
        "--fail-on",
        "none",
        "--allow-skipped",
      ])
      expect(code).toBe(0)
      expect(stdout).toMatch(/^SKIP {2}components not checked: .*typescript/im)
      expect(lines(stdout)).toContain(
        "      (--allow-skipped — a skipped surface does not fail the gate)",
      )
      expect(lines(stdout).at(-2)).toBe("verify passed")
    })
  })

  it("--staged says the health score is not computed", async () => {
    await withProject(async project => {
      execFileSync("git", ["init", "-q"], {
        cwd: project.root,
        stdio: "ignore",
      })
      execFileSync(
        "git",
        ["add", "-f", "--", `${SYNTHETIC_PATHS.componentsDir}/field/field.tsx`],
        { cwd: project.root, stdio: "ignore" },
      )
      const { code, stdout } = await verify(project, ["--staged"])
      expect(code).toBe(0)
      expect(lines(stdout)).toContain(
        "      health score: not computed under --staged (pillars are not staged-scoped — run without --staged for a score)",
      )
      expect(lines(stdout).at(-2)).toBe("verify passed")
    })
  })
})
