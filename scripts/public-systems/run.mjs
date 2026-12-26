/**
 * run.mjs — how much of a real design system the engine reads.
 *
 *   npm run public-systems                  every system, against the baseline
 *   npm run public-systems -- mantine       only the ones named
 *   npm run public-systems -- --update      write what this run read as the baseline
 *
 * `systems.json` pins each public design system to one commit, so a number
 * that moves moved because the engine did. For each, this fetches only the
 * folders it reads, drafts a contract for every component with
 * `design-delta scaffold`, audits the result, and counts:
 *
 *   components  what the files export (`count-exports.mjs`, not the engine)
 *   read        those the engine drafted a contract for
 *   structure   those whose rendered markup it read too
 *   errors      error findings on contracts just drafted from the code: each
 *               is the engine disagreeing with itself
 *
 * It exits 1 when a number is worse than `baseline.json`. It needs the network
 * the first time, so it is run by hand and is no part of `npm run verify`.
 * Nothing of the systems is installed or executed: they are only read.
 */

import { execFile } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import { isMain } from "../../src/cli/flags.mjs"
import { countableExports } from "./count-exports.mjs"

const here = name => fileURLToPath(new URL(name, import.meta.url))
const ENGINE = here("../../src/cli/main.mjs")
const CONTRACTS = ".design-delta-contracts"
const CONFIG = ".design-delta-run.json"
const HOLDS_NO_COMPONENT = /\.(?:stories|story|test|spec)\.tsx$/

// The numbers a baseline keeps, each with whether more of it is better.
const MEASURES = { read: true, structure: true, errors: false }

const run = promisify(execFile)

const readJson = path => JSON.parse(readFileSync(path, "utf8"))

/**
 * The system's folder at its pinned commit, fetched when it is not there yet.
 *
 * @param {{name: string, repo: string, commit: string, sparse: string[]}} system
 * @param {string} cacheDir
 * @returns {Promise<string>}
 */
async function checkOut({ name, repo, commit, sparse }, cacheDir) {
  const dir = join(cacheDir, `${name}-${commit.slice(0, 12)}`)
  const git = (...args) => run("git", ["-C", dir, ...args])
  if (!existsSync(join(dir, ".git"))) {
    mkdirSync(dir, { recursive: true })
    await git("init", "-q")
    await git("sparse-checkout", "set", ...sparse)
  }
  const at = await git("rev-parse", "HEAD").catch(() => null)
  if (at?.stdout.trim() !== commit)
    await git("fetch", "-q", "--depth=1", "--filter=blob:none", repo, commit)
  // Forced, so a file somebody edited in the cache is put back.
  await git("checkout", "-q", "--force", "--detach", commit)
  return dir
}

// `design-delta <argv> --json`. A command that exits 1 because it found
// something still printed its report.
async function engine(argv, cwd) {
  const args = [ENGINE, "--config", CONFIG, "--quiet", ...argv, "--json"]
  const options = { cwd, maxBuffer: 1 << 29 }
  const { stdout, stderr } = await run(process.execPath, args, options).catch(
    error => error,
  )
  if (!stdout) throw new Error(`design-delta ${argv[0]} failed: ${stderr}`)
  return JSON.parse(stdout)
}

// The components each file under the system's folder exports.
function exportsByFile(root, { componentsDir, ignore = [] }) {
  const files = readdirSync(join(root, componentsDir), { recursive: true })
    .map(file => `${componentsDir}/${file.replaceAll("\\", "/")}`)
    .filter(
      file =>
        file.endsWith(".tsx") &&
        !HOLDS_NO_COMPONENT.test(file) &&
        !ignore.some(folder => file.startsWith(`${folder}/`)),
    )
  return new Map(
    files.map(file => [
      file,
      [
        ...countableExports(
          file,
          readFileSync(join(root, file), "utf8"),
        ).values(),
      ],
    ]),
  )
}

/**
 * How many of the counted components the engine drafted, matched by file and
 * by name: a component the engine found and the count did not is no credit
 * for one it missed.
 *
 * @param {Map<string, Array<Set<string>>>} exported each file's components,
 *   each as the names it is known by
 * @param {Array<{file: string, title: string}>} records what the engine drafted
 * @returns {number}
 */
