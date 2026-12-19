/**
 * tiers.mjs — which tier a token belongs to (ADR-006).
 *
 * One home, because two modules ask: `modules/lint.mjs` checks alias direction
 * between tiers, and `modules/tokens.mjs` reports an unused component token
 * under its own rule.
 *
 * Pure: an id and a source path in, an index out. No fs.
 */

import { posix } from "node:path"

/** The tiers a project has when `lint.tiers` names none, lowest first. */
export const DEFAULT_TIERS = Object.freeze([
  "primitive",
  "semantic",
  "component",
])

const COMPONENT_TIER = "component"

// A name matches a tier with or without one trailing `s`, so `component` and
// `components` name the same tier whichever form `lint.tiers` lists; no other
// plural form matches (`alias` does not name `aliases`). An exact
// name wins, so a project listing both `brand` and `brands` keeps them apart.
function tierNamed(name, tiers) {
  const exact = tiers.indexOf(name)
  if (exact !== -1) return exact
  return tiers.findIndex(tier => `${tier}s` === name || tier === `${name}s`)
}

// The folders between `tokensFile` and the file. Folders above it say where
// the project keeps its tokens (`components/tokens/…`), not which tier.
function foldersWithin(source, tokensFile) {
  const relative = posix.relative(
    posix.normalize(tokensFile),
    posix.normalize(source),
  )
  if (relative.startsWith("..")) return []
  return relative.split("/").slice(0, -1)
}

/**
 * The tier a token belongs to, as an index into `tiers`, or null when it
 * belongs to none.
 *
 * The first part of the id decides when it names a tier; a mode suffix
 * (`semantic/dark.color.x`) is an alternate value of that tier's token, so
 * only the part before the `/` counts. Otherwise the outermost folder under
 * `paths.tokensFile` that names a tier does.
 *
 * @param {string} tokenId
 * @param {string[]} tiers ordered, lowest first
 * @param {{source?: string, tokensFile?: string}} [where] the file the token
 *   was authored in and the config's `paths.tokensFile` — a directory census
 *   names one (`sources`); a single-file census does not, and only ids count
 * @returns {number|null}
 */
export function tierIndexOf(tokenId, tiers, { source, tokensFile } = {}) {
  const head = String(tokenId).split(".")[0].split("/")[0]
  const byId = tierNamed(head, tiers)
  if (byId !== -1) return byId
  if (typeof source !== "string" || typeof tokensFile !== "string") return null
  for (const folder of foldersWithin(source, tokensFile)) {
    const byFolder = tierNamed(folder, tiers)
    if (byFolder !== -1) return byFolder
  }
  return null
}

/**
 * Which tier holds component tokens: the one named `component` or
 * `components`; in a three-tier list that names none, the third; otherwise
 * none, because no position says it.
 *
 * @param {string[]} tiers
 * @returns {number|null}
 */
export function componentTierIndex(tiers) {
  if (!Array.isArray(tiers)) return null
  const named = tiers.findIndex(
    tier => tier === COMPONENT_TIER || tier === `${COMPONENT_TIER}s`,
  )
  if (named !== -1) return named
  return tiers.length === 3 ? 2 : null
}
