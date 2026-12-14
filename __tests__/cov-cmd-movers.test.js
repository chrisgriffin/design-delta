/**
 * cov-cmd-movers.test.js — the `design-delta movers` comparisons
 * `cli-movers.test.js` does not reach, against a hand-written prior
 * `state.json`: more than one hash changed on an entity, an entity the
 * current run no longer has, a state with no `entities` or `lastRun`, more
 * than one mover, and a design provider that cannot load.
 */

import { mkdirSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"

import { runMovers } from "../src/cli/commands/movers.mjs"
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

async function movers(project, argv = []) {
  const c = capture()
  const code = await runMovers(argv, {
    io: c.io,
    globalOpts: { config: project.configPath },
  })
  return { code, stdout: c.out(), stderr: c.err() }
}

async function withProject(overrides, fn) {
  const project = createSyntheticProject(overrides)
  try {
    return await fn(project)
  } finally {
    project.cleanup()
  }
}

function writeState(project, state) {
  mkdirSync(dirname(project.paths.stateFile), { recursive: true })
  writeFileSync(project.paths.stateFile, JSON.stringify(state))
}

const STALE = { codeHash: "stale-code", specHash: "stale-spec" }

describe("movers against a hand-written prior state", () => {
  it("names every changed hash, skips an entity that is gone, and pluralizes", async () => {
    await withProject({}, async project => {
      writeState(project, {
        lastRun: "2026-01-01T00:00:00.000Z",
        entities: {
          "component:field": STALE,
          "component:badge": STALE,
          "component:retired": STALE,
        },
      })
      const json = await movers(project, ["--json"])
      expect(json.code).toBe(0)
      expect(JSON.parse(json.stdout)).toEqual({
        command: "movers",
        moved: [
          {
            kind: "component",
            id: "field",
            reason: "codeHash and specHash changed",
          },
          {
            kind: "component",
            id: "badge",
            reason: "codeHash and specHash changed",
          },
        ],
        sinceRun: "2026-01-01T00:00:00.000Z",
      })

      const text = await movers(project)
      expect(text.stdout).toBe(
        "2 entities changed since 2026-01-01T00:00:00.000Z\n" +
          "  component:field — codeHash and specHash changed\n" +
          "  component:badge — codeHash and specHash changed\n",
      )
    })
  })

  it("a state with no entities and no lastRun compares nothing, since null", async () => {
    await withProject({}, async project => {
      writeState(project, {})
      const json = await movers(project, ["--json"])
      expect(JSON.parse(json.stdout)).toEqual({
        command: "movers",
        moved: [],
        sinceRun: null,
      })
      const text = await movers(project)
      expect(text.code).toBe(0)
      expect(text.stdout).toBe("no entities changed since null\n")
    })
  })

  it("says designHash is not compared when the configured provider cannot load", async () => {
    await withProject(
      { design: { provider: "acme-design-tool" } },
      async project => {
        writeState(project, { entities: {} })
        const { code, stderr } = await movers(project, ["--json"])
        expect(code).toBe(0)
        expect(stderr).toMatch(
          /^design-delta movers: designHash not compared — design\.provider "acme-design-tool" is not a known provider/,
        )
      },
    )
  })
})

describe("movers — a prior state that does not parse", () => {
  it("exits 1 naming the state file", async () => {
    await withProject({}, async project => {
      mkdirSync(dirname(project.paths.stateFile), { recursive: true })
      writeFileSync(project.paths.stateFile, "{ not json")
      const { code, stdout, stderr } = await movers(project)
      expect(code).toBe(1)
      expect(stdout).toBe("")
      expect(stderr).toMatch(
        new RegExp(
          `^design-delta movers: ${project.config.paths.stateFile.replace(/\./g, "\\.")}: .+\n$`,
        ),
      )
    })
  })
})
