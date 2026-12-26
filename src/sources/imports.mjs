/**
 * imports.mjs — the import specifiers in a file's text, and the file each one
 * names. A plain-text scan with no compiler, as in `code.mjs`, whose
 * component-usage census reads it: `sources/` core depends on no framework
 * adapter and no peer (D16).
 *
 * A project names its own files three ways, and all three resolve here:
 * relative (`./button`), through a path alias its `tsconfig.json` or
 * `jsconfig.json` declares (`@/ui/button`), and with the extension the build
 * will emit (`./button.js` for `button.tsx`). A package's name resolves to
 * nothing.
 */

import { dirname, join, relative, resolve } from "node:path"

import { stripBom } from "../core/text.mjs"

// One `import`/`export … from "x"` statement. It opens a line, and the scan
// for its `from` never runs past the next line that opens another, so a
// statement with no `from` (`import "./x.css"`) takes nothing from the one
// below it. `import type { X } from "./x"` is left out: it names the file's
// types, not the component.
const STATIC_IMPORT_RE =
  /^[ \t]*(?:export|import)\s+(?!type\s)(?:(?!^[ \t]*(?:export|import)\b)[\s\S])*?\bfrom\b\s*["']([^"']+)["']/gm

// A dynamic `import(...)` call, bare or inside `lazy(() => import("./x"))`
// (issue #254). It has no `from` and can stand anywhere on a line. Only a
// quoted literal: a template literal is a path this scan cannot know.
//
// ponytail: `typeof import("./x")`, which names only types, counts too. Add a
// `(?<!typeof\s)` lookbehind if that proves noisy in practice.
const DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g

/**
 * @param {string} content a source file's text
 * @returns {Array<{specifier: string, index: number}>}
 */
export function importsIn(content) {
  return [STATIC_IMPORT_RE, DYNAMIC_IMPORT_RE].flatMap(re =>
    [...content.matchAll(re)].map(match => ({
      specifier: match[1],
      index: match.index,
    })),
  )
}

// Tried in this order — the path as written, then each extension, then each
// as a directory's `index` — so the answer is the same even when `./Icon.tsx`
// and `./Icon/index.tsx` both exist.
const RESOLVE_SUFFIXES = [
  "",
  ".tsx",
  ".ts",
  ".jsx",
  ".js",
  "/index.tsx",
  "/index.ts",
  "/index.jsx",
  "/index.js",
]

// A stat that fails (a permission, a link that went away between the two
// calls) is "not a file": the import resolves to nothing rather than crashing.
function isFile(path, fs) {
  try {
    // `existsSync` alone is true for a directory: `./icon` would resolve to
    // the `icon/` folder rather than to its `index.tsx`.
    return fs.existsSync(path) && fs.statSync(path).isFile()
  } catch {
    return false
  }
}

function fileAt(base, fs) {
  const source = base.replace(/\.[cm]?jsx?$/, "")
  return (
    [
      ...RESOLVE_SUFFIXES.map(suffix => base + suffix),
      // What an emitted name was built from, last: a real `x.js` is what
      // `./x.js` says it is.
      ...(source === base ? [] : [".tsx", ".ts", ".jsx"]).map(
        suffix => source + suffix,
      ),
    ].find(path => isFile(path, fs)) ?? null
  )
}

// `tsconfig.json` is JSON with comments and trailing commas. A string is
// matched first, whole, so nothing inside one is taken for either.
function parseJsonc(text) {
  const keepStrings = (match, string) => string ?? ""
  return JSON.parse(
    stripBom(text)
      .replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, keepStrings)
      .replace(/("(?:[^"\\]|\\.)*")|,(?=\s*[}\]])/g, keepStrings),
  )
}

const list = value => [value ?? []].flat()

const isObject = value =>
  typeof value === "object" && value !== null && !Array.isArray(value)