export function readOf(exported, records) {
  const titles = Map.groupBy(records, ({ file }) => file)
  return [...exported].reduce((sum, [file, components]) => {
    const drafted = new Set(titles.get(file)?.map(({ title }) => title))
    const read = components.filter(names =>
      [...names].some(name => drafted.has(name)),
    )
    return sum + read.length
  }, 0)
}

/**
 * @param {object} system one entry of `systems.json`
 * @param {string} cacheDir
 * @returns {Promise<{components: number, read: number, structure: number, errors: number}>}
 */
export async function measure(system, cacheDir) {
  const root = join(await checkOut(system, cacheDir), system.root)
  const paths = { ...system.config.paths, contractsDir: CONTRACTS }
  const clear = () => {
    for (const name of [CONTRACTS, CONFIG])
      rmSync(join(root, name), { recursive: true, force: true })
  }
  clear()
  try {
    writeFileSync(
      join(root, CONFIG),
      JSON.stringify({ ...system.config, paths }),
    )
    const drafted = await engine(["scaffold", "--uncontracted"], root)
    const report = await engine(["audit", "--components", "--anatomy"], root)

    const exported = exportsByFile(root, paths)
    const within = records => readOf(exported, records)
    return {
      components: [...exported.values()].reduce(
        (sum, components) => sum + components.length,
        0,
      ),
      read: within(drafted),
      structure: within(drafted.filter(row => row.anatomyNodeCount > 0)),
      errors: report.findings.filter(({ severity }) => severity === "error")
        .length,
    }
  } finally {
    clear()
  }
}

/**
 * What changed against the baseline, in words.
 *
 * @param {object} now a `measure` result
 * @param {object|undefined} before the baseline's entry for the same system
 * @returns {{worse: boolean, note: string}}
 */
export function compare(now, before) {
  if (!before) return { worse: false, note: "not in the baseline" }
  const moved = Object.keys(MEASURES).filter(key => now[key] !== before[key])
  if (moved.length === 0) return { worse: false, note: "as the baseline" }
  return {
    worse: moved.some(key => now[key] > before[key] !== MEASURES[key]),
    note: moved.map(key => `${key} was ${before[key]}`).join(", "),
  }
}

const share = ({ read, components }) =>
  `${read} of ${components} components read (${Math.floor((100 * read) / components)}%)`

/**
 * @param {string[]} argv `--update`, and the names of the systems to run
 * @param {{systems: object[], baselinePath: string, cacheDir: string}} options
 * @returns {Promise<number>} the exit code
 */
export async function runPublicSystems(
  argv,
  { systems, baselinePath, cacheDir },
) {
  const update = argv.includes("--update")
  const names = argv.filter(arg => arg !== "--update")
  const unknown = names.filter(name => !systems.some(s => s.name === name))
  if (unknown.length > 0) {
    console.error(
      `No system named ${unknown.join(", ")}. There are: ${systems.map(s => s.name).join(", ")}.`,
    )
    return 1
  }
  const chosen = systems.filter(
    ({ name }) => names.length === 0 || names.includes(name),
  )
  const baseline = existsSync(baselinePath) ? readJson(baselinePath) : {}

  // Two at a time: each one holds a whole library's syntax trees.
  const results = []
  const queue = [...chosen.entries()]
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [index, system] = next
      results[index] = await measure(system, cacheDir)
    }
  }
  await Promise.all([worker(), worker()])

  let worse = false
  const total = { read: 0, components: 0 }
  for (const [index, { name }] of chosen.entries()) {
    const now = results[index]
    const verdict = compare(now, baseline[name])
    worse ||= verdict.worse
    total.read += now.read
    total.components += now.components
    console.log(
      `${verdict.worse ? "WORSE" : "OK   "} ${name}: ${share(now)}, ` +
        `structure of ${now.structure}, ${now.errors} errors — ${verdict.note}`,
    )
    baseline[name] = now
  }
  console.log(`      all: ${share(total)}`)

  if (update) {
    writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`)
    console.log(`Wrote ${baselinePath}`)
    return 0
  }
  return worse ? 1 : 0
}

if (isMain(import.meta.url)) {
  process.exitCode = await runPublicSystems(process.argv.slice(2), {
    systems: readJson(here("systems.json")),
    baselinePath: here("baseline.json"),
    // Inside this repo, never the machine's shared temp folder: the engine
    // loads `typescript` from any `node_modules` above the files it reads. Not
    // under one either, where TypeScript reads a type by other rules.
    cacheDir: here("../../tmp-public-systems"),
  })
}
