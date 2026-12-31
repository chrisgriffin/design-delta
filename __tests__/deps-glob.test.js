/**
 * deps-glob.test.js (issue #338) — glob reaches this package only through
 * jest, and `package.json`'s `overrides` decides its version. While that pin
 * held glob on 14, Dependabot's security update could not lift it past
 * GHSA-w4g8-mp59-hhc3 (fixed in 15.0.14) and its run on `develop` failed.
 * Every glob the lockfile resolves must be at least that version.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"

const ROOT = join(import.meta.dirname, "..")
const FLOOR = [15, 0, 14]

const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"))

const globs = Object.entries(lock.packages)
  .filter(([path]) => /(^|\/)node_modules\/glob$/.test(path))
  .map(([path, { version }]) => ({ path, version }))

const atLeast = (version, floor) => {
  const parts = version.split(/[.-]/).slice(0, 3).map(Number)
  for (let i = 0; i < 3; i++) {
    if (parts[i] !== floor[i]) return parts[i] > floor[i]
  }
  return true
}

describe("glob in the lockfile (#338)", () => {
  it("resolves at least one glob, so the check below is not vacuous", () => {
    expect(globs.length).toBeGreaterThan(0)
  })

  it.each(globs)("$path is $version, at or past 15.0.14", ({ version }) => {
    expect(atLeast(version, FLOOR)).toBe(true)
  })
})
