/**
 * cov-cmd-entry-guards.test.js — the guards every subcommand runs before it
 * does any work: an unknown flag, a `--config` naming no file, and a `ctx`
 * with no `globalOpts` at all (a caller that drives the handler directly,
 * the way `mcp-server.mjs` and the tests do). Each subcommand is driven
 * through its own exported `run*` seam.
 */

import {
  existsSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { runGather } from "../src/cli/commands/gather.mjs"
import { runImpact } from "../src/cli/commands/impact.mjs"
import { runIngest } from "../src/cli/commands/ingest.mjs"
import { runInit } from "../src/cli/commands/init.mjs"
import { runLint } from "../src/cli/commands/lint.mjs"
import { computeMap, runMap } from "../src/cli/commands/map.mjs"
import { runMcp } from "../src/cli/commands/mcp.mjs"
import { runMovers } from "../src/cli/commands/movers.mjs"
import { runQuery } from "../src/cli/commands/query.mjs"
import { runReport } from "../src/cli/commands/report.mjs"
import { runScaffold } from "../src/cli/commands/scaffold.mjs"
import { runSnapshot } from "../src/cli/commands/snapshot.mjs"
import { runVerify } from "../src/cli/commands/verify.mjs"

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

let dir
let originalCwd

beforeEach(() => {
  originalCwd = process.cwd()
  dir = realpathSync(
    mkdtempSync(join(tmpdir(), "design-delta-cov-cmd-guards-")),
  )
  process.chdir(dir)
})

afterEach(() => {
  process.chdir(originalCwd)
  rmSync(dir, { recursive: true, force: true })
})

const HANDLERS = [
  ["gather", runGather],
  ["impact", runImpact],
  ["ingest", runIngest],
  ["init", runInit],
  ["lint", runLint],
  ["map", runMap],
  ["mcp", runMcp],
  ["movers", runMovers],
  ["query", runQuery],
  ["report", runReport],
  ["scaffold", runScaffold],
  ["snapshot", runSnapshot],
  ["verify", runVerify],
]

describe("an unknown flag, with no globalOpts in ctx", () => {
  it.each(HANDLERS)(
    "%s exits 1 naming the flag, writes nothing to stdout or disk",
    async (name, handler) => {
      const c = capture()
      const code = await handler(["--no-such-flag"], { io: c.io })
      expect(code).toBe(1)
      expect(c.out()).toBe("")
      expect(c.err()).toBe(
        `design-delta ${name}: Unknown argument "--no-such-flag".\n`,
      )
      expect(readdirSync(dir)).toEqual([])
    },
  )
})

describe("a --config that names no file", () => {
  const missing = () => join(dir, "absent", "design-delta.json")

  it.each([
    ["gather", runGather, []],
    ["ingest", runIngest, ["raw.json"]],
    ["query", runQuery, ["raw-values"]],
    ["report", runReport, []],
    ["snapshot", runSnapshot, []],
  ])("%s exits 1 and says there is no config", async (name, handler, argv) => {
    const c = capture()
    const code = await handler(argv, {
      io: c.io,
      globalOpts: { config: missing() },
    })
    expect(code).toBe(1)
    expect(c.out()).toBe("")
    expect(c.err()).toBe(`design-delta ${name}: no config at ${missing()}\n`)
  })

  it("map's computeMap returns the error instead of running audit", async () => {
    const c = capture()
    const result = await computeMap({
      globalOpts: { config: missing() },
      stderr: c.io.stderr,
    })
    expect(result).toEqual({ error: `no config at ${missing()}` })
    expect(c.err()).toBe("")
  })
})

describe("computeMap with no globalOpts", () => {
  it("reads the working directory's (absent) config and answers for an empty project", async () => {
    const c = capture()
    const computed = await computeMap({ stderr: c.io.stderr })
    expect(computed.error).toBeUndefined()
    expect(computed.result.command).toBe("map")
    expect(computed.result.components).toEqual({
      contracted: 0,
      uncontracted: [],
      contractOnly: [],
      draft: [],
    })
    // No tokens file in an empty directory: the surface is skipped, not
    // reported as zero clean tokens.
    expect(computed.result.tokens).toBeNull()
    expect(computed.result.skipped.tokens).toBe("no tokens file at tokens.json")
  })
})

describe("impact's argument count", () => {
  it.each([
    [[], 0],
    [["One", "Two"], 2],
  ])("argv %j exits 1 naming the count", async (argv, count) => {
    const c = capture()
    const code = await runImpact(argv, { io: c.io })
    expect(code).toBe(1)
    expect(c.err()).toBe(
      `design-delta impact: expected exactly one <entity> argument, got ${count}\n`,
    )
  })
})

describe("init with no root in ctx", () => {
  it("resolves the config path against the working directory", async () => {
    const c = capture()
    const code = await runInit(["--yes"], { io: c.io })
    expect(code).toBe(0)
    expect(existsSync(join(dir, "design-delta.json"))).toBe(true)
    expect(c.out()).toContain(`wrote ${join(dir, "design-delta.json")}`)
  })
})
