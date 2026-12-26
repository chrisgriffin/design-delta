/**
 * component-titles.mjs — which contract titles choose the components in each
 * component file, for every command that censuses a contract's code.
 */

/**
 * Each component file's contract titles, keyed by the contract's
 * `sources.code.path` — what the census labels a file by. The adapter picks
 * each component by its title, never by the order a file declares its exports
 * in (issue #131).
 *
 * @param {Array<{contract: object}>} contracts loaded contracts
 * @returns {Map<string, string[]>}
 */
export function componentTitles(contracts) {
  const titles = new Map()
  for (const { contract } of contracts) {
    const path = contract?.sources?.code?.path
    if (!path || typeof contract.title !== "string") continue
    const known = titles.get(path) ?? []
    if (!known.includes(contract.title))
      titles.set(path, [...known, contract.title])
  }
  return titles
}
