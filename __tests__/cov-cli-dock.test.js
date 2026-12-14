/**
 * cov-cli-dock.test.js — `dock` paths `cli-dock.test.js` leaves open: a
 * packaged skill whose frontmatter is missing or holds an empty or
 * comment-only description, a plain description cut at a comment line, an
 * absolute `--dir` on both the write and `--check` paths, and a run with no
 * injected root, which writes under the working directory.
 */

import yaml from "js-yaml"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { LINKED_SKILLS, runDock } from "../src/cli/commands/dock.mjs"

const ONE_LINE = "---\nname: x\ndescription: One line.\n---\n\n# x\n"

let root
let pkg
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "design-delta-cov-dock-"))
  pkg = null
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
  if (pkg) rmSync(pkg, { recursive: true, force: true })
})

function run(argv, extra = {}) {
  const out = []
  const err = []
  const code = runDock(argv, {
    globalOpts: {},
    io: {
      stdout: { write: c => out.push(c) },
      stderr: { write: c => err.push(c) },
    },
    root,
    ...extra,
  })
  return { code, out: out.join(""), err: err.join("") }
}

/** A fixture package: every stub's skill one-line, `overrides` aside. */
function writePackage(overrides = {}) {
  pkg = mkdtempSync(join(tmpdir(), "design-delta-cov-dock-pkg-"))
  for (const name of ["design-delta", ...LINKED_SKILLS]) {
    const file = join(pkg, "skills", name, "SKILL.md")
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, overrides[name] ?? ONE_LINE)
  }
}

function stubDescription(name) {
  const text = readFileSync(
    join(root, ".claude", "skills", name, "SKILL.md"),
    "utf8",
  )
  return yaml.load(text.match(/^---\n([\s\S]*?)\n---\n/)[1]).description
}

describe("a packaged skill dock cannot read a description from", () => {
  it.each([
    ["has no frontmatter at all", "# docs\n\ndescription: not here\n"],
    [
      "has an empty description",
      "---\nname: x\ndescription:\nmetadata: y\n---\n",
    ],
    [
      "has a description that is only a comment",
      "---\nname: x\ndescription:\n  # nothing but a comment\n---\n",
    ],
  ])("fails naming the skill when it %s, and writes nothing", (_, text) => {
    writePackage({ "design-delta-docs": text })
    const { code, err } = run([], { packageRoot: pkg })
    expect(code).toBe(1)
    expect(err).toBe(
      "design-delta dock: the packaged skill skills/design-delta-docs/SKILL.md has no description: in its frontmatter\n",
    )
    expect(existsSync(join(root, ".claude"))).toBe(false)
  })
})

describe("a plain description spanning lines", () => {
  it("stops at a continuation line that is a comment", () => {
    writePackage({
      "design-delta-build":
        "---\nname: design-delta-build\ndescription: Build a component\n  from its contract.\n  # maintainer note\n  not part of it\n---\n",
    })
    expect(run([], { packageRoot: pkg }).code).toBe(0)
    expect(stubDescription("design-delta-build")).toBe(
      "Build a component from its contract.",
    )
  })
})

describe("an absolute --dir", () => {
  let target
  beforeEach(() => {
    target = mkdtempSync(join(tmpdir(), "design-delta-cov-dock-abs-"))
  })
  afterEach(() => rmSync(target, { recursive: true, force: true }))

  it("writes under the directory as given, not under the root", () => {
    const { code, out } = run(["--dir", target, "--json"])
    expect(code).toBe(0)
    const { files } = JSON.parse(out)
    expect(files.length).toBeGreaterThan(2)
    for (const file of files) {
      expect(file.action).toBe("wrote")
      expect(file.path.startsWith(`${target}/`)).toBe(true)
      expect(existsSync(file.path)).toBe(true)
    }
    expect(existsSync(join(root, target))).toBe(false)
  })

  it("--check reads the same directory: missing before a write, up to date after", () => {
    const before = run(["--dir", target, "--check", "--json"])
    expect(before.code).toBe(1)
    const missing = JSON.parse(before.out).files.filter(
      f => f.action === "missing",
    )
    expect(missing.length).toBe(LINKED_SKILLS.length + 1)
    for (const file of missing)
      expect(file.path.startsWith(`${target}/`)).toBe(true)

    run(["--dir", target])
    const after = run(["--dir", target, "--check", "--json"])
    expect(after.code).toBe(0)
    expect(
      JSON.parse(after.out).files.every(f => f.action === "up-to-date"),
    ).toBe(true)
  })
})

describe("no injected root", () => {
  it("writes under the working directory", () => {
    const cwd = process.cwd()
    process.chdir(root)
    try {
      const { code } = run([], { root: undefined })
      expect(code).toBe(0)
    } finally {
      process.chdir(cwd)
    }
    expect(
      existsSync(join(root, ".claude/hooks/design-delta-verify.mjs")),
    ).toBe(true)
    expect(existsSync(join(root, ".claude/skills/design-delta/SKILL.md"))).toBe(
      true,
    )
  })
})
