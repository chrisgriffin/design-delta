/**
 * jest-config.test.js (issue #179) — coverage is a property of the whole suite.
 * A run of one test file never loads the modules the rest of the suite reaches,
 * so with the 100% threshold (#167) it exited 1 after every test in it passed.
 * `jest.config.mjs` now collects and checks coverage only on the full run; these
 * cases pin which CLI arguments read as a partial run, parsed by Jest's own
 * `buildArgv` so a flag's value is never mistaken for a test path pattern.
 */
import { describe, expect, test } from "@jest/globals"
import { buildArgv } from "jest"
import { configFor, configForArgs, isPartialRun } from "../jest.config.mjs"

const partial = async args => isPartialRun(await buildArgv(args))

describe("jest.config.mjs checks coverage only on the full run (#179)", () => {
  test("no arguments, or flags that select nothing, are the full run", async () => {
    expect(await partial([])).toBe(false)
    expect(await partial(["--ci"])).toBe(false)
    expect(await partial(["--maxWorkers", "2"])).toBe(false)
    expect(await partial(["--maxWorkers=2", "--silent"])).toBe(false)
  })

  test("a test path pattern is a partial run", async () => {
    expect(await partial(["__tests__/sarif-locations.test.js"])).toBe(true)
    expect(await partial(["--ci", "sarif"])).toBe(true)
  })

  test("each filtering flag is a partial run", async () => {
    for (const args of [
      ["-t", "exits"],
      ["--testNamePattern=exits"],
      ["--testPathPatterns", "sarif"],
      ["--onlyChanged"],
      ["--onlyFailures"],
      ["--lastCommit"],
      ["--changedSince", "develop"],
      ["--shard", "1/2"],
      ["--findRelatedTests", "src/cli/main.mjs"],
    ]) {
      expect(await partial(args)).toBe(true)
    }
  })

  test("a partial run collects no coverage, so its exit code is its tests'", async () => {
    const argv = await buildArgv(["__tests__/sarif-locations.test.js"])
    expect(configFor(argv).collectCoverage).toBe(false)
  })

  test("another tool's flags load the full-run config instead of throwing", async () => {
    // Knip's jest plugin loads this config inside `knip --fix`; Jest's parser
    // rejects that flag, and the config must still load, coverage on.
    for (const args of [
      ["--fix"],
      ["--reporter", "compact"],
      ["--production"],
    ]) {
      const config = await configForArgs(args)
      expect(config.collectCoverage).toBe(true)
      expect(config.coverageThreshold.global.lines).toBe(100)
    }
    expect((await configForArgs(["sarif"])).collectCoverage).toBe(false)
  })
})
