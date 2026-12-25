/**
 * cov-cmd-ingest-minimal-provider.test.js — `ingest --tokens` against a
 * provider that offers neither `combineTokenPages` nor `indexTokens`. Both
 * are optional provider members (issues #138 and #517): a provider without
 * them censuses each envelope on its own, exactly as before they existed.
 * The one provider the engine ships has both, so no project on disk can
 * select a provider without them; `providers/index.mjs` is wrapped to hand
 * back the shipped provider with those two members removed.
 */

import { jest } from "@jest/globals"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import * as realProviders from "../src/providers/index.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"

jest.unstable_mockModule("../src/providers/index.mjs", () => ({
  ...realProviders,
  loadProvider: async config => {
    const loaded = await realProviders.loadProvider(config)
    if (!loaded.ok) return loaded
    const {
      combineTokenPages: _combine,
      indexTokens: _index,
      ...rest
    } = loaded.provider
    return { ok: true, provider: rest }
  },
}))

const { run } = await import("../src/cli/main.mjs")
// After the mock, so its import of `main.mjs` gets the mocked providers.
const { captureIo } = await import("./helpers/cli-capture.mjs")

// The one provider the engine ships, by its own registry key.
const PROVIDER = realProviders.listProviders()[0]

it("censuses each token envelope on its own and writes the snapshot", async () => {
  const project = createSyntheticProject({ design: { provider: PROVIDER } })
  const originalCwd = process.cwd()
  process.chdir(project.root)
  try {
    writeFileSync(
      join(project.root, "raw-tokens.json"),
      JSON.stringify({
        provider: PROVIDER,
        fileKey: "ACME123",
        nodeId: "1:1",
        payload: { "fg/default": "#181818", "inset/md": "16" },
      }),
    )
    const c = captureIo()
    const code = await run(
      [
        "--config",
        project.configPath,
        "ingest",
        "--tokens",
        "--json",
        "raw-tokens.json",
      ],
      c.io,
    )
    expect(c.stderr()).toBe("")
    expect(code).toBe(0)
    expect(JSON.parse(c.stdout()).counts).toEqual({
      tokens: 2,
      filesIngested: 1,
      skipped: 0,
    })
    const snapshot = JSON.parse(
      readFileSync(project.paths.designTokensFile, "utf8"),
    )
    expect(snapshot.tokens).toEqual([
      { name: "fg/default", kind: "variable", value: "#181818" },
      { name: "inset/md", kind: "variable", value: "16" },
    ])
  } finally {
    process.chdir(originalCwd)
    project.cleanup()
  }
})
