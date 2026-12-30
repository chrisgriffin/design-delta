/**
 * dock-hook-not-installed.test.js — the hook `design-delta dock` writes never
 * downloads an engine the project did not install (#317).
 *
 * `npx` is a stub on `PATH` that records each start and answers a clean
 * report, so a test sees whether the hook would have reached the registry.
 */

import { spawnSync } from "node:child_process"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { renderHookTemplate } from "../src/cli/commands/dock.mjs"
import { installEngine as install } from "./helpers/installed-engine.mjs"

const CLEAN = `'{"ok": true, "findings": {"gating": []}}'`

let top
let bin
let started

beforeEach(() => {
  top = mkdtempSync(join(tmpdir(), "dd-317-"))
  bin = join(top, ".bin")
  started = join(top, "npx-started")
  mkdirSync(bin)
  writeFileSync(
    join(bin, "npx"),
    `#!/bin/sh\necho started >> "${started}"\necho ${CLEAN}\n`,
  )
  chmodSync(join(bin, "npx"), 0o755)
})

afterEach(() => rmSync(top, { recursive: true, force: true }))

/** A project at `dir` under the temporary folder, with the hook written. */
function project(dir) {
  const root = join(top, dir)
  mkdirSync(join(root, ".claude/hooks"), { recursive: true })
  writeFileSync(join(root, "package.json"), "{}\n")
  writeFileSync(join(root, "design-delta.json"), "{}\n")
  writeFileSync(
    join(root, ".claude/hooks/design-delta-verify.mjs"),
    renderHookTemplate(),
  )
  return root
}

const hook = (root, args = []) =>
  spawnSync(
    process.execPath,
    [join(root, ".claude/hooks/design-delta-verify.mjs"), ...args],
    {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, PATH: bin, CLAUDE_PROJECT_DIR: root },
    },
  )

describe("the dock hook with no design-delta installed (#317)", () => {
  it("starts no npx before an edit, and never blocks it", () => {
    const result = hook(project("app"), ["--before-edit"])
    expect(result.status).toBe(0)
    expect(existsSync(started)).toBe(false)
  })

  it("starts no npx after an edit and blocks it, saying how to install", () => {
    const result = hook(project("app"))
    expect(existsSync(started)).toBe(false)
    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/not checked/)
    expect(result.stderr).toMatch(/design-delta is not installed/)
    expect(result.stderr).toContain("npm install --save-dev design-delta")
    expect(result.stderr).not.toMatch(/npx|npm exec/)
  })

  it("asks npx never to install one itself", () => {
    const root = project("app")
    install(root)
    writeFileSync(
      join(bin, "npx"),
      `#!/bin/sh\necho "$npm_config_yes" > "${started}"\necho ${CLEAN}\n`,
    )
    expect(hook(root).status).toBe(0)
    expect(spawnSync("cat", [started], { encoding: "utf8" }).stdout).toBe(
      "false\n",
    )
  })
})

describe("the dock hook with design-delta installed (#317)", () => {
  it("runs the project's own", () => {
    const root = project("app")
    install(root)
    expect(hook(root).status).toBe(0)
    expect(existsSync(started)).toBe(true)
  })

  it("runs one installed in a folder above, as in an npm workspace", () => {
    install(top)
    const root = project("packages/app")
    expect(hook(root).status).toBe(0)
    expect(existsSync(started)).toBe(true)
  })
})
