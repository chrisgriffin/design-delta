/**
 * cov-cli-decide.test.js — `decide` paths `cli-decide.test.js` leaves open,
 * each through a real project on disk: the refusals before any page is made,
 * the request handler's other answers, the served page's failure modes, the
 * contract-owner pile, a done design-token entry, the "nothing is waiting"
 * line, and `saveAnswers`' own refusals.
 *
 * The design provider is named through `listProviders()`, never spelled out
 * here: only a provider's own tests may name one.
 */

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  handleDecideRequest,
  runDecide,
  saveAnswers,
} from "../src/cli/commands/decide.mjs"
import { EMPTY_DECISIONS_FILE, buildDecisions } from "../src/core/decisions.mjs"
import { listProviders } from "../src/providers/index.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"

const PROVIDER = { design: { provider: listProviders()[0] } }

function streams() {
  const out = []
  const err = []
  return {
    io: {
      stdout: { write: c => (out.push(c), true) },
      stderr: { write: c => (err.push(c), true) },
    },
    out: () => out.join(""),
    err: () => err.join(""),
  }
}

let project
afterEach(() => project?.cleanup())

async function inRoot(fn) {
  const cwd = process.cwd()
  process.chdir(project.root)
  try {
    return await fn()
  } finally {
    process.chdir(cwd)
  }
}

async function decide(
  argv,
  ctx = { globalOpts: { config: project.configPath } },
) {
  const s = streams()
  const code = await inRoot(() => runDecide(argv, { io: s.io, ...ctx }))
  return { code, stdout: s.out(), stderr: s.err() }
}

const decisionsPath = () =>
  join(project.root, project.config.paths.decisionsFile)

describe("decide refuses before it reads anything", () => {
  it("an unknown flag", async () => {
    project = createSyntheticProject()
    const { code, stderr } = await decide(["--serve-forever"])
    expect(code).toBe(1)
    expect(stderr).toBe(
      'design-delta decide: Unknown argument "--serve-forever".\n',
    )
  })

  it("a --config that names no file", async () => {
    project = createSyntheticProject()
    const { code, stderr } = await decide(["--json"], {
      globalOpts: { config: "missing.json" },
    })
    expect(code).toBe(1)
    expect(stderr).toBe("design-delta decide: no config at missing.json\n")
  })

  it("an audit that cannot answer", async () => {
    project = createSyntheticProject({
      rules: { "tokens/no-such-rule": "off" },
    })
    const { code, stdout, stderr } = await decide(["--json"])
    expect(code).toBe(1)
    expect(stdout).toBe("")
    expect(stderr).toMatch(/^design-delta audit: .*tokens\/no-such-rule/)
    expect(stderr).toMatch(
      /design-delta decide: the audit produced no readable result\n$/,
    )
  })

  it("a decisions file that is not a file", async () => {
    project = createSyntheticProject()
    mkdirSync(decisionsPath(), { recursive: true })
    const { code, stderr } = await decide(["--json"])
    expect(code).toBe(1)
    expect(stderr).toMatch(
      new RegExp(
        `design-delta decide: could not read ${decisionsPath()}: EISDIR`,
      ),
    )
  })

  it("a decisions file that fails its schema", async () => {
    project = createSyntheticProject()
    writeFileSync(decisionsPath(), JSON.stringify({ version: 2, entries: [] }))
    const { code, stderr } = await decide(["--json"])
    expect(code).toBe(1)
    expect(stderr).toMatch(
      new RegExp(`design-delta decide: invalid ${decisionsPath()}:\\n {2}- `),
    )
  })
})

