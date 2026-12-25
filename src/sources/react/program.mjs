/**
 * program.mjs — one parse per source file, shared by the React readers:
 * `extract.mjs` (props), `jsx.mjs` (structure) and `styling.mjs` (issue #217).
 *
 * A census builds one TypeScript program per component, and each program used
 * to parse the component's whole import tree again, type libraries included.
 * The programs stay separate, so the checker answers exactly as it did; only
 * the parsed files are shared between them, the way an editor's language
 * service shares them between projects.
 *
 * A file is parsed again when it changed on disk, so a long-lived process
 * (the MCP server) never answers from an old one. One project's files are
 * held at a time: another project, another TypeScript install, or options
 * that parse differently start over.
 */

import { statSync } from "node:fs"
import { resolve } from "node:path"

// Options that change which files a program loads, never how one parses or
// binds: programs that differ only in these share their files.
const LOADING_ONLY = new Set([
  "allowJs",
  "baseUrl",
  "paths",
  "noResolve",
  "noLib",
  "types",
])

// `files`: absolute path → {version, sourceFile}.
let store = { ts: null, key: null, files: new Map() }

function filesFor(ts, root, options) {
  const key = JSON.stringify([root, options], (name, value) =>
    LOADING_ONLY.has(name) ? undefined : value,
  )
  if (store.ts !== ts || store.key !== key)
    store = { ts, key, files: new Map() }
  return store.files
}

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
 * @param {object} options compiler options
 * @param {string} [root] the project the file belongs to
 * @returns {object} a TypeScript `Program`
 */
export function createFileProgram(ts, filePath, options, root) {
  const files = filesFor(ts, root, options)
  const host = ts.createCompilerHost(options)

  host.getSourceFile = (fileName, languageVersionOrOptions) => {
    const path = resolve(fileName)
    const version = versionOf(path)
    const held = files.get(path)
    if (held && held.version === version) return held.sourceFile
    const text = host.readFile(fileName)
    if (text === undefined) {
      files.delete(path)
      return undefined
    }
    const sourceFile = ts.createSourceFile(
      fileName,
      text,
      languageVersionOrOptions,
      true, // parent links, which `styling.mjs` reads
    )
    files.set(path, { version, sourceFile })
    return sourceFile
  }

  return ts.createProgram([filePath], options, host)
}

/**
 * One file's syntax and nothing it imports, for a reader that needs no types:
 * no library, no `@types`. The parse is the shared one.
 *
 * @param {object} ts the loaded `typescript`
 * @param {string} filePath
 * @param {object} options compiler options
 * @param {string} [root] the project the file belongs to
 * @returns {object|undefined} a `SourceFile`, or undefined when there is none
 */
export function parseFile(ts, filePath, options, root) {
  return createFileProgram(
    ts,
    filePath,
    { ...options, noResolve: true, noLib: true, types: [] },
    root,
  ).getSourceFile(filePath)
}
