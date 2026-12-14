/**
 * adoption-path-dock.test.js — the hook `design-delta dock` generates, run
 * end to end against the real CLI in a synthetic project (#148).
 *
 * The hook runs after every agent edit, so what it must get right is which
 * edits it blocks: only drift new against a baseline, each finding named by
 * rule and entity, and never a silent pass when verify could not run.
 *
 * `npx` is a stub on `PATH` that runs this checkout's own CLI, so the hook
 * runs unchanged and reads what `verify --json` really writes.
 */

import { spawnSync } from "node:child_process"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { renderHookTemplate } from "../src/cli/commands/dock.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"

const CLI = join(dirname(fileURLToPath(import.meta.url)), "../src/cli/main.mjs")
const RULE = "components/enum-values-mismatch"
const BASELINE = ".design-delta/hook-baseline.json"

let project
let bin

function stubNpx(body) {
  const path = join(bin, "npx")
  writeFileSync(path, `#!/bin/sh\n${body}\n`)
  chmodSync(path, 0o755)
}

/** An `npx` that drops `design-delta` and runs this checkout's CLI. */
function realNpx() {
  stubNpx(`shift\nexec "${process.execPath}" "${CLI}" "$@"`)
}

function runHook() {
  const hook = join(project.root, ".claude/hooks/design-delta-verify.mjs")
  mkdirSync(dirname(hook), { recursive: true })
  writeFileSync(hook, renderHookTemplate())
  return spawnSync(process.execPath, [hook], {
    cwd: project.root,
    encoding: "utf8",
    env: { ...process.env, PATH: bin },
  })
}

function setRules(rules) {
  const config = JSON.parse(readFileSync(project.configPath, "utf8"))
  if (rules) config.rules = rules
  else delete config.rules
  writeFileSync(project.configPath, JSON.stringify(config, null, 2))
}

beforeEach(() => {
  bin = mkdtempSync(join(tmpdir(), "dd-hook-bin-"))
})

afterEach(() => {
  project?.cleanup()
  project = null
  rmSync(bin, { recursive: true, force: true })
})

describe("the dock hook, end to end (#148)", () => {
  it("does not block an edit on drift that existed before it", () => {
    // The synthetic project carries one error-severity finding already.
    project = createSyntheticProject()
    realNpx()

    const first = runHook()
    expect(first.status).toBe(0)
    expect(existsSync(join(project.root, BASELINE))).toBe(true)

    const unchanged = runHook()
    expect(unchanged.status).toBe(0)
    expect(unchanged.stderr).not.toContain("introduced")
  })

  it("blocks new drift and names its rule and entity, until it is fixed", () => {
    project = createSyntheticProject({ rules: { [RULE]: "off" } })
    realNpx()
    expect(runHook().status).toBe(0)

    setRules(null)
    const introduced = runHook()
    expect(introduced.status).toBe(2)
    expect(introduced.stderr).toContain(RULE)
    expect(introduced.stderr).toMatch(new RegExp(`${RULE}\\s+\\S*badge`))

    // Not absorbed into the baseline: the next edit still reports it.
    expect(runHook().status).toBe(2)

    setRules({ [RULE]: "off" })
    expect(runHook().status).toBe(0)
  })

  it("reports drift again when fixed drift comes back", () => {
    project = createSyntheticProject()
    realNpx()
    expect(runHook().status).toBe(0)

    setRules({ [RULE]: "off" })
    expect(runHook().status).toBe(0)

    setRules(null)
    const back = runHook()
    expect(back.status).toBe(2)
    expect(back.stderr).toContain(RULE)
  })

  it("fails loudly when npx cannot spawn", () => {
    project = createSyntheticProject()
    const result = runHook()
    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/could not run/)
  })

  it("fails loudly when verify writes no readable JSON", () => {
    project = createSyntheticProject()
    stubNpx('echo "not json"\nexit 1')
    const result = runHook()
    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/could not run/)
  })

  it("fails loudly on a verify too old to list its gating findings", () => {
    project = createSyntheticProject()
    stubNpx(`echo '{"ok": true, "findings": {"total": 0}}'`)
    const result = runHook()
    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/could not run/)
  })
})
