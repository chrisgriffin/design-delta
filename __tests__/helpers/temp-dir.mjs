/**
 * temp-dir.mjs — a test's temporary root, and files written under it with
 * their parent directories made first.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

export function writeUnder(root, relPath, content) {
  const abs = join(root, relPath)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, content)
}

// A value that is not a string is written as pretty-printed JSON.
export function writeJsonUnder(root, relPath, value) {
  writeUnder(
    root,
    relPath,
    typeof value === "string" ? value : JSON.stringify(value, null, 2),
  )
}

// A fresh directory under the OS temp dir, holding `files` (relative path →
// content, as `writeJsonUnder` takes it).
export function makeTempRoot(prefix, files = {}) {
  const root = mkdtempSync(join(tmpdir(), prefix))
  for (const [relPath, value] of Object.entries(files)) {
    writeJsonUnder(root, relPath, value)
  }
  return root
}

export function removeTempRoot(root) {
  rmSync(root, { recursive: true, force: true })
}

// Registers a fresh temp root for each test; `.root` is the current test's.
export function useTempRoot(prefix) {
  const temp = {}
  beforeEach(() => {
    temp.root = makeTempRoot(prefix)
  })
  afterEach(() => removeTempRoot(temp.root))
  return temp
}
