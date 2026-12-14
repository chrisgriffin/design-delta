/**
 * cov-cli-main-entry.test.js — `main.mjs` run as the invoked script.
 *
 * Its last line calls `main()` only when `process.argv[1]` names the module
 * itself. A subprocess proves that end to end (`cli-main.test.js`); this
 * loads the module in-process with `argv[1]` pointing at it, which is the
 * same condition, so the call is observed here too.
 */

import { jest } from "@jest/globals"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const MAIN = fileURLToPath(new URL("../src/cli/main.mjs", import.meta.url))
const PACKAGE_VERSION = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version

describe("main.mjs as the invoked script", () => {
  const savedArgv = process.argv
  const savedExitCode = process.exitCode
  afterEach(() => {
    jest.restoreAllMocks()
    process.argv = savedArgv
    process.exitCode = savedExitCode
  })

  it("runs main() on load, printing the version and setting exit code 0", async () => {
    const writes = []
    jest.spyOn(process.stdout, "write").mockImplementation(chunk => {
      writes.push(String(chunk))
      return true
    })
    process.exitCode = undefined
    process.argv = [process.execPath, MAIN, "--version"]

    await import("../src/cli/main.mjs")
    for (let i = 0; i < 200 && process.exitCode === undefined; i++)
      await new Promise(r => setTimeout(r, 5))

    expect(process.exitCode).toBe(0)
    expect(writes.join("")).toBe(`${PACKAGE_VERSION}\n`)
  })
})
