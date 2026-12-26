/**
 * imports.mjs — the import specifiers in a file's text, and the file each one
 * names. A plain-text scan with no compiler, as in `code.mjs`, whose
 * component-usage census reads it: `sources/` core depends on no framework
 * adapter and no peer (D16).
 *
 * A project names its own files four ways, and all four resolve here:
 * relative (`./button`), through a path alias its `tsconfig.json` or
 * `jsconfig.json` declares (`@/ui/button`), through its own `package.json`
 * (`#ui/button` in `imports`, or the package's own name), and with the
 * extension the build will emit (`./button.js` for `button.tsx`). Another
 * package's name resolves to nothing, and so does a `package.json` entry that
 * names only built files.
 */

import { dirname, join, relative, resolve, sep } from "node:path"

import { parseJson, stripBom } from "../core/text.mjs"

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
// as a directory's `index`, then each platform's own file, which a
// bundler for that platform picks for a plain `./button` — so the answer is the same even when `./Icon.tsx`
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
  ...["native", "ios", "android", "web"].flatMap(platform =>
    [".tsx", ".ts", ".jsx", ".js"].map(suffix => `.${platform}${suffix}`),
  ),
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

// The first of `names` in the nearest folder at or above `dir` that has one,
// or null; none above `root`.
function nearestFile(dir, root, names, fs) {
  const top =
    root && !relative(root, dir).startsWith("..") ? resolve(root) : null
  for (let at = dir; ; at = dirname(at)) {
    const file = names
      .map(name => join(at, name))
      .find(path => isFile(path, fs))
    if (file) return file
    if (at === top || dirname(at) === at) return null
  }
}

// The options of the nearest config at or above `dir`, as TypeScript stops at
// the first one that exists whether or not it sets any.
function nearestPathOptions(dir, root, fs) {
  const file = nearestFile(dir, root, ["tsconfig.json", "jsconfig.json"], fs)
  return file ? pathOptions(file, fs, new Set()) : {}
}

// Every file a `package.json` target names, whatever the condition: a string,
// a list, or conditions, nested to any depth.
const targetsIn = target =>
  isObject(target) || Array.isArray(target)
    ? Object.values(target).flatMap(targetsIn)
    : typeof target === "string"
      ? [target]
      : []

// `{pattern: target}`, as `paths`, `imports` and `exports` all write it, ready
// to be asked: an exact name first, then the longest text before the `*`, as
// both TypeScript and Node pick one.
function patternMatcher(entries) {
  const patterns = Object.entries(entries)
    .map(([pattern, target]) => {
      const [prefix, suffix] = pattern.split("*")
      return { pattern, prefix, suffix, targets: targetsIn(target) }
    })
    .sort((a, b) => b.prefix.length - a.prefix.length)
    .sort((a, b) => Number(b.suffix === undefined) - (a.suffix === undefined))

  // The targets the name leads to, or null when no pattern takes it.
  return name => {
    const found = patterns.find(({ pattern, prefix, suffix }) =>
      suffix === undefined
        ? name === pattern
        : name.length >= prefix.length + suffix.length &&
          name.startsWith(prefix) &&
          name.endsWith(suffix),
    )
    if (!found) return null
    const star = name.slice(
      found.prefix.length,
      name.length - (found.suffix ?? "").length,
    )
    return found.targets.map(target => target.replaceAll("*", () => star))
  }
}

// What the nearest `package.json` at or above `dir` lets its own files import
// by: a function from a specifier to the paths it may name.
function ownPackage(dir, root, fs) {
  const file = nearestFile(dir, root, ["package.json"], fs)
  let manifest
  try {
    manifest = parseJson(fs.readFileSync(file, "utf8"))
  } catch {
    return () => []
  }
  const { name, imports, exports, module, main } = isObject(manifest)
    ? manifest
    : {}
  const under = targets =>
    (targets ?? [])
      .filter(target => target.startsWith("./")) // else another package's
      .map(target => join(dirname(file), target))
  const fromImports = patternMatcher(isObject(imports) ? imports : {})
  // With no `exports`, every file is open.
  const open = exports ?? {
    ".": [module, main, "index"].filter(Boolean).map(entry => `./${entry}`),
    "./*": "./*",
  }
  // `exports` may be the `.` entry alone.
  const isMap =
    isObject(open) && Object.keys(open).every(key => key.startsWith("."))
  const fromExports = patternMatcher(isMap ? open : { ".": open })
  return specifier => {
    if (specifier.startsWith("#")) return under(fromImports(specifier))
    if (specifier !== name && !specifier.startsWith(`${name}/`)) return []
    return under(fromExports(`.${specifier.slice(name.length)}`))
  }
}

// Whether a package of this name is installed at or above `folder`.
function isInstalled(folder, specifier, fs) {
  const parts = specifier.split("/")
  const packageName = parts.slice(0, specifier.startsWith("@") ? 2 : 1)
  for (let at = folder; ; at = dirname(at)) {
    if (fs.existsSync(join(at, "node_modules", ...packageName))) return true
    if (dirname(at) === at) return false
  }
}

/**
 * A resolver for the import specifiers of every file under `dir`.
 *
 * @param {string} dir absolute; its nearest path aliases apply
 * @param {{existsSync: Function, readFileSync: Function, statSync: Function}} fs
 * @param {string} [root] absolute project root: no config above it applies
 * @returns {((fromFile: string, specifier: string) => string|null) & {isBroken: (fromFile: string, specifier: string) => boolean}}
 *   the absolute path of the file named, or null for a package or no file.
 *   `isBroken` tells the two behind a null apart: true when the specifier
 *   names a file in a folder of the project that has no such file, false when
 *   it may name a package or a file only a build puts there
 */
export function createImportResolver(dir, fs, root) {
  const { baseUrl, paths = {}, pathsDir } = nearestPathOptions(dir, root, fs)
  const fromPaths = patternMatcher(paths)
  // Each file's own package, by folder: one tree can hold several.
  const packages = new Map()
  const packageOf = folder => {
    if (!packages.has(folder))
      packages.set(folder, ownPackage(folder, root, fs))
    return packages.get(folder)
  }
  const isRelative = specifier => /^\.\.?(?:\/|$)/.test(specifier)
  const aliased = specifier =>
    (fromPaths(specifier) ?? []).map(target =>
      resolve(baseUrl ?? pathsDir, target),
    )
  // The paths a specifier may name, each group tried before the next.
  const candidates = (folder, specifier) => {
    if (isRelative(specifier)) return [resolve(folder, specifier)]
    return [
      ...aliased(specifier),
      ...(baseUrl ? [join(baseUrl, specifier)] : []),
    ]
  }
  const inside = path => path.startsWith(resolve(dir) + sep)

  const resolveImport = (fromFile, specifier) => {
    const folder = dirname(fromFile)
    for (const path of candidates(folder, specifier)) {
      const found = fileAt(path, fs)
      if (found) return found
    }
    if (isRelative(specifier)) return null
    // One entry can name the source and what is built from it, by condition:
    // the one under `dir` is the file that was written.
    const own = packageOf(folder)(specifier)
      .map(path => fileAt(path, fs))
      .filter(Boolean)
    return own.find(inside) ?? own[0] ?? null
  }
  const isBroken = (fromFile, specifier) => {
    if (isRelative(specifier)) return true
    // An alias can have the shape of a package's name (`@acme/*`).
    return (
      aliased(specifier).some(path => fs.existsSync(dirname(path))) &&
      !isInstalled(dirname(fromFile), specifier, fs)
    )
  }
  return Object.assign(resolveImport, { isBroken })
}
