/**
 * Loads a script under `scripts/` as if `node <script> ...args` had invoked
 * it: a fresh module instance with `process.argv[1]` naming the script, so
 * its `isMain` guard runs in-process. Restores `process.argv` and
 * `process.exitCode` and returns the exit code the guard set.
 */
import { expect, jest } from "@jest/globals"
import { pathToFileURL } from "node:url"

export async function runAsMain(scriptPath, args = []) {
  const { argv, exitCode } = process
  process.argv = [argv[0], scriptPath, ...args]
  jest.resetModules()
  try {
    await import(pathToFileURL(scriptPath).href)
    return process.exitCode
  } finally {
    process.argv = argv
    process.exitCode = exitCode
  }
}

// A doc generator run with `--check` against its committed doc: exits 0 and
// logs `okLine`, with `console.log` silenced and restored.
export async function expectCheckPasses(scriptPath, okLine) {
  const log = jest.spyOn(console, "log").mockImplementation(() => {})
  try {
    expect(await runAsMain(scriptPath, ["--check"])).toBe(0)
    expect(log).toHaveBeenCalledWith(okLine)
  } finally {
    log.mockRestore()
  }
}
