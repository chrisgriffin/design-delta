/**
 * typescript-missing.mjs — what a TypeScript-backed census answers when
 * `typescript` cannot load: one stated skip, never one diagnostic per file.
 */

import { expect } from "@jest/globals"

// A module name no install provides, so the census cannot load it.
export const MISSING_TS_MODULE = "definitely-not-a-real-module-xyz"

export function expectTypeScriptMissing(result) {
  expect(result.ok).toBe(false)
  expect(result.skipped).toBe(true)
  expect(result.components).toEqual([])
  expect(result.diagnostics).toHaveLength(1)
  expect(result.diagnostics[0].code).toBe("typescript-not-installed")
}
