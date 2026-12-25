/**
 * peer.mjs — load an optional peer dependency, the project's own copy first.
 */

import { createRequire } from "node:module"
import { join } from "node:path"

const requireFromHere = createRequire(import.meta.url)

/**
 * The project's own install resolves first, from its `root`; the engine's
 * install is the fallback, so a global or `npx` run still sees the project's
 * version when it has one.
 *
 * @param {string} name
 * @param {{root?: string}} [options]
 * @returns {object|null} the module, or null when neither has it
 */
export function loadPeer(name, { root } = {}) {
  if (root) {
    try {
      return createRequire(join(root, "package.json"))(name)
    } catch {
      // Not in the project: fall through to the engine's own install.
    }
  }
  try {
    return requireFromHere(name)
  } catch {
    return null
  }
}
