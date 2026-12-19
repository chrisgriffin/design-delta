/**
 * script-sandbox.mjs — what a `scripts/` suite runs each test in: a fresh
 * temporary directory, and `console.log`/`console.error` spied and silenced
 * so a test can read what the script printed.
 */

import { jest } from "@jest/globals"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// Registers the hooks; the returned object's `dir`, `log` and `error` are
// the current test's.
export function useScriptSandbox(prefix) {
  const sandbox = {}
  beforeEach(() => {
    sandbox.dir = mkdtempSync(join(tmpdir(), prefix))
    sandbox.log = jest.spyOn(console, "log").mockImplementation(() => {})
    sandbox.error = jest.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => {
    sandbox.log.mockRestore()
    sandbox.error.mockRestore()
    rmSync(sandbox.dir, { recursive: true, force: true })
  })
  return sandbox
}
