// Native-ESM Jest for the standalone engine. The source is pure `.mjs`; there is
// no bundler/transform step. `NODE_OPTIONS=--experimental-vm-modules` (set by the
// `test` script) lets Jest's VM run real ES modules, so `transform: {}` disables
// every transformer — the files are loaded as-is.
import { buildArgv } from "jest"

// The CLI options that run only some of the suite. Each one, like a positional
// test path pattern, leaves modules unloaded that the full run reaches.
const FILTERS = [
  "testPathPatterns",
  "testNamePattern",
  "findRelatedTests",
  "onlyChanged",
  "onlyFailures",
  "lastCommit",
  "changedSince",
  "changedFilesWithAncestor",
  "selectProjects",
  "ignoreProjects",
  "shard",
  "watch",
]

// True when the parsed Jest argv selects only part of the suite (#179). Coverage
// is a property of the whole suite, so only the full run collects and checks it.
export function isPartialRun(argv) {
  return (
    argv._.length > 0 ||
    FILTERS.some(key => argv[key] !== undefined && argv[key] !== false)
  )
}

// The config for one parsed Jest argv; the default export resolves it for the
// arguments this run was started with.
export function configFor(argv) {
  return {
    testEnvironment: "node",
    transform: {},
    moduleFileExtensions: ["mjs", "js", "json"],
    testMatch: ["**/__tests__/**/*.test.js"],
    // Fixtures and helper modules under __tests__ are imported, not run as suites.
    // `/.claude/` keeps agent worktrees nested under `.claude/worktrees/` out of the
    // run: those are checkouts of this same repo, so jest would otherwise glob their
    // `__tests__/` and report stale copies as failures against current source. CI
    // never has them; only local sessions saw the phantom red. `tmp-*/` is scratch,
    // and holds other projects' code after `npm run public-systems`.
    testPathIgnorePatterns: [
      "/node_modules/",
      "/__tests__/fixtures/",
      "/\\.claude/",
      "/\\.operator/",
      "<rootDir>/tmp-",
    ],
    // Every module counts, imported by a test or not: a file no test loads reads
    // as 0%, not as absent. The full run fails below 100% on any metric (#167);
    // code no test can reach is deleted, never ignored with an istanbul/c8
    // comment. A partial run (one file, a name pattern) checks no coverage, since
    // it never loads the modules the rest of the suite reaches (#179); an explicit
    // `--coverage` still overrides this.
    collectCoverage: !isPartialRun(argv),
    // Heap builds up across the suites one worker loads under
    // --experimental-vm-modules until it hits V8's ~2 GB default (#323). Jest
    // restarts a worker over this limit between test files, and with a limit
    // set it never runs in band, so a 1-worker (2-CPU) run is covered too.
    workerIdleMemoryLimit: "1GB",
    coverageReporters: ["text-summary", "json-summary"],
    collectCoverageFrom: ["src/**/*.mjs", "scripts/**/*.mjs"],
    coverageThreshold: {
      global: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  }
}

// The config for a command line (`process.argv` when none is given). Jest has
// already validated its own arguments before it loads this file, so a parse that
// throws means another tool is loading the config with its own flags: Knip's jest
// plugin calls this default export under `knip --fix` or `--reporter compact`.
// That caller gets the full-run config, coverage on, so the fallback never turns
// the coverage gate off.
export async function configForArgs(args) {
  try {
    return configFor(await buildArgv(args))
  } catch {
    return configFor({ _: [] })
  }
}

export default () => configForArgs()
