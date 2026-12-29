/**
 * observe.mjs — `design-delta observe` (ADR-007): open each page the config's
 * `rendered` block names in a headless browser, find which tokens move which
 * of the component's styles, and save it as `rendered-styles.json`.
 *
 *   design-delta observe [--base-url <url>] [--json] [--config <path>]
 *
 * The only command that opens a browser. `audit`, `verify` and `report` read
 * the file it writes. It starts no server and runs no build: the pages have to
 * be up already.
 *
 * Exit codes: 0 when every named component was read; 1 when any was not (the
 * file is still written, with the reason in place of what the page showed), or
 * when no page could be opened at all, which leaves the last file as it was.
 *
 * Two stream invariants (D8), as in every other command: progress goes to
 * stderr through the injected bus, and `--json` writes one JSON document to
 * stdout and nothing else.
 */

import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"

import { resolvePaths, resolveRunConfig } from "../../core/config.mjs"
import { packageVersion } from "../../core/version.mjs"
import { INTERACTIONS, observePages } from "../../sources/rendered/browser.mjs"
import { RENDERED_FILE } from "../../sources/rendered/snapshot.mjs"
import { loadContracts } from "../../spec/contracts.mjs"
import { parseCommandFlags } from "../flags.mjs"
import {
  darkTheme,
  importedFiles,
  missingContract,
  renderedTargets,
  pagesHash,
  sharedStyleHashes,
  sourceHash,
} from "../rendered-pages.mjs"

/** @public read by a dynamic import in __tests__/skills.test.js */
export const FLAG_SPEC = { boolean: ["--json"], value: ["--base-url"] }

// A page's address, or why it has none.
function addressOf(url, baseUrl) {
  try {
    return { href: new URL(url, baseUrl).href }
  } catch {
    return {
      reason: baseUrl
        ? `"${url}" is not a URL under "${baseUrl}"`
        : `"${url}" is not a full URL, and neither \`rendered.baseUrl\` nor --base-url is set`,
    }
  }
}

/**
 * @param {string[]} cmdArgv this command's own argv (globals already removed)
 * @param {{globalOpts: object, io: {stdout: object, stderr: object}, bus: object}} ctx
 * @returns {Promise<number>} the exit code
 */
export async function runObserve(cmdArgv, ctx) {
  const { io, globalOpts, bus } = ctx
  const opts = parseCommandFlags("observe", cmdArgv, FLAG_SPEC, io.stderr)
  if (!opts) return 1
  const fail = message => {
    io.stderr.write(`design-delta observe: ${message}\n`)
    return 1
  }

  const { config, root, error } = resolveRunConfig(globalOpts.config)
  if (error) return fail(error)
  if (!config.rendered)
    return fail("the config names no pages — add a `rendered` block")

  const { contracts } = loadContracts(config, { root })
  const baseUrl = opts.baseUrl ?? config.rendered.baseUrl
  const targets = renderedTargets(config, contracts).map(target => {
    const missing = missingContract(target)
    return {
      ...target,
      ...(missing ? { reason: missing } : addressOf(target.url, baseUrl)),
    }
  })

  // Before the pages open, so an edit made while they are read is noticed.
  const unreadable = []
  const stylesheets = sharedStyleHashes(config, {
    root,
    contracts,
    diagnostics: unreadable,
  })
  for (const { message } of unreadable)
    io.stderr.write(`design-delta observe: ${message}\n`)
  const { imported, importsOf } = importedFiles(root, targets, stylesheets)
  const pages = targets.filter(target => !target.reason)
  bus?.start?.("observe", `opening ${pages.length} page(s)`)
  const { skipped, results } = await observePages(
    pages.map(({ id, href, selectors }) => ({
      id,
      url: href,
      elements: selectors,
      dark: darkTheme(config),
    })),
    { root, onPage: id => bus?.update?.("observe", id) },
  )
  if (skipped) {
    bus?.skip?.("observe", skipped)
    return fail(skipped)
  }
  bus?.done?.("observe", `${results.length} page(s)`)

  const read = new Map(results.map(result => [result.id, result]))
  const usedHash = pagesHash(root, contracts)
  const components = targets.map(({ id, url, selectors, contract, reason }) => {
    const why = reason ?? read.get(id).reason
    return {
      id,
      url,
      selectors,
      ...(why
        ? { reason: why }
        : {
            sourceHash: sourceHash(root, contract),
            imports: importsOf.get(id),
            usedHash,
            ...read.get(id).observed,
          }),
    }
  })

  const path = join(resolvePaths(config).snapshotDir, RENDERED_FILE)
  const file = resolve(root, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(
    file,
    `${JSON.stringify({ schemaVersion: 1, engineVersion: packageVersion(), dark: darkTheme(config), stylesheets, imported, interactions: INTERACTIONS, components }, null, 2)}\n`,
  )

  const failures = components
    .filter(component => component.reason)
    .map(({ id, reason }) => ({ id, reason }))
  if (opts.json)
    io.stdout.write(
      `${JSON.stringify({ command: "observe", snapshotPath: path, counts: { components: components.length, read: components.length - failures.length }, failures }, null, 2)}\n`,
    )
  else
    io.stdout.write(
      [
        `design-delta observe: wrote ${path} (${components.length - failures.length} of ${components.length} component(s) read)`,
        ...failures.map(({ id, reason }) => `  not read  ${id}: ${reason}`),
        "",
      ].join("\n"),
    )
  return failures.length > 0 ? 1 : 0
}
