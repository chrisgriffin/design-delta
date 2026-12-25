/**
 * program.mjs — one parse per source file, shared by every reader in this
 * directory (issue #217).
 *
 * A census builds one TypeScript program per component, and each program used
 * to parse the component's whole import tree again, type libraries included.
 * The programs stay separate, so the checker answers exactly as it did; only
 * the parsed files are shared between them, the way an editor's language
 * service shares them between projects.
 *
 * Sharing is safe because every program here parses with the same options:
 * the callers' options differ only in how an import RESOLVES (`baseUrl`,
 * `paths`, `noResolve`), which parsing never reads. An option that changes
 * how a file parses or binds (`target`, `jsx`, `strict`) must stay the same
 * for all of them.
 *
 * A file is parsed again when it changed on disk, so a long-lived process
 * (the MCP server) never answers from an old one.
 */

import { statSync } from "node:fs"
import { resolve } from "node:path"

// Per TypeScript install, since one install's parsed file means nothing to
// another: absolute path → {version, sourceFile}.
const parsedBy = new WeakMap()

// What the file on disk is now, or null when there is none. Nanosecond times
// and the inode, so an edit that keeps the size still reads as one.
function versionOf(path) {
  const stat = statSync(path, { bigint: true, throwIfNoEntry: false })
  return stat
    ? `${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`
    : null
}

/**
 * A program over one file, whose source files are shared with every other
 * program this function built.
 *
 * @param {object} ts the loaded `typescript`
 * @param {string} filePath
 * @param {object} options compiler options, see the module docblock for what
 *   may differ between callers
 * @returns {object} a TypeScript `Program`
 */
export function createFileProgram(ts, filePath, options) {
  if (!parsedBy.has(ts)) parsedBy.set(ts, new Map())
  const parsed = parsedBy.get(ts)
  const host = ts.createCompilerHost(options)

  host.getSourceFile = (fileName, languageVersionOrOptions) => {
    const path = resolve(fileName)
    const version = versionOf(path)
    const held = parsed.get(path)
    if (held && held.version === version) return held.sourceFile
    const text = host.readFile(fileName)
    if (text === undefined) return undefined
    const sourceFile = ts.createSourceFile(
      fileName,
      text,
      languageVersionOrOptions,
    )
    parsed.set(path, { version, sourceFile })
    return sourceFile
  }

  return ts.createProgram([filePath], options, host)
}
