/**
 * token-renames.mjs — what a token that is gone was renamed to.
 *
 * A renamed token is two facts in a census: one id left and one came in with
 * the same value. Neither says "renamed", and a stale `var(--old)` then reads
 * like a typo. `snapshot` records every token's id and a hash of its value in
 * `state.json`; comparing that with the current census pairs the two.
 *
 * Pure: no fs. Nothing here edits a reference; the pair is only reported.
 */

import { hashJson } from "./state.mjs"
import { compareStrings } from "./text.mjs"

const tokenHash = ({ $type, value, modeCssValues }) =>
  hashJson([$type, value, modeCssValues])

// How much of two ids is the same, counted in segments from both ends: what
// tells `color.accent.text` from `border.focus` when `color.brand.text` left
// and all three have one value.
function sharedSegments(a, b) {
  const [left, right] = [a.split("."), b.split(".")]
  const run = (one, other) => {
    const differs = one.findIndex((segment, i) => segment !== other[i])
    return differs < 0 ? one.length : differs
  }
  return run(left, right) + run(left.reverse(), right.reverse())
}

/**
 * The tokens each gone one may be now, most alike by id first. Usually one;
 * several when the ids do not settle which.
 *
 * @param {{tokens?: Record<string, string>, renamedTokens?: Record<string, string[]>}} recorded
 *   `state.json`, as `recordTokens` wrote it
 * @param {object[]} tokens the current census's tokens
 * @param {string[]} [excluded] the census's `excluded` ids: still there, only
 *   unreadable this run, so never gone and never an arrival
 * @returns {Map<string, string[]>} gone id → current ids with its value; an
 *   empty list for one with no successor
 */
export function findRenames(
  { tokens: known = {}, renamedTokens = {} },
  tokens,
  excluded = [],
) {
  const current = new Set([...tokens.map(({ id }) => id), ...excluded])
  const arrivals = Map.groupBy(
    tokens.filter(({ id }) => !Object.hasOwn(known, id)),
    tokenHash,
  )
  const renames = new Map()
  for (const [id, hash] of Object.entries(known)) {
    if (current.has(id)) continue
    const scored = (arrivals.get(hash) ?? []).map(token => ({
      id: token.id,
      score: sharedSegments(id, token.id),
    }))
    const best = Math.max(...scored.map(({ score }) => score))
    renames.set(
      id,
      scored
        .filter(({ score }) => score === best)
        .map(token => token.id)
        .sort(compareStrings),
    )
  }
  // A rename an earlier snapshot saw, followed through any since.
  for (const [id, targets] of Object.entries(renamedTokens))
    if (!current.has(id))
      renames.set(id, [
        ...new Set(
          targets.flatMap(target =>
            current.has(target) ? [target] : (renames.get(target) ?? []),
          ),
        ),
      ])
  return renames
}

/**
 * What `snapshot` keeps about the tokens: every current id with its value's
 * hash, the parts of each one that has parts, and each rename seen so far
 * that still leads somewhere. An excluded id keeps what the last run knew.
 *
 * @param {object} recorded the last `state.json`, or `{}`
 * @param {object[]} tokens the current census's tokens
 * @param {{excluded?: string[], partsOf?: (token: object) => string[]}} [options]
 *   `excluded`, the census's; `partsOf`, a token's sub-property names
 * @returns {{tokens: Record<string, string>, tokenParts?: Record<string, string[]>, renamedTokens: Record<string, string[]>}}
 */
export function recordTokens(
  recorded,
  tokens,
  { excluded = [], partsOf = () => [] } = {},
) {
  const sorted = entries =>
    Object.fromEntries(entries.sort(([a], [b]) => compareStrings(a, b)))
  const kept = (field, fresh) => [
    ...fresh,
    ...excluded.flatMap(id =>
      Object.hasOwn(recorded[field] ?? {}, id)
        ? [[id, recorded[field][id]]]
        : [],
    ),
  ]
  const tokenParts = sorted(
    kept(
      "tokenParts",
      tokens.flatMap(token => {
        const parts = partsOf(token)
        return parts.length > 0 ? [[token.id, parts]] : []
      }),
    ),
  )
  return {
    tokens: sorted(
      kept(
        "tokens",
        tokens.map(token => [token.id, tokenHash(token)]),
      ),
    ),
    ...(Object.keys(tokenParts).length > 0 ? { tokenParts } : {}),
    renamedTokens: sorted(
      [...findRenames(recorded, tokens, excluded)].filter(
        ([, to]) => to.length > 0,
      ),
    ),
  }
}
