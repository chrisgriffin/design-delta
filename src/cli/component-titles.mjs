/**
 * component-titles.mjs — which contract title picks the component in each
 * component file, for every command that censuses a contract's code.
 *
 * One rule, shared: `audit` (the census) and `snapshot` (the hashes
 * `intent.verifiedAgainst` is checked against) must read the SAME component
 * from a file, or a hash recorded by one never matches the other's
 * (issue #131).
 */

/**
 * Each component file's contract title, keyed by the contract's
 * `sources.code.path` — what the census labels a file by. The adapter picks
 * the component by it, never by the order a file declares its exports in. A
 * file two contracts name under different titles is left out: either title
 * would be a guess, and the census holds one entry a file.
 *
 * @param {Array<{contract: object}>} contracts loaded contracts
 * @returns {Map<string, string>}
 */
export function componentTitles(contracts) {
  const titles = new Map()
  const conflicted = new Set()
  for (const { contract } of contracts) {
    const path = contract?.sources?.code?.path
    if (!path || typeof contract.title !== "string") continue
    if (titles.has(path) && titles.get(path) !== contract.title)
      conflicted.add(path)
    titles.set(path, contract.title)
  }
  for (const path of conflicted) titles.delete(path)
  return titles
}
