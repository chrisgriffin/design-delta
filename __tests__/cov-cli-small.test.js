/**
 * cov-cli-small.test.js — the small `src/cli/` modules' remaining paths:
 * `flags.mjs`'s spec-less parse, `staged.mjs`'s failure messages and its
 * cwd default, `gather-health-score.mjs` over an audit payload with no
 * findings or counts, `is-new.mjs`'s contract-id resolution, and
 * `contracts.mjs`'s path-less diagnostic and absent global options.
 *
 * Every case drives a real input: a synthetic project on disk, a git repo
 * in a temp dir, or a root that does not exist. The blank-stderr case of
 * `staged.mjs` needs a mock and lives in `cov-cli-staged-blank-stderr`.
 */

import { execFileSync } from "node:child_process"
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { runContracts } from "../src/cli/commands/contracts.mjs"
import { parseFlags } from "../src/cli/flags.mjs"
import { gatherHealthScore } from "../src/cli/gather-health-score.mjs"
import { markIsNew } from "../src/cli/is-new.mjs"
import { stagedFileScope } from "../src/cli/staged.mjs"
import { resolveRunConfig } from "../src/core/config.mjs"
import { createProgress } from "../src/core/progress.mjs"
import { loadContracts } from "../src/spec/contracts.mjs"
import { buildEntityStates } from "../src/cli/commands/snapshot.mjs"
import {
  createSyntheticProject,
  SYNTHETIC_PATHS,
} from "./helpers/synthetic-project.mjs"

function capture() {
  const writes = []
  return {
    stream: { write: chunk => (writes.push(chunk), true) },
    text: () => writes.join(""),
  }
}

async function inDir(dir, fn) {
  const cwd = process.cwd()
  process.chdir(dir)
  try {
    return await fn()
  } finally {
    process.chdir(cwd)
  }
}

describe("parseFlags with no spec", () => {
  it("rejects every flag and every bare token, and sets no positional list", () => {
    const { opts, errors } = parseFlags(["--json", "file.txt", "-"])
    expect(opts).toEqual({})
    expect(errors).toEqual([
      'Unknown argument "--json".',
      'Unknown argument "file.txt".',
      'Unknown argument "-".',
    ])
  })
})

describe("stagedFileScope", () => {
  let dir
  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), "design-delta-staged-")))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it("defaults its root to the working directory", async () => {
    execFileSync("git", ["init", "-q"], { cwd: dir, stdio: "ignore" })
    writeFileSync(join(dir, "a.txt"), "a\n")
    writeFileSync(join(dir, "b.txt"), "b\n")
    execFileSync("git", ["add", "-f", "--", "a.txt"], {
      cwd: dir,
      stdio: "ignore",
    })

    const scope = await inDir(dir, () => stagedFileScope())
    expect(scope.size).toBe(1)
    expect(scope.includes("a.txt")).toBe(true)
    expect(scope.includes(join(dir, "a.txt"))).toBe(true)
    expect(scope.includes("b.txt")).toBe(false)
  })

  it("names the spawn failure when git never ran and so wrote no stderr", () => {
    // A root that does not exist: git is never started, so the error
    // carries no stderr and its own message is the detail.
    expect(stagedFileScope(join(dir, "missing"))).toEqual({
      error:
        "--staged: could not read the staged file list (spawnSync git ENOENT)",
    })
  })
})

describe("gatherHealthScore over an audit payload with no findings or counts", () => {
  it("reads the missing lists as empty and has no score", async () => {
    const project = createSyntheticProject()
    try {
      const stderr = capture()
      const score = await inDir(project.root, () =>
        gatherHealthScore(
          {},
          {
            io: { stdout: capture().stream, stderr: stderr.stream },
            globalOpts: { config: project.configPath },
            bus: createProgress(),
          },
        ),
      )
      expect(stderr.text()).toBe("")
      expect(score).toEqual({
        total: null,
        pillars: {
          valueDiscipline: null,
          tokenHealth: null,
          consistency: null,
          criticalIssues: null,
        },
        reason: "no style was compared with a contract",
      })
    } finally {
      project.cleanup()
    }
  })
})

