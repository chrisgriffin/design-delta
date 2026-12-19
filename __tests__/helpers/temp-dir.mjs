/**
 * temp-dir.mjs — a file written under a test's temporary root, its parent
 * directories made first.
 */

import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

export function writeUnder(root, relPath, content) {
  const abs = join(root, relPath)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, content)
}
