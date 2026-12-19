/**
 * codeowners.test.js (issue #114).
 *
 * Holds `.github/CODEOWNERS` to its shape (#114): the owner owns every path
 * through a first `*` rule, the unowned lines after it are exactly what the
 * merge lane may merge without him, and every other rule is his, comes after
 * those (the last matching pattern wins on GitHub), names a path that exists
 * and is exactly the hand-back list, so dropping `/skills/` fails. An
 * unanchored `CLAUDE.md` rule gives the owner every agent instructions file
 * at any depth (#116); before the exceptions, `*.md` would free it.
 */
import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const OWNER = "@chrisgriffin"

const rules = readFileSync(join(ROOT, ".github/CODEOWNERS"), "utf8")
  .split("\n")
  .map(line => line.replace(/#.*/, "").trim())
  .filter(Boolean)
  .map(line => line.split(/\s+/))
const unowned = rules.filter(([, ...owners]) => !owners.length)
const lastUnowned = rules.map(rule => rule.length).lastIndexOf(1)
const handedBack = rules.slice(1).filter(([, ...owners]) => owners.length)

test(`the first CODEOWNERS rule gives ${OWNER} every path`, () => {
  expect(rules[0]).toEqual(["*", OWNER])
})

test("the unowned CODEOWNERS rules are exactly the merge lane's exceptions", () => {
  expect(unowned.map(([pattern]) => pattern)).toEqual([
    "*.md",
    "/docs/",
    "/specs/",
    "package.json",
    "package-lock.json",
  ])
})

test(`the rules handed back to ${OWNER} are exactly the shipped skills and every CLAUDE.md`, () => {
  expect(handedBack).toEqual([
    ["/skills/", OWNER],
    ["CLAUDE.md", OWNER],
  ])
})

test(`#116 an unanchored CLAUDE.md rule gives ${OWNER} every CLAUDE.md, after the exceptions`, () => {
  const index = rules.findIndex(
    ([pattern, ...owners]) =>
      pattern === "CLAUDE.md" && owners.join(" ") === OWNER,
  )
  expect(index).toBeGreaterThan(lastUnowned)
})

test(`every other CODEOWNERS rule is ${OWNER}'s and comes after the exceptions`, () => {
  for (const rule of handedBack) {
    expect(rule.slice(1)).toEqual([OWNER])
    expect(rules.indexOf(rule)).toBeGreaterThan(lastUnowned)
  }
})

test("every path CODEOWNERS hands back exists", () => {
  for (const [pattern] of handedBack)
    expect(existsSync(join(ROOT, pattern))).toBe(true)
})
