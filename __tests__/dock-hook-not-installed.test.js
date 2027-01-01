/**
 * dock-hook-not-installed.test.js — the hook `design-delta dock` writes never
 * downloads an engine the project did not install (#317).
 *
 * `npx` is a stub on `PATH` that records each start, with the
 * `npm_config_yes` it was given, and answers a clean report, so a test sees
 * whether the hook would have reached the registry.
 */

import { spawnSync } from "node:child_process"
import { chmodSync, existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { renderHookTemplate } from "../src/cli/commands/dock.mjs"
import { installEngine } from "./helpers/installed-engine.mjs"
import { useTempRoot, writeUnder } from "./helpers/temp-dir.mjs"

const temp = useTempRoot("dd-317-")
const bin = () => join(temp.root, ".bin")
const started = () => join(temp.root, "npx-started")

beforeEach(() => {
  writeUnder(
    temp.root,
    ".bin/npx",
    `#!/bin/sh\necho "$npm_config_yes" >> "${started()}"\necho '{"ok": true, "findings": {"gating": []}}'\n`,
  )
  chmodSync(join(bin(), "npx"), 0o755)
})

/** A project at `dir` under the temporary folder, with the hook written. */
function project(dir) {
  for (const file of ["package.json", "design-delta.json"]) {
    writeUnder(temp.root, join(dir, file), "{}\n")
  }
  writeUnder(
    temp.root,
    join(dir, ".claude/hooks/design-delta-verify.mjs"),
    renderHookTemplate(),
  )
  return join(temp.root, dir)
}

const hook = (root, args = []) =>
  spawnSync(
    process.execPath,
    [join(root, ".claude/hooks/design-delta-verify.mjs"), ...args],
    {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, PATH: bin(), CLAUDE_PROJECT_DIR: root },
    },
  )

describe("the dock hook with no design-delta installed (#317)", () => {
  it("starts no npx before an edit, and never blocks it", () => {
    const result = hook(project("app"), ["--before-edit"])
    expect(result.status).toBe(0)
    expect(existsSync(started())).toBe(false)
  })

  it("starts no npx after an edit and blocks it, saying how to install", () => {
    const result = hook(project("app"))
    expect(existsSync(started())).toBe(false)
    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/not checked/)
    expect(result.stderr).toMatch(/design-delta is not installed/)
    expect(result.stderr).toContain("npm install --save-dev design-delta")
    expect(result.stderr).not.toMatch(/npx|npm exec/)
  })
})

describe("the dock hook with design-delta installed (#317)", () => {
  it("runs the project's own, telling npx never to install one", () => {
    const root = project("app")
    installEngine(root)
    expect(hook(root).status).toBe(0)
    expect(readFileSync(started(), "utf8")).toBe("false\n")
  })

  it("runs one installed in a folder above, as in an npm workspace", () => {
    installEngine(temp.root)
    const root = project("packages/app")
    expect(hook(root).status).toBe(0)
    expect(existsSync(started())).toBe(true)
  })
})

describe("the dock hook once design-delta is installed after an unchecked edit (#317)", () => {
  it("reports the drift of edits it could not check, never baselining it", () => {
    const root = project("app")
    expect(hook(root).status).toBe(2)

    installEngine(root)
    writeUnder(
      temp.root,
      ".bin/npx",
      `#!/bin/sh\necho '{"ok": false, "findings": {"gating": [{"ruleId": "r", "entity": "badge", "message": "added unchecked"}]}}'\n`,
    )
    expect(hook(root, ["--before-edit"]).status).toBe(0)
    const after = hook(root)
    expect(after.status).toBe(2)
    expect(after.stderr).toContain("added unchecked")
    expect(hook(root).status).toBe(0)
  })
})
