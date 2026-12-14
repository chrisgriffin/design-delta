/**
 * cov-cmd-init-default-prompts.test.js — `design-delta init` with no
 * `prompts` in ctx, the production path: it imports `@clack/prompts` itself.
 * A real prompt needs a TTY no test has, so the package is replaced with a
 * scripted stand-in; what is under test is that `runInit` loads and drives
 * it, start to finish, when the caller injects nothing.
 */

import { jest } from "@jest/globals"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const answers = []
const outros = []
const cancels = []

jest.unstable_mockModule("@clack/prompts", () => ({
  intro: () => {},
  outro: message => outros.push(message),
  cancel: message => cancels.push(message),
  isCancel: value => value === "CANCEL",
  text: async () => answers.shift(),
  select: async () => answers.shift(),
}))

const { runInit } = await import("../src/cli/commands/init.mjs")

let root

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "design-delta-cov-cmd-init-clack-"))
  answers.length = 0
  outros.length = 0
  cancels.length = 0
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function capture() {
  const out = []
  return {
    io: {
      stdout: { write: chunk => out.push(String(chunk)) },
      stderr: { write: () => {} },
    },
    out: () => out.join(""),
  }
}

it("asks through the package's own prompts and writes the answers", async () => {
  // The style-roots prompt answered empty: no other directories.
  answers.push("design/tokens.json", "src/ui", "specs", "--acme-", "", "none")
  const c = capture()
  const code = await runInit([], {
    globalOpts: {},
    io: c.io,
    root,
    isTTY: true,
  })
  expect(code).toBe(0)
  const config = JSON.parse(
    readFileSync(join(root, "design-delta.json"), "utf8"),
  )
  expect(config.paths).toEqual({
    tokensFile: "design/tokens.json",
    componentsDir: "src/ui",
    contractsDir: "specs",
  })
  expect(config.conventions).toEqual({ cssVarPrefix: "--acme-" })
  expect(outros).toHaveLength(1)
  expect(outros[0]).toMatch(/^Wrote .*design-delta\.json\n/)
  expect(c.out()).toContain("Suggested npm scripts")
})

it("cancels through the package's own prompts and writes nothing", async () => {
  answers.push("CANCEL")
  const c = capture()
  const code = await runInit([], {
    globalOpts: {},
    io: c.io,
    root,
    isTTY: true,
  })
  expect(code).toBe(1)
  expect(cancels).toEqual(["Cancelled — nothing was written."])
  expect(c.out()).toBe("")
})