describe("paths decide resolves", () => {
  it("reads the default config from the working directory with no global options", async () => {
    project = createSyntheticProject()
    const viaDefault = await decide(["--json"], {})
    const viaFlag = await decide(["--json"])
    expect(viaDefault.code).toBe(0)
    expect(viaDefault.stdout).toBe(viaFlag.stdout)
  })

  it("resolves a relative --config and --apply against the working directory", async () => {
    project = createSyntheticProject()
    const { decisions } = JSON.parse((await decide(["--json"])).stdout)
    writeFileSync(
      join(project.root, "answers.json"),
      JSON.stringify({
        version: 1,
        answers: [{ id: decisions[0].id, answer: "waive", reason: "later" }],
      }),
    )
    const { code, stderr } = await decide(["--apply", "answers.json"], {
      globalOpts: { config: "design-delta.json" },
    })
    expect(code).toBe(0)
    expect(stderr).toBe(
      `design-delta decide: waive ${decisions[0].ruleId} (1 entity) → design-delta.json\n`,
    )
  })

  it("names an --apply file it cannot read", async () => {
    project = createSyntheticProject()
    const { code, stderr } = await decide(["--apply", "no-answers.json"])
    expect(code).toBe(1)
    expect(stderr).toMatch(
      /^design-delta decide: could not read no-answers\.json: ENOENT/,
    )
  })

  it("keeps an absolute paths.decisionsFile where it is", async () => {
    const elsewhere = mkdtempSync(join(tmpdir(), "design-delta-decisions-"))
    try {
      const file = join(elsewhere, "decisions.json")
      project = createSyntheticProject({ paths: { decisionsFile: file } })
      const { decisions } = JSON.parse((await decide(["--json"])).stdout)
      writeFileSync(
        join(project.root, "answers.json"),
        JSON.stringify({
          version: 1,
          answers: [{ id: decisions[0].id, answer: "fix-code" }],
        }),
      )
      const { code, stderr } = await decide([
        "--apply",
        join(project.root, "answers.json"),
      ])
      expect(code).toBe(0)
      expect(stderr).toContain(`→ ${file}\n`)
      expect(JSON.parse(readFileSync(file, "utf8")).entries).toHaveLength(1)
    } finally {
      rmSync(elsewhere, { recursive: true, force: true })
    }
  })

  it("writes --no-serve --out under the working directory, and says when it cannot", async () => {
    project = createSyntheticProject()
    const { code, stderr } = await decide([
      "--no-serve",
      "--no-timestamp",
      "--out",
      "pages/decide.html",
    ])
    expect(code).toBe(0)
    expect(stderr).toMatch(/^wrote pages\/decide\.html: 1 decision\(s\);/)
    expect(
      readFileSync(join(project.root, "pages/decide.html"), "utf8"),
    ).toMatch(/^<!doctype html>/)

    writeFileSync(join(project.root, "taken"), "a file\n")
    const refused = await decide(["--no-serve", "--out", "taken/decide.html"])
    expect(refused.code).toBe(1)
    expect(refused.stderr).toMatch(
      /^design-delta decide: could not write taken\/decide\.html: (ENOTDIR|EEXIST)/,
    )
  })
})

