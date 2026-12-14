/**
 * cov-cli-decide-lint.test.js — `decide` when its inner `lint --json` run
 * produces nothing it can read.
 *
 * `lint` refuses exactly the configs `audit` refuses first, so with a real
 * `lint` this is reached only when the config changes between the two runs.
 * `lint.mjs` is mocked to fail the way it does then: a message on stderr,
 * nothing on stdout, exit 1.
 */

import { jest } from "@jest/globals"

jest.unstable_mockModule("../src/cli/commands/lint.mjs", () => ({
  FLAG_SPEC: { boolean: ["--json"], value: [] },
  runLint: async (argv, { io }) => {
    io.stderr.write("design-delta lint: no config at design-delta.json\n")
    return 1
  },
}))

const { runDecide } = await import("../src/cli/commands/decide.mjs")
const { createSyntheticProject } =
  await import("./helpers/synthetic-project.mjs")

describe("decide with an unreadable lint result", () => {
  it("fails naming lint, after lint's own message, and writes nothing", async () => {
    const project = createSyntheticProject()
    const out = []
    const err = []
    const cwd = process.cwd()
    process.chdir(project.root)
    try {
      const code = await runDecide(["--json"], {
        io: {
          stdout: { write: c => out.push(c) },
          stderr: { write: c => err.push(c) },
        },
        globalOpts: { config: project.configPath },
      })
      expect(code).toBe(1)
      expect(out).toEqual([])
      expect(err.join("")).toBe(
        "design-delta lint: no config at design-delta.json\ndesign-delta decide: lint produced no readable result\n",
      )
    } finally {
      process.chdir(cwd)
      project.cleanup()
    }
  })
})
