/**
 * cov-cli-decide-races.test.js — `decide`'s pruning of done entries when the
 * decisions file moves under it: edited by someone else between the run's
 * read and its write, or not writable at all.
 *
 * Both are races or environment failures no project input can stage from a
 * single process: the read and the prune run back to back with no await
 * between them. `node:fs` is mocked to delegate everything to the real
 * module except the reads or writes of the one decisions file a case names.
 */

import { jest } from "@jest/globals"
import * as realFs from "node:fs"
import { join } from "node:path"

const hooks = { read: null, write: null }

jest.unstable_mockModule("node:fs", () => {
  const wrapped = {
    ...realFs,
    readFileSync: (path, ...rest) => {
      const text = realFs.readFileSync(path, ...rest)
      return hooks.read ? hooks.read(String(path), text) : text
    },
    writeFileSync: (path, ...rest) => {
      hooks.write?.(String(path))
      return realFs.writeFileSync(path, ...rest)
    },
  }
  return { ...wrapped, default: wrapped }
})

const { runDecide } = await import("../src/cli/commands/decide.mjs")
const { createSyntheticProject } =
  await import("./helpers/synthetic-project.mjs")

const DONE = {
  id: "000000000000",
  ruleId: "tokens/token-unreferenced",
  pile: "tokens-config",
  entities: ["long.gone"],
  answer: "fix-code",
}

let project
let file
let original
beforeEach(() => {
  project = createSyntheticProject()
  file = join(project.root, project.config.paths.decisionsFile)
  original = `${JSON.stringify({ version: 1, entries: [DONE] })}\n`
  realFs.writeFileSync(file, original)
})
afterEach(() => {
  hooks.read = null
  hooks.write = null
  project.cleanup()
})

async function decide(argv) {
  const out = []
  const err = []
  const cwd = process.cwd()
  process.chdir(project.root)
  try {
    const code = await runDecide(argv, {
      io: {
        stdout: { write: c => out.push(c) },
        stderr: { write: c => err.push(c) },
      },
      globalOpts: { config: project.configPath },
    })
    return { code, stdout: out.join(""), stderr: err.join("") }
  } finally {
    process.chdir(cwd)
  }
}

describe("decide pruning done entries", () => {
  it("refuses when the decisions file changed after it was read", async () => {
    let reads = 0
    hooks.read = (path, text) =>
      path === file && ++reads > 1 ? `${text} ` : text

    const { code, stderr } = await decide(["--no-serve", "--no-timestamp"])
    expect(code).toBe(1)
    expect(stderr).toBe(
      "design-delta decide: snap/owner-decisions.json changed on disk since decide started; run decide again\n",
    )
    expect(realFs.readFileSync(file, "utf8")).toBe(original)
  })

  it("refuses when the decisions file cannot be written", async () => {
    hooks.write = path => {
      if (path === file) throw new Error("EROFS: read-only file system")
    }

    const { code, stderr } = await decide(["--no-serve", "--no-timestamp"])
    expect(code).toBe(1)
    expect(stderr).toBe(
      "design-delta decide: could not write snap/owner-decisions.json: EROFS: read-only file system\n",
    )
    expect(realFs.readFileSync(file, "utf8")).toBe(original)
  })
})
