/**
 * cov-cmd-ingest.test.js — the `design-delta ingest` paths
 * `cli-ingest.test.js` does not reach: a raw path that cannot be read, a
 * raw file holding `null`, entries the provider skips, a previous
 * `design-components.json` that is unreadable or carries no list, and the
 * bindings pass's own skips. Driven through `main.mjs`'s `run`, against the
 * synthetic project with the one provider the engine ships.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { run } from "../src/cli/main.mjs"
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

async function ingest(project, argv) {
  const c = capture()
  const code = await run(
    ["--config", project.configPath, "ingest", ...argv],
    c.io,
  )
  return { code, stdout: c.out(), stderr: c.err() }
}

async function withProject(fn) {
  const project = createSyntheticProject({ design: { provider: PROVIDER } })
  const originalCwd = process.cwd()
  process.chdir(project.root)
  try {
    return await fn(project)
  } finally {
    process.chdir(originalCwd)
    project.cleanup()
  }
}

function writeRaw(project, name, content) {
  writeFileSync(join(project.root, name), JSON.stringify(content))
  return name
}

function componentEntry(nodeId, name, extra = {}) {
  return {
    name,
    nodeId,
    type: "COMPONENT",
    pageId: "1:1",
    pageName: "Page",
    hasVariants: false,
    properties: {},
    childInstanceTags: [],
    instanceCount: 0,
    dependencies: [],
    assetKey: "k",
    ...extra,
  }
}

function envelope(fileKey, payload) {
  return { provider: PROVIDER, fileKey, payload }
}

function readSnapshot(project) {
  return JSON.parse(readFileSync(project.paths.designComponentsFile, "utf8"))
}

describe("ingest — raw files it cannot use", () => {
  it("skips a raw path that is a directory, with the read error", async () => {
    await withProject(async project => {
      mkdirSync(join(project.root, "raw-dir.json"))
      const good = writeRaw(
        project,
        "raw-good.json",
        envelope("ACME123", [componentEntry("10:20", "Field")]),
      )
      const { code, stdout } = await ingest(project, [
        "--json",
        "raw-dir.json",
        good,
      ])
      expect(code).toBe(0)
      const result = JSON.parse(stdout)
      expect(result.counts.filesIngested).toBe(1)
      expect(result.skipped[0].file).toBe("raw-dir.json")
      expect(result.skipped[0].reason).toMatch(/^could not read: EISDIR/)
    })
  })

  it("skips a raw file holding JSON null as not an envelope", async () => {
    await withProject(async project => {
      const raw = writeRaw(project, "raw-null.json", null)
      const { code, stdout } = await ingest(project, ["--json", raw])
      expect(code).toBe(0)
      expect(JSON.parse(stdout).skipped).toContainEqual({
        file: raw,
        reason:
          "does not match the raw envelope shape ({provider, fileKey, payload, ...})",
      })
    })
  })
})

describe("ingest — components pass", () => {
  it("orders components by file key, then node, whatever the argument order", async () => {
    await withProject(async project => {
      const files = ["CCC", "AAA", "BBB"].map(key =>
        writeRaw(
          project,
          `raw-${key}.json`,
          envelope(key, [
            componentEntry("2:2", `${key} Two`),
            componentEntry("1:1", `${key} One`),
          ]),
        ),
      )
      const { code } = await ingest(project, files)
      expect(code).toBe(0)
      expect(
        readSnapshot(project).components.map(c => `${c.fileKey} ${c.nodeId}`),
      ).toEqual([
        "AAA 1:1",
        "AAA 2:2",
        "BBB 1:1",
        "BBB 2:2",
        "CCC 1:1",
        "CCC 2:2",
      ])
    })
  })

  it("counts an entry that is not a census unit as skipped", async () => {
    await withProject(async project => {
      const raw = writeRaw(
        project,
        "raw-frame.json",
        envelope("ACME123", [
          componentEntry("10:20", "Field"),
          componentEntry("11:1", "Loose frame", { type: "FRAME" }),
        ]),
      )
      const { code, stdout } = await ingest(project, ["--json", raw])
      expect(code).toBe(0)
      const result = JSON.parse(stdout)
      expect(result.counts.components).toBe(1)
      expect(result.skipped).toContainEqual({
        file: raw,
        reason:
          "1 raw entr(y/ies) skipped — not a census-unit type (COMPONENT_SET/COMPONENT), or missing a required field (nodeId/name)",
      })
    })
  })

  it("says the previous snapshot could not be read, and still writes the new one", async () => {
    await withProject(async project => {
      writeFileSync(project.paths.designComponentsFile, "{ not json")
      const raw = writeRaw(
        project,
        "raw.json",
        envelope("ACME123", [componentEntry("10:20", "Field")]),
      )
      const { code, stdout } = await ingest(project, ["--json", raw])
      expect(code).toBe(0)
      const result = JSON.parse(stdout)
      expect(result.counts.bindingsCarriedForward).toBe(0)
      expect(result.counts.bindingsDropped).toBe(0)
      const skip = result.skipped.find(s => s.file === "design-components.json")
      expect(skip.reason).toMatch(
        /^the previous snapshot could not be read \(.+\) — no bindings-pass fields from an earlier `ingest --bindings` could be carried forward$/,
      )
      expect(readSnapshot(project).components.map(c => c.name)).toEqual([
        "Field",
      ])
    })
  })

  it("reads a previous snapshot with no components list as nothing to carry", async () => {
    await withProject(async project => {
      writeFileSync(project.paths.designComponentsFile, "{}\n")
      const raw = writeRaw(
        project,
        "raw.json",
        envelope("ACME123", [componentEntry("10:20", "Field")]),
      )
      const { code, stdout } = await ingest(project, ["--json", raw])
      expect(code).toBe(0)
      const result = JSON.parse(stdout)
      expect(result.counts.bindingsCarriedForward).toBe(0)
      expect(result.counts.bindingsDropped).toBe(0)
      expect(result.skipped).toEqual([])
    })
  })
})

describe("ingest --bindings", () => {
  it("skips an unreadable raw file and one whose per-node payload is not a node tree", async () => {
    await withProject(async project => {
      mkdirSync(join(project.root, "raw-a-dir.json"))
      const bad = writeRaw(project, "raw-b-tree.json", {
        ...envelope("ACME123", 42),
        nodeId: "10:20",
      })
      const { code, stdout } = await ingest(project, [
        "--bindings",
        "--json",
        "raw-a-dir.json",
        bad,
      ])
      expect(code).toBe(0)
      const result = JSON.parse(stdout)
      expect(result.counts.filesIngested).toBe(0)
      expect(result.skipped[0].file).toBe("raw-a-dir.json")
      expect(result.skipped[0].reason).toMatch(/^could not read: EISDIR/)
      expect(result.skipped[1]).toEqual({
        file: bad,
        reason:
          "payload does not match this provider's expected shape (a node tree) — nothing could be censused",
      })
    })
  })

  it("skips a result document that covers no node", async () => {
    await withProject(async project => {
      const raw = writeRaw(project, "raw-empty.json", {
        ...envelope("ACME123", {}),
      })
      const { code, stdout } = await ingest(project, [
        "--bindings",
        "--json",
        raw,
      ])
      expect(code).toBe(0)
      expect(JSON.parse(stdout).skipped).toEqual([
        {
          file: raw,
          reason:
            "carries no node results — the gather ran but covered no addressed node",
        },
      ])
    })
  })

  it("an envelope with an empty file key matches no component entry", async () => {
    await withProject(async project => {
      const raw = writeRaw(project, "raw-nokey.json", {
        ...envelope("", {
          "10:20": {
            name: "Field",
            type: "COMPONENT",
            nodes: 1,
            usedVars: ["color/fg"],
            unresolved: [],
          },
        }),
      })
      const { code, stdout } = await ingest(project, [
        "--bindings",
        "--json",
        raw,
      ])
      expect(code).toBe(0)
      expect(JSON.parse(stdout).skipped).toEqual([
        {
          file: raw,
          reason:
            "no design-components.json entry matches :10:20 — component census and bindings gather disagree on scope",
        },
      ])
    })
  })

  it("refuses to write a census with no components list, naming the schema errors", async () => {
    await withProject(async project => {
      writeFileSync(project.paths.designComponentsFile, "{}\n")
      const raw = writeRaw(project, "raw.json", {
        ...envelope("ACME123", {}),
      })
      const { code, stdout, stderr } = await ingest(project, [
        "--bindings",
        raw,
      ])
      expect(code).toBe(1)
      expect(stdout).toBe("")
      expect(stderr).toMatch(
        /^design-delta ingest: assembled an invalid design-components\.json:\n {2}- .*components/,
      )
      // Nothing written over the file that was there.
      expect(
        readFileSync(
          join(
            project.root,
            SYNTHETIC_PATHS.snapshotDir,
            "design-components.json",
          ),
          "utf8",
        ),
      ).toBe("{}\n")
    })
  })
})
