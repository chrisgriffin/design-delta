/**
 * peer.mjs — load an optional peer dependency, the project's own copy first.
 */

import { existsSync } from "node:fs"
import nodeModule, { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"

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
  return loadFirstPeer([name], { root })
}

// Node's resolution from `root` ends in NODE_PATH and the global folders,
// which are not the project's: a name counts only when a `node_modules`
// between `root` and the filesystem root holds it. A Plug'n'Play project has
// no such folder; its own resolver answers there, and refuses a name the
// project does not declare. Node has `findPnpApi` only while one is running;
// it throws on a `.pnp.cjs` it cannot load, which reads as no resolver.
function fromProject(root, findPnpApi = nodeModule.findPnpApi) {
  const manifest = join(resolve(root), "package.json")
  const require = createRequire(manifest)
  const pnp = attempt(path => findPnpApi?.(path), manifest)
  if (pnp) return name => require(pnp.resolveRequest(name, manifest))
  const dirs = []
  for (let dir = resolve(root); ; dir = dirname(dir)) {
    dirs.push(join(dir, "node_modules"))
    if (dirname(dir) === dir) break
  }
  return name => {
    if (!dirs.some(dir => existsSync(join(dir, name)))) return null
    return require(name)
  }
}

const attempt = (load, name) => {
  try {
    return load(name)
  } catch {
    return null
  }
}

/**
 * The first of `names` the project has, trying every name there before any
 * in the engine's install: the project's own choice of module wins over a
 * different one that only the engine can see.
 *
 * @param {string[]} names
 * @param {{root?: string, findPnpApi?: (path: string) => object|null}} options
 *   `findPnpApi` stands in for Node's own in a test.
 * @returns {object|null}
 */
export function loadFirstPeer(names, { root, findPnpApi }) {
  const loaders = [
    ...(root ? [fromProject(root, findPnpApi)] : []),
    requireFromHere,
  ]
  for (const load of loaders)
    for (const name of names) {
      const found = attempt(load, name)
      if (found) return found
    }
  return null
}
