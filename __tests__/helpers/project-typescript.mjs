/**
 * project-typescript.mjs — a `typescript` installed in a project's own
 * `node_modules`, reporting `version`. The engine loads a project's copy
 * before its own, so a version outside its peer range makes the components
 * census decline with a stated reason.
 */

import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

// `fields` are extra members on the module's export, beside `version`.
export function installProjectTypeScript(root, version, fields = {}) {
  const dir = join(root, "node_modules", "typescript")
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: "typescript", version, main: "index.js" }),
  )
  writeFileSync(
    join(dir, "index.js"),
    `module.exports = ${JSON.stringify({ version, ...fields })}\n`,
  )
}