describe("markIsNew", () => {
  let project
  let config
  let contracts
  let current
  beforeEach(() => {
    project = createSyntheticProject()
    ;({ config } = resolveRunConfig(project.configPath))
    contracts = loadContracts(config, { root: project.root }).contracts
    current = buildEntityStates(contracts, {
      root: project.root,
      config,
    }).entities
  })
  afterEach(() => project.cleanup())

  const mark = (findings, prior) =>
    markIsNew(findings, prior, contracts, { root: project.root, config })

  const finding = (entity, extra = {}) => ({
    ruleId: "anatomy/element-missing",
    surface: "anatomy",
    entity,
    ...extra,
  })

  it("returns the findings untouched when there is no prior state", () => {
    const findings = [finding("badge")]
    expect(mark(findings, null)).toBe(findings)
  })

  it("resolves `<id>.<element>` and `<id>:<selector>` entities to their contract", () => {
    const prior = {
      entities: { "component:badge": current["component:badge"] },
    }
    const out = mark(
      [
        finding("badge.root"),
        finding("badge:hover"),
        // The first "." names no contract ("badge:" is not an id), so the
        // ":" separator is tried next.
        finding("badge:.label"),
        finding("field.root"),
      ],
      prior,
    )
    expect(out.map(f => f.isNew)).toEqual([false, false, false, true])
  })

  it("leaves an entity that resolves to no contract id unmarked", () => {
    const out = mark(
      [finding("nothing.root"), finding(".badge"), finding("nothing:x")],
      { entities: {} },
    )
    for (const f of out) expect(f).not.toHaveProperty("isNew")
  })

  it("leaves a contract whose component cannot be read unmarked", () => {
    const broken = contracts.map(entry =>
      entry.id === "badge"
        ? {
            ...entry,
            contract: {
              ...entry.contract,
              sources: {
                ...entry.contract.sources,
                code: { path: "src/ui/badge/missing.tsx" },
              },
            },
          }
        : entry,
    )
    const out = markIsNew([finding("badge")], { entities: {} }, broken, {
      root: project.root,
      config,
    })
    expect(out[0]).not.toHaveProperty("isNew")
  })

  it("marks a changed code hash or spec hash new, and a state with no entities map new", () => {
    const base = current["component:badge"]
    const withPrior = prior => mark([finding("badge")], prior)[0].isNew
    expect(withPrior({ entities: { "component:badge": base } })).toBe(false)
    expect(
      withPrior({
        entities: { "component:badge": { ...base, codeHash: "x" } },
      }),
    ).toBe(true)
    expect(
      withPrior({
        entities: { "component:badge": { ...base, specHash: "x" } },
      }),
    ).toBe(true)
    expect(withPrior({})).toBe(true)
  })

  it("never resolves a token or a stale-exemption entity, whatever it shares a prefix with", () => {
    const out = mark(
      [
        { ruleId: "tokens/x", surface: "tokens", entity: "badge.bg" },
        {
          ruleId: "coverage/stale-exemption",
          surface: "coverage",
          entity: "badge",
        },
      ],
      { entities: {} },
    )
    for (const f of out) expect(f).not.toHaveProperty("isNew")
  })
})

describe("runContracts", () => {
  it("renders a diagnostic with no in-document path without a location prefix", () => {
    const project = createSyntheticProject()
    try {
      writeFileSync(
        join(project.root, SYNTHETIC_PATHS.contractsDir, "broken.spec.json"),
        "{ not json",
      )
      const stdout = capture()
      const code = runContracts([], {
        io: { stdout: stdout.stream, stderr: capture().stream },
        globalOpts: { config: project.configPath },
        bus: createProgress(),
      })
      expect(code).toBe(1)
      expect(stdout.text()).toMatch(
        /\n {2}FAIL {2}specs\/broken\.spec\.json\n {8}\[invalid-json\] invalid JSON in /,
      )
    } finally {
      project.cleanup()
    }
  })

  it("reads the default config from the working directory when no global options are passed", async () => {
    const project = createSyntheticProject()
    try {
      const stdout = capture()
      const code = await inDir(project.root, () =>
        runContracts(["--json"], {
          io: { stdout: stdout.stream, stderr: capture().stream },
        }),
      )
      expect(code).toBe(0)
      const result = JSON.parse(stdout.text())
      expect(result.contractsDir).toBe(SYNTHETIC_PATHS.contractsDir)
      expect(result.contracts.map(c => c.id)).toEqual(["badge", "field"])
    } finally {
      project.cleanup()
    }
  })
})