describe("what decide reports", () => {
  it("counts every entity of a decision answered at once", async () => {
    project = createSyntheticProject({
      tokens: {
        acme: { color: { extra: { $type: "color", $value: "#123456" } } },
      },
    })
    const { decisions } = JSON.parse((await decide(["--json"])).stdout)
    const target = decisions.find(d => d.ruleId === "tokens/token-unreferenced")
    expect(target.entities).toEqual(["acme.color.danger", "acme.color.extra"])
    writeFileSync(
      join(project.root, "answers.json"),
      JSON.stringify({
        version: 1,
        answers: [{ id: target.id, answer: "accept", reason: "kept" }],
      }),
    )
    const { stderr } = await decide([
      "--apply",
      join(project.root, "answers.json"),
    ])
    expect(stderr).toContain("accept tokens/token-unreferenced (2 entities)")
  })

  it("routes a code finding on a contract that failed to load to the contract's owner", async () => {
    project = createSyntheticProject()
    const before = JSON.parse((await decide(["--json"])).stdout)
    const mismatch = f => f.ruleId === "components/enum-values-mismatch"
    expect(before.code.filter(mismatch)).toHaveLength(1)
    expect(before.decisions.filter(mismatch)).toEqual([])

    // A second file claiming `badge`'s id, one that is not JSON at all, and
    // one that is JSON but declares no id.
    const badge = readFileSync(project.paths.components.badge.contract, "utf8")
    writeFileSync(
      join(project.paths.contractsDir, "badge-copy.spec.json"),
      badge,
    )
    writeFileSync(join(project.paths.contractsDir, "broken.spec.json"), "{ no")
    writeFileSync(join(project.paths.contractsDir, "listed.spec.json"), "[]\n")

    const after = JSON.parse((await decide(["--json"])).stdout)
    expect(after.code.filter(mismatch)).toEqual([])
    const routed = after.decisions.filter(mismatch)
    expect(routed).toHaveLength(1)
    expect(routed[0].pile).toBe("contract")
    expect(routed[0].entities).toEqual(['badge {"prop":"size"}'])
  })

  it("marks a design-pile token entry done once the design tokens were read, and lists each gather date once", async () => {
    const gatheredAt = "2026-01-02T03:04:05.000Z"
    project = createSyntheticProject({
      ...PROVIDER,
      designComponents: { provenance: { gatheredAt } },
      designTokens: { provenance: { gatheredAt } },
    })
    const entry = {
      id: "000000000000",
      ruleId: "tokens/design-token-unmatched",
      pile: "design",
      entities: ["long.gone"],
      answer: "change-design",
    }
    writeFileSync(
      decisionsPath(),
      JSON.stringify({ version: 1, entries: [entry] }),
    )
    const result = JSON.parse((await decide(["--json"])).stdout)
    expect(result.done).toEqual([entry])
    expect(result.snapshots).toEqual([gatheredAt])
  })

  it("says nothing is waiting, and how many findings code can fix, when no decision is left", async () => {
    project = createSyntheticProject({
      exemptions: {
        "tokens/token-unreferenced": [
          { entity: "acme.color.danger", decision: "accepted", reason: "kept" },
        ],
      },
    })
    const { code, stdout } = await decide([])
    expect(code).toBe(0)
    expect(stdout).toBe(
      "design-delta decide: nothing is waiting on you; 1 finding(s) can be fixed in code without a decision\n",
    )
  })

  it("says only that nothing is waiting when code has nothing to fix either", async () => {
    const root = mkdtempSync(join(tmpdir(), "design-delta-empty-"))
    project = {
      root,
      cleanup: () => rmSync(root, { recursive: true, force: true }),
    }
    writeFileSync(join(root, "design-delta.json"), "{}\n")
    const { code, stdout } = await decide([], {
      globalOpts: { config: join(root, "design-delta.json") },
    })
    expect(code).toBe(0)
    expect(stdout).toBe("design-delta decide: nothing is waiting on you\n")
  })
})

describe("handleDecideRequest", () => {
  const ctx = {
    page: "<p>page</p>",
    token: "t",
    port: 4000,
    onAnswers: () => ({ written: [], done: [] }),
  }
  const host = "127.0.0.1:4000"

  it("refuses a request with no Host header", () => {
    expect(
      handleDecideRequest(
        { method: "GET", url: "/", headers: {}, body: "" },
        ctx,
      ).status,
    ).toBe(421)
  })

  it("serves the page at /index.html too", () => {
    const response = handleDecideRequest(
      { method: "GET", url: "/index.html", headers: { host }, body: "" },
      ctx,
    )
    expect(response.status).toBe(200)
    expect(response.body).toBe("<p>page</p>")
  })

  it("refuses a post with no content type, and one whose body is not JSON", () => {
    const post = (headers, body) =>
      handleDecideRequest(
        {
          method: "POST",
          url: "/answers",
          headers: { host, "x-design-delta-token": "t", ...headers },
          body,
        },
        ctx,
      )
    const untyped = post({}, "{}")
    expect(untyped.status).toBe(415)
    const garbled = post({ "content-type": "application/json" }, "{ no")
    expect(garbled.status).toBe(400)
    expect(JSON.parse(garbled.body)).toEqual({
      errors: ["the body is not JSON"],
    })
  })

  it("answers anything else with 404", () => {
    const response = handleDecideRequest(
      { method: "DELETE", url: "/answers", headers: { host }, body: "" },
      ctx,
    )
    expect(response.status).toBe(404)
    expect(JSON.parse(response.body)).toEqual({ errors: ["not found"] })
  })
})

