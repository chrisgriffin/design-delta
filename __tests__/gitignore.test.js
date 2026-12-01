/**
 * gitignore.test.js (issue #58) — Spec Kit's bug flow writes its reports to
 * `.specify/bugs/<slug>/`, and the committed `.gitignore` must keep them out
 * of a commit in a fresh clone.
 *
 * A checkout can carry other ignore rules this repo does not commit (a
 * `.gitignore` laid inside `.specify/`, `.git/info/exclude`, a global excludes
 * file), any of which would make a check in place pass before the rule exists.
 * So the check runs in a scratch repo holding only the committed `.gitignore`,
 * and git there sees none of the caller's `GIT_*` environment, global or
 * system config, or init template: each can point the scratch repo at another
 * repo's excludes (`GIT_DIR`) or seed its `info/exclude` (a template).
 */
import { execFileSync } from "node:child_process"
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const ROOT = join(import.meta.dirname, "..")
const BUG_REPORT = ".specify/bugs/x/assessment.md"

const scratchDirs = []

afterAll(() => {
  for (const dir of scratchDirs) rmSync(dir, { recursive: true, force: true })
})

function scratchDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  scratchDirs.push(dir)
  return dir
}

/** `env` with every `GIT_*` key dropped and global and system config off. */
function isolatedEnv(env) {
  const clean = Object.fromEntries(
    Object.entries(env).filter(([key]) => !key.startsWith("GIT_")),
  )
  return { ...clean, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" }
}

/**
 * A checker for whether `gitignore` alone ignores a path: a scratch repo,
 * initialised from an empty template, holding only that file. `env` is the
 * environment the caller would leak in; it is stripped before git sees it.
 */
function ignoreChecker(gitignore, env = process.env) {
  const gitEnv = isolatedEnv(env)
  const scratch = scratchDir("gitignore-")
  const template = scratchDir("gitignore-template-")
  execFileSync("git", ["init", "-q", `--template=${template}`, scratch], {
    env: gitEnv,
  })
  copyFileSync(gitignore, join(scratch, ".gitignore"))
  return path => {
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
        { cwd: scratch, env: gitEnv },
      )
      return true
    } catch (error) {
      if (error.status === 1) return false
      throw error
    }
  }
}

const isIgnored = ignoreChecker(join(ROOT, ".gitignore"))

test("#58 the committed .gitignore ignores Spec Kit bug reports", () => {
  expect(isIgnored(BUG_REPORT)).toBe(true)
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

/**
 * Each leak the check must not see: the caller's environment carries an
 * ignore rule for the bug report, from somewhere other than the `.gitignore`
 * under test, which lacks one. Isolated, the check must still say "not
 * ignored".
 */
describe("#58 the check sees no ignore rule from the caller's git setup", () => {
  let base
  let noRule
  let excludes
  let template

  beforeAll(() => {
    base = scratchDir("gitignore-leak-")
    noRule = join(base, "no-rule.gitignore")
    writeFileSync(noRule, ".specify/feature.json\n")
    excludes = join(base, "excludes")
    writeFileSync(excludes, ".specify/bugs/\n")
    template = join(base, "template")
    mkdirSync(join(template, "info"), { recursive: true })
    writeFileSync(join(template, "info", "exclude"), ".specify/bugs/\n")
  })

  /** A real repo whose `info/exclude` ignores the bug report. */
  function decoyRepo() {
    const decoy = scratchDir("gitignore-decoy-")
    execFileSync("git", ["init", "-q", `--template=${template}`, decoy], {
      env: isolatedEnv(process.env),
    })
    return decoy
  }

  /** A global config file that sets `key` to `value`. */
  function globalConfig(key, value) {
    const file = join(scratchDir("gitignore-config-"), "gitconfig")
    execFileSync("git", ["config", "--file", file, key, value])
    return file
  }

  const leaks = {
    "GIT_DIR names another repo": () => {
      const decoy = decoyRepo()
      return { GIT_DIR: join(decoy, ".git"), GIT_WORK_TREE: decoy }
    },
    "GIT_TEMPLATE_DIR seeds info/exclude": () => ({
      GIT_TEMPLATE_DIR: template,
    }),
    "a global init.templateDir seeds info/exclude": () => ({
      GIT_CONFIG_GLOBAL: globalConfig("init.templateDir", template),
    }),
    "a global core.excludesFile": () => ({
      GIT_CONFIG_GLOBAL: globalConfig("core.excludesFile", excludes),
    }),
    "GIT_CONFIG_COUNT injects init.templateDir": () => ({
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "init.templateDir",
      GIT_CONFIG_VALUE_0: template,
    }),
    "GIT_CONFIG_PARAMETERS injects init.templateDir": () => ({
      GIT_CONFIG_PARAMETERS: `'init.templateDir'='${template}'`,
    }),
  }

  test.each(Object.keys(leaks))("%s", name => {
    const env = { ...process.env, ...leaks[name]() }
    expect(ignoreChecker(noRule, env)(BUG_REPORT)).toBe(false)
  })

  test("the same check without isolation would see the rule", () => {
    // Proves the leaks are real: git given the decoy's GIT_DIR, as the
    // un-isolated check was, reports the bug report ignored.
    const decoy = decoyRepo()
    const env = {
      ...isolatedEnv(process.env),
      GIT_DIR: join(decoy, ".git"),
      GIT_WORK_TREE: decoy,
    }
    const scratch = scratchDir("gitignore-bare-")
    copyFileSync(noRule, join(scratch, ".gitignore"))
    expect(() =>
      execFileSync(
        "git",
        [
          "-c",
          "core.excludesFile=/dev/null",
          "check-ignore",
          "-q",
          "--no-index",
          BUG_REPORT,
        ],
        { cwd: scratch, env },
      ),
    ).not.toThrow()
  })
})
