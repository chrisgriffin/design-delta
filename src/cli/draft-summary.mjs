/**
 * draft-summary.mjs — what `init`'s drafting pass read from the code and what
 * it could not, as text. Every component and file the pass looked at is
 * counted on one side or the other, so a gap is never left for the reader to
 * notice.
 */

import { listStylesSuffixes } from "../core/config.mjs"
import { toPosixRelative } from "../core/paths.mjs"

// Names shown under one reason before the rest become a count.
const SHOWN = 10

/**
 * `1 component`, `2 components`.
 *
 * @param {number} count
 * @param {string} noun
 * @returns {string}
 */
export const plural = (count, noun) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`

function section(heading, rows) {
  if (rows.length === 0) return []
  const rest = rows.length - SHOWN
  return [
    `  ${heading}`,
    ...rows.slice(0, SHOWN).map(row => `    ${row}`),
    ...(rest > 0 ? [`    and ${rest} more`] : []),
  ]
}

// How many `_scaffold` notes a drafted contract carries, at any depth.
function notesIn(value) {
  if (value === null || typeof value !== "object") return 0
  return Object.entries(value).reduce(
    (sum, [key, child]) => sum + (key === "_scaffold" ? 1 : notesIn(child)),
    0,
  )
}

/**
 * @param {{files: string[], exported: Array<{file: string}>}} listed a
 *   `listUncontracted` result
 * @param {{drafted: Array<{record: object, contract: object}>, refused: Array<{file: string, title: string, reason: string}>}} result
 *   a `draftUncontracted` result
 * @param {{config: object, root: string}} options
 * @returns {string}
 */
export function renderDraftSummary(
  { files, exported },
  { drafted, refused },
  { config, root },
) {
  const holding = new Set(exported.map(({ file }) => file))
  const empty = files
    .map(file => toPosixRelative(root, file))
    .filter(file => !holding.has(file))
  const missing = [
    ...section(
      `${plural(refused.length, "component")} got no contract:`,
      refused.map(({ title, file, reason }) => `${title} (${file}): ${reason}`),
    ),
    ...section(
      `${plural(empty.length, "file")} had no component design-delta could find:`,
      empty,
    ),
  ]

  const titled = rows => rows.map(({ record }) => record.title)
  const unset = listStylesSuffixes(config).length === 0
  const partial = [
    ...section(
      `${plural(drafted.filter(noAnatomy).length, "contract")} without anatomy, because the markup could not be read:`,
      titled(drafted.filter(noAnatomy)),
    ),
    ...(unset && drafted.length > 0
      ? [
          "  Every contract is without styles: `conventions.stylesSuffix` is not set in the config.",
        ]
      : section(
          `${plural(drafted.filter(unstyled).length, "contract")} without styles, because no style file beside the component could be matched to its markup:`,
          titled(drafted.filter(unstyled)),
        )),
    ...section(
      `${plural(drafted.filter(noted).length, "contract")} with a \`_scaffold\` note where the code did not settle the answer:`,
      drafted
        .filter(noted)
        .map(
          ({ record, contract }) =>
            `${record.output}: ${plural(notesIn(contract), "note")}`,
        ),
    ),
  ]

  return [
    `Read ${plural(files.length, "file")} and drafted ${plural(drafted.length, "contract")}.`,
    ...(missing.length > 0 ? ["", "Could not read:", ...missing] : []),
    ...(partial.length > 0 ? ["", "Drafted in part:", ...partial] : []),
    ...(drafted.length > 0
      ? [
          "",
          "Each draft records what the code does today. Read it and correct it: it becomes the source of truth once you keep it.",
        ]
      : []),
    "",
  ].join("\n")
}

const noAnatomy = ({ contract }) => !contract.anatomy
const unstyled = ({ contract }) => !contract.styles
const noted = ({ contract }) => notesIn(contract) > 0
