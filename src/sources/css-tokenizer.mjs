/**
 * css-tokenizer.mjs — the one lexical layer both CSS readers share (issue
 * #133): `sources/styles.mjs`'s selector census and `sources/code.mjs`'s
 * custom-property census.
 *
 * Not a parser. It answers the one question both readers got wrong when each
 * regex-scanned raw text: which characters are CSS, and which sit inside a
 * comment, a string or a `url()`. A brace, a semicolon, `//`, `var(` or a
 * `--name` inside any of those three is content, never structure.
 *
 * Every function returns text of the SAME LENGTH as its input, so an index
 * into the masked copy is an index into the original: a reader finds
 * structure and names in the masked text and slices the real text (or counts
 * lines) at the same offsets. Line breaks are always kept, so a line number
 * read from either copy is the same.
 *
 * Dependency-free on purpose (`CLAUDE.md`'s five runtime deps).
 */

// A custom property name, by the CSS identifier grammar
// (https://www.w3.org/TR/css-syntax-3/#ident-token-diagram): `--` followed by
// name code points — letters, digits, `_`, `-`, any non-ASCII code point — or
// an escape (`\` and the next character). Case is significant and kept.
export const CUSTOM_PROPERTY_SOURCE = String.raw`--(?:[A-Za-z0-9_\-]|[\u0080-\uFFFF]|\\[^\n])+`

// Characters that continue an identifier: the left side of a name boundary.
// `.btn--primary` is a class, not a custom property, because `n` precedes it.
const IDENT_CHAR_RE = /[A-Za-z0-9_\-\\]|[\u0080-\uFFFF]/

/** True when the character at `index - 1` would continue an identifier. */
export function continuesIdentifier(text, index) {
  return index > 0 && IDENT_CHAR_RE.test(text[index - 1])
}

const FILL = "_"

function fill(out, text, from, to) {
  for (let j = from; j < to; j++) out[j] = text[j] === "\n" ? "\n" : FILL
}

function blank(out, text, from, to) {
  for (let j = from; j < to; j++) out[j] = text[j] === "\n" ? "\n" : " "
}

// End (exclusive) of a quoted string opening at `start`. A CSS string ends at
// its closing quote or, unterminated, at an unescaped newline; `\` escapes
// the next character, a newline included.
function stringEnd(text, start) {
  const quote = text[start]
  let j = start + 1
  while (j < text.length) {
    const ch = text[j]
    if (ch === "\\") {
      j += 2
      continue
    }
    if (ch === quote) return j + 1
    if (ch === "\n") return j
    j++
  }
  return text.length
}

/**
 * Mask a stylesheet: comments become spaces; the body of every string and
 * every `url()` becomes filler; an escaped structural character becomes
 * filler. Quotes and the `url(`/`)` delimiters stay.
 *
 * @param {string} text stylesheet source
 * @param {{lineComments?: boolean}} [options] `lineComments: true` reads
 *   `//` to end of line as a comment, as SCSS does; plain CSS has no line
 *   comment, so `//` there is text (`url(https://…)` unquoted, a grid line)
 * @returns {{masked: string, clean: string}} `masked` for structure and
 *   names; `clean` is the source with only comments blanked, for the text of
 *   a header or a value
 */
export function maskCss(text, { lineComments = false } = {}) {
  const masked = text.split("")
  const clean = text.split("")
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === "/" && text[i + 1] === "*") {
      const close = text.indexOf("*/", i + 2)
      const end = close === -1 ? text.length : close + 2
      blank(masked, text, i, end)
      blank(clean, text, i, end)
      i = end
      continue
    }
    if (lineComments && ch === "/" && text[i + 1] === "/") {
      const newline = text.indexOf("\n", i)
      const end = newline === -1 ? text.length : newline
      blank(masked, text, i, end)
      blank(clean, text, i, end)
      i = end
      continue
    }
    if (ch === '"' || ch === "'") {
      const end = stringEnd(text, i)
      const bodyEnd = text[end - 1] === ch && end - 1 > i ? end - 1 : end
      fill(masked, text, i + 1, bodyEnd)
      i = end
      continue
    }
    if (ch === "\\") {
      // An escape: the next character is part of a name or a value, never
      // structure (`.a\{`, `--space-0\.5`).
      if (i + 1 < text.length && text[i + 1] !== "\n") masked[i + 1] = FILL
      i += 2
      continue
    }
    if (
      (ch === "u" || ch === "U") &&
      /^url\(/i.test(text.slice(i, i + 4)) &&
      !continuesIdentifier(text, i)
    ) {
      // `url(` with an unquoted body runs to the first unescaped `)`; a
      // quoted one is a string and the loop masks it on the next pass.
      let j = i + 4
      while (j < text.length && /\s/.test(text[j])) j++
      if (text[j] === '"' || text[j] === "'") {
        i = j
        continue
      }
      let end = j
      while (end < text.length && text[end] !== ")") {
        end += text[end] === "\\" ? 2 : 1
      }
      fill(masked, text, j, Math.min(end, text.length))
      i = end
      continue
    }
    i++
  }
  return { masked: masked.join(""), clean: clean.join("") }
}

/**
 * Mask the comments of a script (`.js`, `.jsx`, `.ts`, `.tsx`) to spaces,
 * leaving every string as it is: a custom property in a script lives in a
 * string (`"var(--x)"`, `"--x": v`, `setProperty("--x", v)`). Strings and
 * template literals are skipped so a `//` inside one is not a comment.
 * Regex literals are not recognised; a quote inside one reads as a string
 * opening, which ends at the line's end.
 *
 * @param {string} text script source
 * @returns {string} same length, comments blanked
 */
export function maskScriptComments(text) {
  const out = text.split("")
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    const next = text[i + 1]
    if (ch === "/" && next === "*") {
      const close = text.indexOf("*/", i + 2)
      const end = close === -1 ? text.length : close + 2
      blank(out, text, i, end)
      i = end
      continue
    }
    if (ch === "/" && next === "/") {
      const newline = text.indexOf("\n", i)
      const end = newline === -1 ? text.length : newline
      blank(out, text, i, end)
      i = end
      continue
    }
    if (ch === '"' || ch === "'") {
      i = stringEnd(text, i)
      continue
    }
    if (ch === "`") {
      let j = i + 1
      while (j < text.length && text[j] !== "`") j += text[j] === "\\" ? 2 : 1
      i = j + 1
      continue
    }
    i++
  }
  return out.join("")
}

/**
 * The index just past the `)` that closes the `(` at `open`, in masked text
 * (so a parenthesis inside a string never counts); `-1` when unbalanced.
 */
export function closingParen(masked, open) {
  let depth = 0
  for (let j = open; j < masked.length; j++) {
    if (masked[j] === "(") depth++
    else if (masked[j] === ")") {
      depth--
      if (depth === 0) return j + 1
    }
  }
  return -1
}

/**
 * Whether a stylesheet at `path` has `//` line comments: SCSS does, plain
 * CSS does not.
 */
export function hasLineComments(path) {
  return /\.scss$/i.test(path)
}
