/**
 * cov-cmd-map.test.js — the `design-delta map` renderings `cli-map.test.js`
 * does not reach: a components surface `audit` skipped (the project's own
 * `typescript` is a major the engine does not support), and the caveat line
 * for findings hidden by `exemptions`.
 */

import { runMap } from "../src/cli/commands/map.mjs"
import { runCommand, withSyntheticProject } from "./helpers/cli-capture.mjs"
import { installProjectTypeScript } from "./helpers/project-typescript.mjs"

const map = (project, argv = []) =>
  runCommand(runMap, argv, { config: project.configPath })

const withProject = (overrides, fn) => withSyntheticProject(fn, overrides)

// The project's own `typescript` at a major outside the engine's peer range.
const installUnsupportedTypeScript = root =>
  installProjectTypeScript(root, "99.0.0")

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
    const missing = "/nonexistent-design-delta-config/design-delta.json"
    const { code, stdout, stderr } = await runCommand(runMap, [], {
      config: missing,
    })
    expect(code).toBe(1)
    expect(stdout).toBe("")
    expect(stderr).toBe(`design-delta map: no config at ${missing}\n`)
  })
})
