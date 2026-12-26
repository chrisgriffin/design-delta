/**
 * leftover-bindings.mjs — the design-to-code binding calls left behind when
 * their component was deleted. The provider reads which component each call
 * connects, the framework adapter reads what a file exports, and only `cli/`
 * may use both.
 *
 * A call is left over when the import it names leads to no file, or to one
 * that does not export the component, and no contract expects the binding.
 * Anything that cannot be followed (a package, a file that passes on another
 * package's exports) is no evidence, and says nothing.
 */

import * as fs from "node:fs"
import { resolve } from "node:path"

import { resolveConventions, resolvePaths } from "../core/config.mjs"
import { collectFilesSorted, toPosixRelative } from "../core/paths.mjs"
import { createImportResolver } from "../sources/imports.mjs"
import { textOf } from "./rendered-pages.mjs"

/**
 * @param {object} config the project's (unresolved) config
 * @param {object} options
 * @param {string} options.root
 * @param {object} options.provider the loaded design provider
 * @param {object} options.framework the framework adapter
 * @param {Array<{contract: object}>} options.contracts
 * @param {(file: string) => boolean} options.inScope
 * @returns {Array<{file: string, component: string, specifier: string, fileFound: boolean}>}
 */
export function leftoverBindings(
  config,
  { root, provider, framework, contracts, inScope },
) {
  const { componentsDir, ignore } = resolvePaths(config)
  const { codeConnectSuffix } = resolveConventions(config)
  if (!codeConnectSuffix || !provider.connectedComponents) return []

  const dir = resolve(root, componentsDir)
  const resolveImport = createImportResolver(dir, fs, root)
  const exported = new Map()
  const exportsOf = path => {
    if (!exported.has(path))
      exported.set(path, framework.listExports(path, { root }))
    return exported.get(path)
  }
  // Whether the file is known not to export the name. `export * from` passes
  // on every name but the default one, so each file it names is asked too.
  const lacks = (path, name, seen = new Set()) => {
    if (seen.has(path)) return true
    seen.add(path)
    const listed = exportsOf(path)
    if (!listed || listed.names.includes(name)) return false
    if (name === "default") return true
    return listed.from.every(specifier => {
      const next = resolveImport(path, specifier)
      return next !== null && lacks(next, name, seen)
    })
  }
  const expected = new Set(
    contracts.map(
      ({ contract }) =>
        `${provider.bindingPath(contract, config)}\n${contract.title}`,
    ),
  )

  return collectFilesSorted(dir, [codeConnectSuffix], fs, {
    root,
    ignore,
  }).flatMap(path => {
    const file = toPosixRelative(root, path)
    if (!inScope(file)) return []
    // One component connected once per variant is one leftover, not several.
    const seen = new Set()
    return provider
      .connectedComponents(textOf(fs, path))
      .filter(({ component, specifier }) => {
        const key = `${component}\n${specifier}`
        if (seen.has(key) || expected.has(`${file}\n${component}`)) return false
        seen.add(key)
        return true
      })
      .flatMap(({ component, specifier, exportName }) => {
        const at = resolveImport(path, specifier)
        const isLeft = at
          ? exportName !== null && lacks(at, exportName)
          : resolveImport.isBroken(path, specifier)
        return isLeft
          ? [{ file, component, specifier, fileFound: at !== null }]
          : []
      })
  })
}
