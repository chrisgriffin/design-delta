/**
 * paths.mjs — path and directory-walk helpers shared by every layer.
 *
 * This module is `core/`: it touches no fs of its own — `collectFilesSorted`
 * takes an injected `fs` so it can be driven with fixture data.
 */

import { isAbsolute, join, posix, relative, sep } from "node:path"

import { compareStrings } from "./text.mjs"

/** Root-relative path with `/` separators regardless of platform. */
export function toPosixRelative(root, absPath) {
  return relative(root, absPath).split(sep).join("/")
}

/**
 * One spelling for a configured or contracted path: `/` separators, no `./`
 * segments, no trailing `/`, and an absolute path under `root` made
 * root-relative. `./ui/button.css`, `ui//button.css` and `ui/button.css` are
 * the same file and compare equal once they pass through here (issue #135).
 *
 * @param {string} value as written
 * @param {string} [root] project root an absolute path is made relative to
 * @returns {string}
 */
export function normalizeRelativePath(value, root) {
  if (typeof value !== "string" || value === "") return value
  if (isAbsolute(value)) {
    if (!root) return value
    const rel = toPosixRelative(root, value)
    return rel === "" || rel.startsWith("../") || rel === ".." ? value : rel
  }
  // Strip the trailing `/` before the `.` check: `./` normalizes to `./`, and
  // must reach the same empty path `.` does (#172).
  const normal = posix.normalize(value.replace(/\\/g, "/")).replace(/\/+$/, "")
  return normal === "." ? "" : normal
}

// Never part of a project's own source: installed packages, and tool state
// (`.git`, a framework's build output, a cache). Walking them reads a dependency's files as the
// project's and reports them (issue #135).
const isSkippedDirectory = name =>
  name === "node_modules" || name.startsWith(".")

// `paths.ignore`: root-relative paths, each a file or a directory whose whole
// subtree is skipped.
function isIgnored(relPath, ignore) {
  return ignore.some(
    entry => relPath === entry || relPath.startsWith(`${entry}/`),
  )
}

/**
 * Recursive directory walk, sorted at EVERY level before recursing — Node
 * does not guarantee `readdirSync` order, and an unsorted walk would let
 * filesystem iteration order leak into which occurrence lands first (the
 * determinism gate, ADR-001).
 *
 * The one walk every census uses (issue #135). It skips `node_modules`,
 * every dot-directory and each `options.ignore` entry; follows a symlink to a
 * file; does not follow a symlink to a directory (a cycle is one link away)
 * and reports it;
 * and never throws. A root that names a file, a directory it cannot read, and
 * a link it cannot resolve or will not follow each become a diagnostic in
 * `options.diagnostics` naming the path and `options.key`, and the walk goes
 * on. A missing root is zero files with no diagnostic: the caller decides
 * whether absence is a problem.
 *
 * @param {string} dirAbs
 * @param {string[]} suffixes file-name suffixes to accept
 * @param {{existsSync: Function, readdirSync: Function, statSync?: Function}} fs
 * @param {object} [options]
 * @param {string} [options.root] project root: diagnostics name paths
 *   relative to it, and `ignore` entries are matched against it
 * @param {string[]} [options.ignore] root-relative paths to skip
 * @param {string} [options.key] the config key the walk serves
 *   (`paths.componentsDir`), named in each diagnostic
 * @param {object[]} [options.diagnostics] where diagnostics are pushed
 * @returns {string[]} absolute paths
 */
export function collectFilesSorted(dirAbs, suffixes, fs, options = {}) {
  const { root, key = "a scan root", diagnostics = [] } = options
  const ignore = (options.ignore || [])
    .map(entry => normalizeRelativePath(entry, root))
    .filter(Boolean)
  const label = abs => (root ? toPosixRelative(root, abs) : abs)
  const report = (code, abs, message) =>
    diagnostics.push({ code, file: label(abs), key, message })
  const files = []

  if (!fs.existsSync(dirAbs)) return files
  if (fs.statSync) {
    let stat
    try {
      stat = fs.statSync(dirAbs)
    } catch (err) {
      report(
        "path-unreadable",
        dirAbs,
        `could not read ${label(dirAbs)} (${key}): ${err.message}`,
      )
      return files
    }
    if (!stat.isDirectory()) {
      report(
        "path-not-directory",
        dirAbs,
        `${key} names ${label(dirAbs)}, which is a file, not a directory — nothing under it was scanned`,
      )
      return files
    }
  }

  function walk(dir) {
    let entries
    try {
      entries = [...fs.readdirSync(dir, { withFileTypes: true })]
    } catch (err) {
      report(
        "path-unreadable",
        dir,
        `could not read ${label(dir)} (under ${key}): ${err.message} — nothing under it was scanned`,
      )
      return
    }
    entries.sort((a, b) => compareStrings(a.name, b.name))
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (
        root &&
        ignore.length &&
        isIgnored(toPosixRelative(root, full), ignore)
      )
        continue
      if (entry.isDirectory()) {
        if (!isSkippedDirectory(entry.name)) walk(full)
        continue
      }
      const wanted = suffixes.some(suffix => entry.name.endsWith(suffix))
      if (entry.isSymbolicLink?.()) {
        // An fs with no statSync cannot tell where a link goes: take a link
        // with a wanted name as the file it names, as a plain read would.
        if (!fs.statSync) {
          if (wanted) files.push(full)
          continue
        }
        let target
        try {
          target = fs.statSync(full)
        } catch (err) {
          // Only a link the walk would have read: an editor's lock file is a
          // dangling link too, and says nothing about the project.
          if (wanted)
            report(
              "path-unreadable",
              full,
              `could not read ${label(full)} (under ${key}): ${err.message} — a link whose target is missing or unreadable`,
            )
          continue
        }
        if (target.isDirectory()) {
          if (isSkippedDirectory(entry.name)) continue
          report(
            "path-not-followed",
            full,
            `${label(full)} (under ${key}) is a link to a directory, and links to directories are not followed — add it to paths.ignore, or point ${key} at the real directory`,
          )
          continue
        }
        if (!wanted || !target.isFile()) continue
      } else if (!wanted || (entry.isFile && !entry.isFile())) continue
      files.push(full)
    }
  }

  walk(dirAbs)
  return files
}