describe("the served page", () => {
  async function waitForUrl(s) {
    for (let i = 0; i < 400; i++) {
      const url = s.out().match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0]
      if (url) return url
      await new Promise(r => setTimeout(r, 25))
    }
    throw new Error("decide never served")
  }

  it("drops a post larger than a megabyte and keeps serving until stopped", async () => {
    project = createSyntheticProject()
    const s = streams()
    await inRoot(async () => {
      const running = runDecide(["--port", "0"], {
        io: s.io,
        globalOpts: { config: project.configPath },
      })
      const url = await waitForUrl(s)
      await expect(
        fetch(`${url}answers`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "x".repeat(1024 * 1024 + 1),
        }),
      ).rejects.toThrow()
      expect((await fetch(url)).status).toBe(200)
      process.emit("SIGINT")
      expect(await running).toBe(130)
    })
    expect(existsSync(decisionsPath())).toBe(false)
  })

  it("exits 1 when the port is taken", async () => {
    project = createSyntheticProject()
    const blocker = createServer()
    await new Promise(r => blocker.listen(0, "127.0.0.1", r))
    try {
      const { port } = blocker.address()
      const { code, stderr } = await decide(["--port", String(port)])
      expect(code).toBe(1)
      expect(stderr).toMatch(
        /^design-delta decide: could not serve: listen EADDRINUSE/,
      )
      expect(process.listenerCount("SIGINT")).toBe(0)
    } finally {
      await new Promise(r => blocker.close(r))
    }
  })
})

describe("saveAnswers refuses", () => {
  const finding = {
    ruleId: "tokens/token-unreferenced",
    severity: "review",
    surface: "tokens",
    side: "code",
    entity: "brand.red",
    message: "unused",
  }
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "design-delta-save-"))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  function state(overrides) {
    const { decisions } = buildDecisions({ findings: [finding] })
    return {
      config: {},
      configPath: join(dir, "design-delta.json"),
      configText: null,
      configLabel: "design-delta.json",
      decisionsFile: EMPTY_DECISIONS_FILE,
      decisionsPath: join(dir, "decisions.json"),
      decisionsText: null,
      decisionsLabel: "decisions.json",
      decisions,
      done: [],
      ...overrides,
    }
  }
  const accept = s => ({
    version: 1,
    answers: [{ id: s.decisions[0].id, answer: "accept", reason: "kept" }],
  })

  it("a config that can no longer be read, as changed on disk", () => {
    mkdirSync(join(dir, "design-delta.json"))
    const s = state({ configText: "{}\n" })
    expect(saveAnswers(s, accept(s)).errors[0]).toMatch(
      /^design-delta\.json changed on disk since decide started/,
    )
  })

  it("a state that cannot be answered against, with the error's own message", () => {
    const s = state()
    const answers = accept(s)
    const result = saveAnswers({ ...s, decisions: null }, answers)
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toMatch(/null/)
  })

  it("a config it cannot write, naming why", () => {
    writeFileSync(join(dir, "taken"), "a file\n")
    const s = state({ configPath: join(dir, "taken", "design-delta.json") })
    const result = saveAnswers(s, accept(s))
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toMatch(/^could not write: (ENOTDIR|EEXIST)/)
    expect(existsSync(join(dir, "decisions.json"))).toBe(false)
  })
})
