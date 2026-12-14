/**
 * cov-cmd-query.test.js — `design-delta query raw-values` when the token
 * census cannot run, and when the scanned style files hold no literal
 * declaration at all (every value is a `var()` reference).
 */

import { rmSync } from "node:fs"

import { runQuery } from "../src/cli/commands/query.mjs"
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

async function query(project, argv) {
  const c = capture()
  const code = await runQuery(argv, {
    io: c.io,
    globalOpts: { config: project.configPath },
  })
  return { code, stdout: c.out(), stderr: c.err() }
}

async function withProject(fn) {
  const project = createSyntheticProject()
  try {
    return await fn(project)
  } finally {
    project.cleanup()
  }
}

describe("query raw-values", () => {
  it("exits 1 with the census's reason when the tokens file is missing", async () => {
    await withProject(async project => {
      rmSync(project.paths.tokensFile)
      const { code, stdout, stderr } = await query(project, ["raw-values"])
      expect(code).toBe(1)
      expect(stdout).toBe("")
      expect(stderr).toBe(
        `design-delta query: no tokens file at ${SYNTHETIC_PATHS.tokensFile}\n`,
      )
    })
  })

  it("says there are no literal declarations when every value is a var()", async () => {
    await withProject(async project => {
      const json = await query(project, ["raw-values", "--json"])
      const payload = JSON.parse(json.stdout)
      // Precondition: the synthetic styles reference tokens only.
      expect(payload.literals).toEqual([])
      expect(payload.files).toBeGreaterThan(0)

      const { code, stdout } = await query(project, ["raw-values"])
      expect(code).toBe(0)
      expect(stdout).toBe(
        `no literal declarations in the ${payload.files} style file(s) scanned\n`,
      )
    })
  })
})
