/**
 * component-lookup.mjs — which census entry a contract is about. A file can
 * export several components, each with a contract of its own, so an entry
 * read for one contract carries that contract's `title`.
 */

const key = (file, title) => `${file}\n${title}`

/**
 * @param {Array<{file: string, title?: string}>} [components] a census's entries
 * @returns {(contract: object) => object|undefined} the entry read for the
 *   contract's title, else the one its file has with no title
 */
export function componentLookup(components = []) {
  const entries = new Map(
    components.map(entry => [
      entry.title === undefined ? entry.file : key(entry.file, entry.title),
      entry,
    ]),
  )
  return contract => {
    const path = contract?.sources?.code?.path
    return entries.get(key(path, contract?.title)) ?? entries.get(path)
  }
}
