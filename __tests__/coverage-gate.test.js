// The 100% coverage bar (#167) lives in jest.config.mjs. These cases fail if
// the bar is lowered, if the full `npm test` stops collecting coverage, if a module
// could escape the count by never being imported, or if an ignore comment
// hides code from it.
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { buildArgv } from "jest"
import { configFor } from "../jest.config.mjs"

// The full run: `npm test` with no path pattern or filter (#179).
const config = configFor(await buildArgv([]))

const ROOT = join(import.meta.dirname, "..")

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

describe("coverage gate (#167)", () => {
  test("the full npm test run collects coverage", () => {
    expect(config.collectCoverage).toBe(true)
  })

  test("the global threshold is 100% on all four metrics", () => {
    expect(config.coverageThreshold.global).toEqual({
      statements: 100,
      branches: 100,
      functions: 100,
      lines: 100,
    })
  })

  test("coverage counts every source and script module, imported or not", () => {
    expect(config.collectCoverageFrom).toEqual([
      "src/**/*.mjs",
      "scripts/**/*.mjs",
    ])
  })

  test("no source, script or test hides code with an ignore comment", () => {
    const offenders = ["src", "scripts", "__tests__"]
      .flatMap(dir => walk(join(ROOT, dir)))
      .filter(file => /\.(m?js)$/.test(file))
      .filter(file => /(istanbul|c8)\s+ignore/.test(readFileSync(file, "utf8")))
    expect(offenders).toEqual([])
  })
})
