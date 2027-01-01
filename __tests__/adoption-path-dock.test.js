/**
 * adoption-path-dock.test.js — the hook `design-delta dock` generates, run
 * end to end against the real CLI in a synthetic project (#148).
 *
 * The hook runs after every agent edit, so what it must get right is which
 * edits it blocks: only drift new against a baseline, each finding named by
 * rule and entity, and never a silent pass when verify could not run.
 *
 * `npx` is a stub on `PATH` that runs this checkout's own CLI, so the hook
 * runs unchanged and reads what `verify --json` really writes; the project
 * has this checkout installed, which the hook looks for first (#317).
 */

import { spawnSync } from "node:child_process"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { renderHookTemplate } from "../src/cli/commands/dock.mjs"
import { installEngine } from "./helpers/installed-engine.mjs"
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

/**
 * Runs the hook as its wiring comment does: `--before-edit` for the
 * PreToolUse entry, no flag after an edit or by hand. With `command`, runs
 * that wired command in a shell instead, as Claude Code does (#239).
 */
function runHook({
  dir = ".claude",
  cwd = ".",
  args = [],
  root = project.root,
  command,
} = {}) {
  const hook = join(root, dir, "hooks/design-delta-verify.mjs")
  mkdirSync(dirname(hook), { recursive: true })
  writeFileSync(hook, renderHookTemplate(dir))
  installEngine(root)
  const [file, argv, path] = command
    ? ["/bin/sh", ["-c", command], `${bin}:${dirname(process.execPath)}`]
    : [process.execPath, [hook, ...args], bin]
  return spawnSync(file, argv, {
    cwd: join(root, cwd),
    encoding: "utf8",
    env: { ...process.env, PATH: path, CLAUDE_PROJECT_DIR: root },
  })
}

/** The `"command"` values the header wires, PreToolUse's first. */
function wiredCommands(dir) {
  const quoted = /"command": ("(?:[^"\\]|\\.)*")/g
  return [...renderHookTemplate(dir).matchAll(quoted)].map(([, value]) =>
    JSON.parse(value),
  )
}

/** The hook before an edit, which records the baseline on a fresh checkout. */
const beforeEdit = () => runHook({ args: ["--before-edit"] })

/** Sets one top-level key of the project's config, or removes it. */
function setConfig(name, value) {
  const config = JSON.parse(readFileSync(project.configPath, "utf8"))
  if (value) config[name] = value
  else delete config[name]
  writeFileSync(project.configPath, JSON.stringify(config, null, 2))
}

