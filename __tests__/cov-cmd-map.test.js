/**
 * cov-cmd-map.test.js — the `design-delta map` renderings `cli-map.test.js`
 * does not reach: a components surface `audit` skipped (the project's own
 * `typescript` is a major the engine does not support), and the caveat line
 * for findings hidden by `exemptions`.
 */

import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { runMap } from "../src/cli/commands/map.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"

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

async function map(project, argv = []) {
  const c = capture()
  const code = await runMap(argv, {
    io: c.io,
    globalOpts: { config: project.configPath },
  })
  return { code, stdout: c.out(), stderr: c.err() }
}

async function withProject(overrides, fn) {
  const project = createSyntheticProject(overrides)
  const cwd = process.cwd()
  process.chdir(project.root)
  try {
    return await fn(project)
  } finally {
    process.chdir(cwd)
    project.cleanup()
  }
}

// A `typescript` in the project's own node_modules whose major is outside
// the engine's peer range: the components census declines it with a stated
// reason rather than reading types with it.
function installUnsupportedTypeScript(root) {
  const dir = join(root, "node_modules", "typescript")
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: "typescript", version: "99.0.0", main: "index.js" }),
  )
  writeFileSync(
    join(dir, "index.js"),
    'module.exports = { version: "99.0.0" }\n',
  )
}

describe("map — a skipped components surface", () => {
  it("reports components: null with the reason, and says so in the human output", async () => {
    await withProject({}, async project => {
      installUnsupportedTypeScript(project.root)

      const json = await map(project, ["--json"])
      expect(json.code).toBe(0)
      const payload = JSON.parse(json.stdout)
      expect(payload.components).toBeNull()
      expect(payload.skipped.components).toMatch(/typescript/i)

      const text = await map(project)
      expect(text.code).toBe(0)
      expect(text.stdout).toContain(
        `components: skipped — ${payload.skipped.components}\n`,
      )
    })
  })
})

describe("map — exempted findings", () => {
  it("the human output carries the caveat count", async () => {
    await withProject(
      { exemptions: { "tokens/token-unreferenced": ["acme.color.danger"] } },
      async project => {
        const json = JSON.parse((await map(project, ["--json"])).stdout)
        expect(json.exempted).toBe(1)

        const { code, stdout } = await map(project)
        expect(code).toBe(0)
        expect(stdout).toContain(
          '  (1 finding(s) hidden by `exemptions` — some "contracted"/"not flagged unreferenced" entities above may be exempted rather than confirmed clean)\n',
        )
      },
    )
  })
})

describe("map — human output for a draft contract", () => {
  it("lists a contract with no code path under draft", async () => {
    await withProject(
      {
        components: [
          {
            name: "sample-card",
            tsx: "export function SampleCard() { return null }\n",
            contract: {
              id: "sample-card",
              title: "SampleCard",
              sources: {},
            },
          },
        ],
      },
      async project => {
        const { code, stdout } = await map(project)
        expect(code).toBe(0)
        expect(stdout).toContain("  draft: sample-card\n")
      },
    )
  })
})

describe("map — a config it cannot load", () => {
  it("exits 1 with the config error and prints nothing", async () => {
    const c = capture()
    const missing = "/nonexistent-design-delta-config/design-delta.json"
    const code = await runMap([], {
      io: c.io,
      globalOpts: { config: missing },
    })
    expect(code).toBe(1)
    expect(c.out()).toBe("")
    expect(c.err()).toBe(`design-delta map: no config at ${missing}\n`)
  })
})
