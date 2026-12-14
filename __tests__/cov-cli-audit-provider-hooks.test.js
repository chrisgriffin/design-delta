/**
 * cov-cli-audit-provider-hooks.test.js — the provider hooks `audit` reads
 * generically but no shipped provider exercises: a `components`
 * normalization version (only `tokens` has one today) and a `censusUnit`
 * that answers nothing for a record.
 *
 * No project input reaches these, since the provider set is a fixed
 * registry, so `providers/index.mjs` is mocked to serve the one shipped
 * provider with those two hooks overridden. The provider is found by
 * reading `src/providers/`, never by name: only a provider's own tests may
 * name one.
 */

import { jest } from "@jest/globals"
import { existsSync, readdirSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { join } from "node:path"

const PROVIDERS_DIR = fileURLToPath(
  new URL("../src/providers/", import.meta.url),
)
const [PROVIDER_NAME] = readdirSync(PROVIDERS_DIR, { withFileTypes: true })
  .filter(
    entry =>
      entry.isDirectory() &&
      existsSync(join(PROVIDERS_DIR, entry.name, "index.mjs")),
  )
  .map(entry => entry.name)
  .sort()

const real = await import(
  pathToFileURL(join(PROVIDERS_DIR, PROVIDER_NAME, "index.mjs")).href
)
const censusUnit = jest.fn(() => null)
const provider = {
  ...real,
  normalizationSince: {
    ...real.normalizationSince,
    components: { version: "999.0.0", staleShape: () => true },
  },
  censusUnit,
}

jest.unstable_mockModule("../src/providers/index.mjs", () => ({
  listProviders: () => [PROVIDER_NAME],
  loadProvider: async config =>
    config?.design?.provider === PROVIDER_NAME
      ? { ok: true, provider }
      : { ok: false, reason: "not configured" },
}))

const { runAudit } = await import("../src/cli/commands/audit.mjs")
const { createSyntheticProject } =
  await import("./helpers/synthetic-project.mjs")

async function auditJson(project) {
  const out = []
  const cwd = process.cwd()
  process.chdir(project.root)
  try {
    await runAudit(["--json"], {
      io: { stdout: { write: c => out.push(c) }, stderr: { write() {} } },
      globalOpts: { config: project.configPath },
    })
  } finally {
    process.chdir(cwd)
  }
  return JSON.parse(out.join(""))
}

describe("audit with a provider whose components normalization changed", () => {
  it("states the snapshot as stale in its provenance and as a diagnostic", async () => {
    const project = createSyntheticProject({
      design: { provider: PROVIDER_NAME },
    })
    try {
      const result = await auditJson(project)
      const stale = result.provenance.designComponents.normalizationStale
      expect(stale).toMatch(
        /^design-components\.json was normalized by design-delta older than 0\.19\.0 .* changed in 999\.0\.0/,
      )
      expect(result.diagnostics).toContainEqual({
        code: "design-snapshot-normalization-stale",
        file: "snap/design-components.json",
        message: stale,
      })
    } finally {
      project.cleanup()
    }
  })

  it("asks censusUnit once per design component when it answers nothing", async () => {
    const project = createSyntheticProject({
      design: { provider: PROVIDER_NAME },
    })
    try {
      censusUnit.mockClear()
      await auditJson(project)
      expect(
        censusUnit.mock.calls.map(([component]) => component.name),
      ).toEqual(["Field", "Badge"])
    } finally {
      project.cleanup()
    }
  })
})