const setRules = rules => setConfig("rules", rules)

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

    const first = beforeEdit()
    expect(first.status).toBe(0)
    expect(existsSync(join(project.root, BASELINE))).toBe(true)

    const unchanged = runHook()
    expect(unchanged.status).toBe(0)
    expect(unchanged.stderr).not.toContain("introduced")
  })

  it("blocks the first edit's own drift when nothing recorded a baseline before it (#229)", () => {
    project = createSyntheticProject({ rules: { [RULE]: "off" } })
    realNpx()

    setRules(null)
    const edit = runHook()
    expect(edit.status).toBe(2)
    expect(edit.stderr).toMatch(new RegExp(`${RULE}\\s+\\S*badge`))
    expect(edit.stderr).toContain("--before-edit")

    // Told once: recorded now, it blocks no later edit.
    expect(runHook().status).toBe(0)
  })

  it("never blocks an edit before it happens, even when verify cannot run", () => {
    project = createSyntheticProject()
    expect(beforeEdit().status).toBe(0)
    expect(existsSync(join(project.root, BASELINE))).toBe(false)
    expect(runHook().stderr).toMatch(/could not run/)
  })

  it("never blocks an edit before it happens, even when its baseline cannot be kept", () => {
    project = createSyntheticProject()
    realNpx()
    // A file where the baseline's directory goes: it can be neither read nor written.
    writeFileSync(join(project.root, dirname(BASELINE)), "")
    expect(beforeEdit().status).toBe(0)
    const edit = runHook()
    expect(edit.status).toBe(2)
    expect(edit.stderr).toContain(BASELINE)
  })

  it("blocks the first edit's own drift and names its rule and entity, until it is fixed (#229)", () => {
    // verify passes before the first edit; the edit adds the finding (#229).
    project = createSyntheticProject({ rules: { [RULE]: "off" } })
    realNpx()
    expect(beforeEdit().status).toBe(0)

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
    expect(beforeEdit().status).toBe(0)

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

const setMissingBaseline = value =>
  setConfig("hook", value && { missingBaseline: value })

describe("the dock hook when a missing baseline means empty (#238)", () => {
  beforeEach(() => {
    // verify passes; then drift arrives where the hook never sees it.
    project = createSyntheticProject({ rules: { [RULE]: "off" } })
    realNpx()
  })

  it("blocks drift made before the first hook run, until it is fixed", () => {
    setMissingBaseline("empty")
    setRules(null)

    expect(beforeEdit().status).toBe(0)
    expect(existsSync(join(project.root, BASELINE))).toBe(false)

    const edit = runHook()
    expect(edit.status).toBe(2)
    expect(edit.stderr).toContain("introduced since the last check")
    expect(edit.stderr).toMatch(new RegExp(`${RULE}\\s+\\S*badge`))

    // Never absorbed: every later edit still names it.
    const again = runHook()
    expect(again.status).toBe(2)
    expect(again.stderr).toMatch(new RegExp(`${RULE}\\s+\\S*badge`))

    setRules({ [RULE]: "off" })
    expect(runHook().status).toBe(0)
    expect(readFileSync(join(project.root, BASELINE), "utf8")).toBe("[]\n")
  })

  it("reads the setting from a config saved with a byte-order mark", () => {
    setMissingBaseline("empty")
    setRules(null)
    const text = readFileSync(project.configPath, "utf8")
    writeFileSync(project.configPath, "\uFEFF" + text)
    expect(beforeEdit().status).toBe(0)
    expect(runHook().status).toBe(2)
  })

  it("lets through drift a baseline file already holds", () => {
    setRules(null)
    expect(beforeEdit().status).toBe(0)
    setMissingBaseline("empty")
    expect(runHook().status).toBe(0)
  })

  it.each([
    ["unset", null],
    ['"record"', "record"],
  ])(
    "records the drift before the first edit when it is %s, as 0.32.1 did",
    (_, value) => {
      setMissingBaseline(value)
      setRules(null)
      expect(beforeEdit().status).toBe(0)
      expect(existsSync(join(project.root, BASELINE))).toBe(true)
      expect(runHook().status).toBe(0)
    },
  )
})

describe.each([".claude", "nested/agent-config"])(
  "the dock hook from a subfolder (#232), written under %s",
  dir => {
    beforeEach(() => {
      project = createSyntheticProject({ rules: { [RULE]: "off" } })
      mkdirSync(join(project.root, "app"))
      realNpx()
    })

    it("blocks the edit it blocks from the root", () => {
      expect(runHook({ dir, cwd: "app" }).status).toBe(0)

      setRules(null)
      const fromApp = runHook({ dir, cwd: "app" })
      expect(fromApp.status).toBe(2)
      expect(fromApp.stderr).toContain(RULE)
      expect(runHook({ dir }).status).toBe(2)
      expect(runHook({ dir, cwd: "app" }).status).toBe(2)
    })

    it("records the root's baseline, and none in the subfolder", () => {
      setRules(null)
      const args = ["--before-edit"]
      expect(runHook({ dir, cwd: "app", args }).status).toBe(0)
      expect(existsSync(join(project.root, "app/.design-delta"))).toBe(false)
      const recorded = readFileSync(join(project.root, BASELINE), "utf8")

      rmSync(join(project.root, BASELINE))
      expect(runHook({ dir, args }).status).toBe(0)
      expect(readFileSync(join(project.root, BASELINE), "utf8")).toBe(recorded)
      expect(recorded).toContain(RULE)
    })

    it.each(["app", "."])(
      "hook wiring works from a subfolder and the root, run from %s (#239)",
      cwd => {
        const [before, after] = wiredCommands(dir)
        setRules(null)
        const recorded = runHook({ dir, cwd, command: before })
        expect(recorded.stderr).toBe("")
        expect(recorded.status).toBe(0)
        expect(readFileSync(join(project.root, BASELINE), "utf8")).toContain(
          RULE,
        )

        rmSync(join(project.root, BASELINE))
        const blocked = runHook({ dir, cwd, command: after })
        expect(blocked.status).toBe(2)
        expect(blocked.stderr).toContain(RULE)
      },
    )
  },
)

// The root comes from the path the hook was run by, never a realpath or URL
// text (#234): a symlinked folder, a project reached by a path holding `#`
// or `%`, and a `--dir` outside the project are one class.
describe("the dock hook's root, from the path it was run by (#232)", () => {
  beforeEach(() => {
    project = createSyntheticProject({ rules: { [RULE]: "off" } })
    mkdirSync(join(project.root, "app"))
    realNpx()
  })

  function expectRootRun(options) {
    setRules(null)
    const args = ["--before-edit"]
    expect(runHook({ ...options, cwd: "app", args }).status).toBe(0)
    expect(existsSync(join(project.root, "app/.design-delta"))).toBe(false)
    expect(readFileSync(join(project.root, BASELINE), "utf8")).toContain(RULE)
    rmSync(join(project.root, BASELINE))
    const after = runHook({ ...options, cwd: "app" })
    expect(after.status).toBe(2)
    expect(after.stderr).toContain(RULE)
  }

  it("keeps a symlinked .claude's place, not its target's", () => {
    mkdirSync(join(project.root, "dot/claude"), { recursive: true })
    symlinkSync("dot/claude", join(project.root, ".claude"))
    expectRootRun({})
    expect(existsSync(join(project.root, "dot/.design-delta"))).toBe(false)
  })

  it.each(["ui#2", "ui%41"])("runs from a project folder named %s", name => {
    const parent = mkdtempSync(join(tmpdir(), "design-delta-name-"))
    const real = join(parent, name)
    try {
      renameSync(project.root, real)
      symlinkSync(real, project.root)
      expectRootRun({ root: real })
      expectRootRun({})
    } finally {
      rmSync(project.root, { force: true })
      renameSync(real, project.root)
      rmSync(parent, { recursive: true, force: true })
    }
  })

  it.each(["../shared/.claude", "a/../../shared/.claude", "/abs/.claude"])(
    "names no folder under a --dir outside the project (%s)",
    dir => {
      const elsewhere = mkdtempSync(join(tmpdir(), "design-delta-cwd-"))
      const cwd = process.cwd()
      try {
        const here = renderHookTemplate(dir)
        process.chdir(elsewhere)
        expect(renderHookTemplate(dir)).toBe(here)
        expect(here).not.toContain("process.chdir(resolve(")
        expect(here).toContain("process.chdir(process.env.CLAUDE_PROJECT_DIR)")
      } finally {
        process.chdir(cwd)
        rmSync(elsewhere, { recursive: true, force: true })
      }
    },
  )
})

// A --dir leaving the project, wired through CLAUDE_PROJECT_DIR, started
// verify in the shell's folder: no contract loaded and the edit passed.
describe("the dock hook under a --dir outside the project, from a subfolder", () => {
  let parent
  let real
  const dir = "../outside"

  beforeEach(() => {
    project = createSyntheticProject({ rules: { [RULE]: "off" } })
    mkdirSync(join(project.root, "app"))
    realNpx()
    parent = mkdtempSync(join(tmpdir(), "design-delta-outside-"))
    real = join(parent, "project")
    renameSync(project.root, real)
    symlinkSync(real, project.root)
  })

  afterEach(() => {
    rmSync(project.root, { force: true })
    renameSync(real, project.root)
    rmSync(parent, { recursive: true, force: true })
  })

  it.each([
    ["by path", false],
    ["by its wiring", true],
  ])("runs from the root, run %s", (_, wiredRun) => {
    const [before, after] = wiredCommands(dir)
    const run = (args, command) =>
      runHook({
        root: real,
        dir,
        cwd: "app",
        ...(wiredRun ? { command } : { args }),
      })
    setRules(null)
    const recorded = run(["--before-edit"], before)
    expect(recorded.stderr).toBe("")
    expect(recorded.status).toBe(0)
    expect(existsSync(join(real, "app/.design-delta"))).toBe(false)
    expect(readFileSync(join(real, BASELINE), "utf8")).toContain(RULE)

    rmSync(join(real, BASELINE))
    const blocked = run([], after)
    expect(blocked.status).toBe(2)
    expect(blocked.stderr).toContain(RULE)
  })
})

/** An `npx` that answers with whatever `report` the test last set. */
let reportPath
function setReport(report) {
  writeFileSync(reportPath, JSON.stringify(report))
}
function finding(entity, message) {
  return { ruleId: RULE, severity: "error", side: "design", entity, message }
}
function report({ gating = [], diagnostics = [], unchecked = [] } = {}) {
  return {
    ok: gating.length + diagnostics.length + unchecked.length === 0,
    unchecked,
    contracts: { ok: diagnostics.length === 0, diagnostics },
    findings: { gating },
  }
}
const SIZE = finding("components/badge", 'prop "size"\'s enum values disagree')
const VARIANT = finding(
  "components/badge",
  'prop "variant"\'s enum values disagree',
)

describe("the dock hook's baseline (#148)", () => {
  beforeEach(() => {
    project = createSyntheticProject()
    reportPath = join(bin, "report.json")
    // PATH holds only the stub, so it prints the report through node.
    stubNpx(
      `exec "${process.execPath}" -e 'process.stdout.write(require("fs").readFileSync(process.argv[1]))' "${reportPath}"`,
    )
  })

  it("blocks a new finding on an entity that already carries one under the same rule", () => {
    setReport(report({ gating: [SIZE] }))
    expect(beforeEdit().status).toBe(0)

    setReport(report({ gating: [SIZE, VARIANT] }))
    const result = runHook()
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('prop "variant"')
    expect(result.stderr).not.toContain('prop "size"')
  })

  it("shows a finding's advice without comparing it, so new advice blocks no edit", () => {
    const stale = (entity, advice) => ({
      ...finding(entity, `"${entity}" is never declared${advice}`),
      data: { advice },
    })
    setReport(report({ gating: [stale("--brand", ' — use "--accent"')] }))
    expect(beforeEdit().status).toBe(0)

    setReport(report({ gating: [stale("--brand", ' — use "--highlight"')] }))
    expect(runHook().status).toBe(0)

    setReport(report({ gating: [stale("--other", ' — use "--accent"')] }))
    const result = runHook()
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('never declared — use "--accent"')
  })

  it("blocks a new diagnostic in a contract that was already invalid", () => {
    const old = { file: "badge.contract.json", message: "missing name" }
    setReport(report({ diagnostics: [old] }))
    expect(beforeEdit().status).toBe(0)

    const added = { file: "badge.contract.json", message: "unknown prop type" }
    setReport(report({ diagnostics: [old, added] }))
    const result = runHook()
    expect(result.status).toBe(2)
    expect(result.stderr).toContain("unknown prop type")
  })

  it.each([
    [
      "a contract newly invalid",
      { diagnostics: [{ file: "badge.contract.json", message: "bad json" }] },
    ],
    [
      "a surface newly unchecked",
      { unchecked: [{ surface: "design", reason: "no snapshot" }] },
    ],
  ])("keeps old drift in the baseline through a run with %s", (_, narrowed) => {
    setReport(report({ gating: [SIZE] }))
    expect(beforeEdit().status).toBe(0)

    // The run checks less, so the old finding is missing from it.
    setReport(report(narrowed))
    expect(runHook().status).toBe(2)

    // Checked again, the old finding is still not new.
    setReport(report({ gating: [SIZE] }))
    expect(runHook().status).toBe(0)
  })

  it("still drops fixed drift from the baseline on a full run", () => {
    setReport(report({ gating: [SIZE] }))
    expect(beforeEdit().status).toBe(0)
    setReport(report())
    expect(runHook().status).toBe(0)
    setReport(report({ gating: [SIZE] }))
    expect(runHook().status).toBe(2)
  })

  it.each([
    ["truncated", '["a\\tb'],
    ["not a list", '{"a": 1}'],
    ["a list of non-strings", "[1, 2]"],
  ])("fails loudly on a %s baseline, never re-recording it", (_, text) => {
    setReport(report({ gating: [SIZE] }))
    const path = join(project.root, BASELINE)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)

    const result = runHook()
    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/could not run/)
    expect(result.stderr).toContain(BASELINE)
    expect(readFileSync(path, "utf8")).toBe(text)
  })

  it("leaves no temporary file beside the baseline", () => {
    setReport(report({ gating: [SIZE] }))
    expect(beforeEdit().status).toBe(0)
    const dir = dirname(join(project.root, BASELINE))
    expect(readdirSync(dir).filter(name => name.endsWith(".tmp"))).toEqual([])
  })

  it("reads a verify report larger than the default 1 MB buffer", () => {
    const many = Array.from({ length: 20000 }, (_, i) =>
      finding(`components/c${i}`, "x".repeat(100)),
    )
    setReport(report({ gating: many }))
    expect(statSync(reportPath).size).toBeGreaterThan(1024 * 1024)
    expect(beforeEdit().status).toBe(0)
    expect(existsSync(join(project.root, BASELINE))).toBe(true)
    const result = runHook()
    expect(result.stderr).not.toMatch(/could not run/)
    expect(result.status).toBe(0)
  })
})
