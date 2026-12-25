/**
 * cov-cli-main.test.js — `main.mjs` paths `cli-main.test.js` leaves open:
 * `run` writing to the real process streams when no `io` is injected, a
 * handler that throws synchronously, and `main()` turning `run`'s result —
 * or its rejection — into `process.exitCode`.
 *
 * `process.argv`, `process.exitCode` and the working directory are each
 * restored after every case.
 */

import { jest } from "@jest/globals"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { main, run, SUBCOMMANDS } from "../src/cli/main.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"

const PACKAGE_VERSION = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version

function spyOn(stream) {
  const writes = []
  const spy = jest.spyOn(stream, "write").mockImplementation(chunk => {
    writes.push(String(chunk))
    return true
  })
  return { spy, text: () => writes.join("") }
}

let savedArgv
let savedExitCode
let savedCwd
beforeEach(() => {
  savedArgv = process.argv
  savedExitCode = process.exitCode
  savedCwd = process.cwd()
  process.exitCode = undefined
})
afterEach(() => {
  jest.restoreAllMocks()
  process.argv = savedArgv
  process.exitCode = savedExitCode
  process.chdir(savedCwd)
})

// `main()` returns nothing: wait for the exit code it sets.
async function exitCodeOf(argv) {
  process.argv = [process.execPath, "design-delta", ...argv]
  main()
  for (let i = 0; i < 400 && process.exitCode === undefined; i++)
    await new Promise(r => setTimeout(r, 10))
  return process.exitCode
}

describe("run() with no io", () => {
  it("writes --version to the process's own stdout", () => {
    const stdout = spyOn(process.stdout)
    expect(run(["--version"])).toBe(0)
    expect(stdout.text()).toBe(`${PACKAGE_VERSION}\n`)
  })

  it("writes a global parse error to the process's own stderr", () => {
    const stderr = spyOn(process.stderr)
    expect(run(["--config"], {})).toBe(1)
    expect(stderr.text()).toBe('design-delta: "--config" requires a value.\n')
  })
})

describe("run() with a handler that throws synchronously", () => {
  it("rethrows the handler's own error", () => {
    // `dock` is synchronous, and a `--dir` that names a file makes its first
    // mkdir throw before it returns.
    const dir = mkdtempSync(join(tmpdir(), "design-delta-main-"))
    try {
      writeFileSync(join(dir, "taken"), "a file, not a directory\n")
      process.chdir(dir)
      const stderr = []
      expect(() =>
        run(["dock", "--dir", "taken"], {
          stdout: { write: () => true },
          stderr: { write: c => stderr.push(c) },
        }),
      ).toThrow(/ENOTDIR|EEXIST/)
      expect(stderr).toEqual([])
    } finally {
      process.chdir(savedCwd)
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("main()", () => {
  it("sets the exit code run returns", async () => {
    const stdout = spyOn(process.stdout)
    expect(await exitCodeOf(["--version"])).toBe(0)
    expect(stdout.text()).toBe(`${PACKAGE_VERSION}\n`)
  })

  it("sets 1 and prints the stack when an async handler rejects with an Error", async () => {
    // `snapshot` creates its state file's folder unguarded: a state file
    // whose parent is a file rejects the run.
    const project = createSyntheticProject({
      paths: { stateFile: "blocker/state.json" },
    })
    try {
      writeFileSync(join(project.root, "blocker"), "a file\n")
      const stderr = spyOn(process.stderr)
      expect(
        await exitCodeOf([
          "snapshot",
          "--quiet",
          "--config",
          project.configPath,
        ]),
      ).toBe(1)
      expect(stderr.text()).toMatch(
        /^design-delta: Error: (ENOTDIR|EEXIST)[^\n]*\n {4}at /,
      )
    } finally {
      project.cleanup()
    }
  })

  it("prints a rejected value that is not an Error as itself", async () => {
    SUBCOMMANDS.covReject = {
      summary: "rejects",
      phase: 1,
      run: () => Promise.reject("rejected without an Error"),
    }
    try {
      const stderr = spyOn(process.stderr)
      expect(await exitCodeOf(["covReject", "--quiet"])).toBe(1)
      expect(stderr.text()).toBe("design-delta: rejected without an Error\n")
    } finally {
      delete SUBCOMMANDS.covReject
    }
  })
})
