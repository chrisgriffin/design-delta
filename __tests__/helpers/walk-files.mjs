/**
 * walk-files.mjs — every file under a directory, recursively, for the
 * suites that check the repo's own source tree.
 */

import { readdirSync, statSync } from "node:fs"
import { join } from "node:path"

export function walkFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walkFiles(path) : [path]
  })
}

// The `.mjs` modules under `dir`.
export const walkModules = dir =>
  walkFiles(dir).filter(path => path.endsWith(".mjs"))
