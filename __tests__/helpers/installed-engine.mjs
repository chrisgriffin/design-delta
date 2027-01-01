/**
 * installed-engine.mjs — this checkout installed as `design-delta` in a
 * folder's `node_modules`, which the hook `dock` writes needs before it
 * starts `npx` (#317).
 */

import { existsSync, mkdirSync, symlinkSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const CHECKOUT = join(dirname(fileURLToPath(import.meta.url)), "../..")

export function installEngine(dir) {
  const link = join(dir, "node_modules/design-delta")
  if (existsSync(link)) return
  mkdirSync(dirname(link), { recursive: true })
  symlinkSync(CHECKOUT, link)
}
