/**
 * cov-cmd-snapshot.test.js — the `design-delta snapshot` paths
 * `cli-snapshot.test.js` does not reach: a contract whose code file is
 * missing, a design provider that cannot load, a configured provider with no
 * design census yet, contracts whose `sources.design` is absent or not the
 * provider's shape, and `computeComponentEntities` called with no options.
 */

import { readFileSync, rmSync } from "node:fs"

import {
  computeComponentEntities,
  runSnapshot,
} from "../src/cli/commands/snapshot.mjs"
import {
  createSyntheticProject,
  SYNTHETIC_PATHS,
} from "./helpers/synthetic-project.mjs"
import { listProviders } from "../src/providers/index.mjs"

// The one provider the engine ships, by its own registry key — so no
// design tool is named here.
const PROVIDER = listProviders()[0]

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

async function snapshot(project, argv = []) {
  const c = capture()
  const code = await runSnapshot(argv, {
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

function readState(project) {
  return JSON.parse(readFileSync(project.paths.stateFile, "utf8"))
}

const dir = SYNTHETIC_PATHS.componentsDir
const TSX = name =>
  `export type ${name}Props = { label: string }\nexport function ${name}({ label }: ${name}Props) { return null }\n`

describe("snapshot — contracts it cannot hash", () => {
  it("skips a contract whose code file is missing, with the census's reason", async () => {
    await withProject({}, async project => {
      rmSync(project.paths.components.badge.tsx)
      const { code, stdout } = await snapshot(project)
      expect(code).toBe(0)
      expect(stdout).toBe(
        `wrote ${SYNTHETIC_PATHS.stateFile} (1 entity, 1 skipped)\n` +
          `  SKIP  badge: no component file at ${dir}/badge/badge.tsx\n`,
      )
      expect(Object.keys(readState(project).entities)).toEqual([
        "component:field",
      ])
    })
  })
})

describe("snapshot — the design hash", () => {
  it("records no designHash and says why when the provider cannot load", async () => {
    await withProject(
      { design: { provider: "acme-design-tool" } },
      async project => {
        const { code, stdout, stderr } = await snapshot(project, ["--json"])
        expect(code).toBe(0)
        expect(stderr).toMatch(
          /^design-delta snapshot: designHash not recorded — design\.provider "acme-design-tool" is not a known provider/,
        )
        expect(JSON.parse(stdout).designSkipped).toMatch(
          /^design\.provider "acme-design-tool" is not a known provider/,
        )
        for (const entity of Object.values(readState(project).entities))
          expect(entity.designHash).toBeUndefined()
      },
    )
  })

  it("records no designHash, silently, when no design census has been ingested", async () => {
    await withProject({ design: { provider: PROVIDER } }, async project => {
      rmSync(project.paths.designComponentsFile)
      const { code, stdout, stderr } = await snapshot(project, ["--json"])
      expect(code).toBe(0)
      expect(stderr).toBe("")
      expect(JSON.parse(stdout).designSkipped).toBeUndefined()
      for (const entity of Object.values(readState(project).entities))
        expect(entity.designHash).toBeUndefined()
    })
  })

  it("omits designHash for a contract with no sources.design, or one not in the provider's shape", async () => {
    await withProject(
      {
        design: { provider: PROVIDER },
        components: [
          {
            name: "plain-tag",
            tsx: TSX("PlainTag"),
            contract: {
              id: "plain-tag",
              title: "PlainTag",
              sources: { code: { path: `${dir}/plain-tag/plain-tag.tsx` } },
              props: { label: { type: "string", required: true } },
            },
          },
          {
            name: "odd-tag",
            tsx: TSX("OddTag"),
            contract: {
              id: "odd-tag",
              title: "OddTag",
              sources: {
                code: { path: `${dir}/odd-tag/odd-tag.tsx` },
                design: { fileKey: "ACME123", nodeId: "not-a-node" },
              },
              props: { label: { type: "string", required: true } },
            },
          },
        ],
      },
      async project => {
        const { code } = await snapshot(project)
        expect(code).toBe(0)
        const { entities } = readState(project)
        expect(Object.keys(entities).sort()).toEqual([
          "component:odd-tag",
          "component:plain-tag",
        ])
        expect(entities["component:plain-tag"].designHash).toBeUndefined()
        expect(entities["component:odd-tag"].designHash).toBeUndefined()
      },
    )
  })
})

describe("computeComponentEntities with no options", () => {
  it("hashes every contract with no design lookup", async () => {
    await withProject({}, async project => {
      const { entities, skipped, now } = computeComponentEntities(
        project.config,
        project.root,
      )
      expect(Object.keys(entities).sort()).toEqual([
        "component:badge",
        "component:field",
      ])
      expect(skipped).toEqual([])
      expect(typeof now).toBe("string")
      for (const entity of Object.values(entities))
        expect(entity.designHash).toBeUndefined()
    })
  })
})
