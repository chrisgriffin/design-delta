/**
 * rendered-pages.mjs — the config's `rendered` block, as `observe` opens it
 * and as `audit` reads back what `observe` saved (ADR-007). One module, so
 * both agree on which components are named and when a saved one is out of date.
 */

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { hashJson } from "../core/state.mjs"
import { compareStrings } from "../core/text.mjs"
import {
  RENDERED_FILE,
  validateRenderedStyles,
} from "../sources/rendered/snapshot.mjs"
import { readDesignSnapshot } from "./design-snapshot.mjs"

const OBSERVE = "run `design-delta observe`"

// `_` keys are comments, as everywhere in the config.
const named = block =>
  Object.entries(block)
    .filter(([key]) => !key.startsWith("_"))
    .sort(([a], [b]) => compareStrings(a, b))

/**
 * The components the config names, sorted by id, each with its contract when
 * one is loaded.
 *
 * @returns {Array<{id: string, url: string, selectors: Record<string, string>, contract?: object}>}
 */
export function renderedTargets(config, contracts) {
  const byId = new Map(contracts.map(({ id, contract }) => [id, contract]))
  return named(config.rendered.components).map(([id, { url, elements }]) => ({
    id,
    url,
    selectors: Object.fromEntries(named(elements)),
    contract: byId.get(id),
  }))
}

/** Why a named component has nothing to compare, or undefined. */
export const missingContract = ({ id, contract }) =>
  contract ? undefined : `no valid contract has the id "${id}"`

/** The component's own files, hashed: its code and its named stylesheet. */
export function sourceHash(root, contract) {
  const { path, styles } = contract.sources?.code ?? {}
  return hashJson(
    [path, styles].map(file => {
      const absolute = file && join(root, file)
      return absolute && existsSync(absolute)
        ? readFileSync(absolute, "utf8")
        : null
    }),
  )
}

/**
 * Every contracted component's own files, hashed. `used` is read from the
 * whole page's CSS, which a utility class in any of them can add to, so an
 * edit to any one makes every saved `used` out of date.
 */
export function pagesHash(root, contracts) {
  return hashJson(
    contracts
      .filter(({ contract }) => contract)
      .map(({ id, contract }) => [String(id), sourceHash(root, contract)])
      .sort(([a], [b]) => compareStrings(a, b)),
  )
}

/**
 * What the last `observe` saved for each component the config names now.
 *
 * @param {object} config
 * @param {{root: string, snapshotDir: string, contracts: object[]}} options
 * @returns {{skipped: string|null, observations: Array<{id: string, reason?: string, variables?: string[], used?: string[], elements?: object[]}>}}
 *   `skipped` says what was not read, for `audit`'s `skipped`: no usable
 *   snapshot, or the pages that could not be read. A component edited since is
 *   an observation with a `reason`, not a skip: the page itself was fine.
 *   An edit to another component's files drops only `used`, which is the
 *   page's; the component's own styles still stand.
 */
export function readObservations(config, { root, snapshotDir, contracts }) {
  const targets = renderedTargets(config, contracts)
  const path = join(snapshotDir, RENDERED_FILE)
  const { snapshot, reason } = readDesignSnapshot(
    join(root, path),
    validateRenderedStyles,
  )
  if (!snapshot) {
    const why = `${reason ?? `no ${path}`} — ${OBSERVE}`
    return {
      skipped: why,
      observations: targets.map(({ id }) => ({ id, reason: why })),
    }
  }

  const saved = new Map(snapshot.components.map(entry => [entry.id, entry]))
  const pages = pagesHash(root, contracts)
  const unread = []
  const observations = targets.map(target => {
    const { id, url, selectors, contract } = target
    const entry = saved.get(id)
    const failed =
      missingContract(target) ??
      (entry ? entry.reason : `it was never observed — ${OBSERVE}`)
    if (failed) {
      unread.push(`${id}: ${failed}`)
      return { id, reason: failed }
    }
    if (hashJson([entry.url, entry.selectors]) !== hashJson([url, selectors]))
      return {
        id,
        reason: `its page or selectors changed since it was observed — ${OBSERVE}`,
      }
    if (entry.sourceHash !== sourceHash(root, contract))
      return {
        id,
        reason: `its code changed since it was observed — ${OBSERVE}`,
      }
    const { variables, used, usedHash, elements } = entry
    return {
      id,
      variables,
      ...(used && usedHash === pages ? { used } : {}),
      elements,
    }
  })
  return { skipped: unread.length > 0 ? unread.join("; ") : null, observations }
}

/**
 * The custom properties the observed pages use: the ones their CSS reads, and
 * the ones that move an observed style, which a value set by script may do
 * with no rule to read. A component whose saved page is out of date has only a
 * `reason`, so it proves nothing.
 *
 * @param {Array<{used?: string[], elements?: object[]}>} observations
 *   `readObservations`'s
 * @returns {Set<string>}
 */
export function variablesOnPages(observations) {
  return new Set(
    observations.flatMap(({ used = [], elements = [] }) => [
      ...used,
      ...elements.flatMap(({ styles }) => styles.flatMap(s => s.follows)),
    ]),
  )
}