// The `baseUrl` and `paths` a config ends up with, each with the folder it is
// relative to: its own, else the last config it extends that has one, else the
// first project it references. A config that cannot be read has neither.
function pathOptions(file, fs, seen) {
  if (seen.has(file) || !isFile(file, fs)) return {}
  seen.add(file)
  let config
  try {
    config = parseJsonc(fs.readFileSync(file, "utf8"))
  } catch {
    return {}
  }
  const dir = dirname(file)
  const own = config?.compilerOptions ?? {}
  const from = (specifier, name) => {
    const path = resolve(dir, specifier)
    return [path, `${path}.json`, join(path, name)].find(at => isFile(at, fs))
  }
  const inherited = (specifiers, name) =>
    specifiers
      .filter(specifier => typeof specifier === "string")
      .map(specifier => from(specifier, name))
      .filter(Boolean)
      .map(path => pathOptions(path, fs, seen))
  const options = Object.assign(
    {},
    ...inherited(list(config?.extends), "tsconfig.json"),
    typeof own.baseUrl === "string" && { baseUrl: resolve(dir, own.baseUrl) },
    isObject(own.paths) && { paths: own.paths, pathsDir: dir },
  )
  if (options.paths || options.baseUrl) return options
  return (
    inherited(
      list(config?.references).map(reference => reference?.path),
      "tsconfig.json",
    ).find(found => found.paths || found.baseUrl) ?? {}
  )
}

// The options of the nearest config at or above `dir`, as TypeScript stops at
// the first one that exists whether or not it sets any; none above `root`.
function nearestPathOptions(dir, root, fs) {
  const top =
    root && !relative(root, dir).startsWith("..") ? resolve(root) : null
  for (let at = dir; ; at = dirname(at)) {
    const file = ["tsconfig.json", "jsconfig.json"]
      .map(name => join(at, name))
      .find(path => isFile(path, fs))
    if (file) return pathOptions(file, fs, new Set())
    if (at === top || dirname(at) === at) return {}
  }
}

/**
 * A resolver for the import specifiers of every file under `dir`.
 *
 * @param {string} dir absolute; its nearest path aliases apply
 * @param {{existsSync: Function, readFileSync: Function, statSync: Function}} fs
 * @param {string} [root] absolute project root: no config above it applies
 * @returns {(fromFile: string, specifier: string) => string|null} the
 *   absolute path of the file named, or null for a package or no file
 */
export function createImportResolver(dir, fs, root) {
  const { baseUrl, paths = {}, pathsDir } = nearestPathOptions(dir, root, fs)
  const aliases = Object.entries(paths)
    .map(([pattern, targets]) => {
      const [prefix, suffix] = pattern.split("*")
      // A target that is not a string names no file.
      const named = list(targets).filter(target => typeof target === "string")
      return { pattern, prefix, suffix, targets: named }
    })
    // An exact name first, then the longest text before the `*`, as
    // TypeScript picks one.
    .sort((a, b) => b.prefix.length - a.prefix.length)
    .sort((a, b) => Number(b.suffix === undefined) - (a.suffix === undefined))

  return (fromFile, specifier) => {
    if (/^\.\.?(?:\/|$)/.test(specifier))
      return fileAt(resolve(dirname(fromFile), specifier), fs)
    const alias = aliases.find(({ pattern, prefix, suffix }) =>
      suffix === undefined
        ? specifier === pattern
        : specifier.length >= prefix.length + suffix.length &&
          specifier.startsWith(prefix) &&
          specifier.endsWith(suffix),
    )
    if (alias) {
      const star = specifier.slice(
        alias.prefix.length,
        specifier.length - (alias.suffix ?? "").length,
      )
      for (const target of alias.targets) {
        const found = fileAt(
          resolve(
            baseUrl ?? pathsDir,
            target.replace("*", () => star),
          ),
          fs,
        )
        if (found) return found
      }
    }
    return baseUrl ? fileAt(join(baseUrl, specifier), fs) : null
  }
}
