/**
 * codeowners.test.js (issue #114) — `.github/CODEOWNERS` is the one list of
 * what waits for the owner: the operator's merge lane reads it to decide which
 * pull requests merge once review and checks pass, and which wait for him.
 *
 * So the file names only the paths where a change is his call. A `*` rule
 * would put every path back behind him, a rule without `@chrisgriffin` hands a
 * path to someone else, and a path that does not exist guards nothing while
 * reading as if it did. The file must list itself, or a change that widens or
 * empties it would merge without him.
 *
 * Literal paths only, so a plain existence check is enough: a glob here would
 * be read as a missing path and fail, which is the point.
 */
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

const ROOT = join(import.meta.dirname, "..")
const FILE = ".github/CODEOWNERS"
const OWNER = "@chrisgriffin"

/** Every rule in a CODEOWNERS text, as `{ pattern, owners }`, comments and blanks dropped. */
function rules(text) {
  return text
    .split("\n")
    .map(line => line.replace(/#.*$/, "").trim())
    .filter(Boolean)
    .map(line => {
      const [pattern, ...owners] = line.split(/\s+/)
      return { pattern, owners }
    })
}

/** What is wrong with a CODEOWNERS text, one line per problem; empty when nothing is. */
function problems(text, exists) {
  const found = []
  const all = rules(text)
  for (const { pattern, owners } of all) {
    if (pattern === "*")
      found.push(`a \`*\` rule puts every path behind the owner`)
    if (!owners.includes(OWNER)) found.push(`${pattern} has no ${OWNER}`)
    if (pattern !== "*" && !exists(pattern.replace(/^\//, ""))) {
      found.push(`${pattern} names no path in the repo`)
    }
  }
  if (!all.some(({ pattern }) => pattern === `/${FILE}`)) {
    found.push(`${FILE} does not list itself`)
  }
  return found
}

const existsInRepo = path => existsSync(join(ROOT, path))

const GOOD = `/${FILE} ${OWNER}\n/.github/workflows/evaluator-gate.yml ${OWNER}\n`

describe("#114 .github/CODEOWNERS names only the paths that wait for the owner", () => {
  test("the committed file has no problems", () => {
    expect(
      problems(readFileSync(join(ROOT, FILE), "utf8"), existsInRepo),
    ).toEqual([])
  })

  test("it gives the owner exactly this file and the review-gate workflow", () => {
    const patterns = rules(readFileSync(join(ROOT, FILE), "utf8")).map(
      ({ pattern }) => pattern,
    )
    expect(patterns.sort()).toEqual(
      [`/${FILE}`, "/.github/workflows/evaluator-gate.yml"].sort(),
    )
  })

  test("a well-formed file passes the check", () => {
    expect(problems(GOOD, existsInRepo)).toEqual([])
  })

  test("a `*` rule fails", () => {
    expect(problems(`${GOOD}* ${OWNER}\n`, existsInRepo)).toEqual([
      "a `*` rule puts every path behind the owner",
    ])
  })

  test("a rule without the owner fails", () => {
    expect(problems(`${GOOD}/README.md @someone-else\n`, existsInRepo)).toEqual(
      [`/README.md has no ${OWNER}`],
    )
  })

  test("a path that does not exist fails", () => {
    expect(
      problems(`${GOOD}/no/such/file.md ${OWNER}\n`, existsInRepo),
    ).toEqual(["/no/such/file.md names no path in the repo"])
  })

  test("a file that stops listing itself fails", () => {
    expect(
      problems(
        `/.github/workflows/evaluator-gate.yml ${OWNER}\n`,
        existsInRepo,
      ),
    ).toEqual([`${FILE} does not list itself`])
  })
})
