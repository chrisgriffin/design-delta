/**
 * gitignore.test.js (issue #58) — Spec Kit's bug flow writes its reports to
 * `.specify/bugs/<slug>/`, and the committed `.gitignore` must keep them out
 * of a commit in a fresh clone.
 *
 * A checkout can carry other ignore rules this repo does not commit (a
 * `.gitignore` laid inside `.specify/`, `.git/info/exclude`, a global excludes
 * file), any of which would make a check in place pass before the rule exists.
 * So the check runs in a scratch repo holding only the committed `.gitignore`.
 */
import { execFileSync } from "node:child_process"
import { copyFileSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const ROOT = join(import.meta.dirname, "..")

let scratch

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), "gitignore-"))
  execFileSync("git", ["init", "-q", scratch])
  copyFileSync(join(ROOT, ".gitignore"), join(scratch, ".gitignore"))
})

afterAll(() => rmSync(scratch, { recursive: true, force: true }))

/** Whether the committed `.gitignore` alone ignores `path`. */
function isIgnored(path) {
  try {
    execFileSync(
      "git",
      [
        "-c",
        "core.excludesFile=/dev/null",
        "check-ignore",
        "-q",
        "--no-index",
        path,
      ],
      { cwd: scratch },
    )
    return true
  } catch (error) {
    if (error.status === 1) return false
    throw error
  }
}

test("#58 the committed .gitignore ignores Spec Kit bug reports", () => {
  expect(isIgnored(".specify/bugs/x/assessment.md")).toBe(true)
})

test("#58 nothing tracked under .specify/ is ignored", () => {
  const tracked = execFileSync("git", ["ls-files", ".specify"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean)
  expect(tracked.filter(isIgnored)).toEqual([])
})
