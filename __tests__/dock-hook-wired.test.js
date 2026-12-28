/**
 * dock-hook-wired.test.js — #309: `design-delta dock` says the hook is not
 * active only when the project's `.claude/settings.json` does not run it
 * after an edit. Real temp directories, as `cli-dock.test.js` uses.
 */

import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { runDock } from "../src/cli/commands/dock.mjs"

import { captureIo } from "./helpers/cli-capture.mjs"

const NOTICE = "not active until"

let root

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "design-delta-dock-wired-"))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function settings(content) {
  mkdirSync(join(root, ".claude"), { recursive: true })
  const text = typeof content === "string" ? content : JSON.stringify(content)
  writeFileSync(join(root, ".claude/settings.json"), text)
  return text
}

function entry(command) {
  return [{ matcher: "Edit|Write", hooks: [{ type: "command", command }] }]
}

function dock(args = []) {
  const { io, stdout } = captureIo()
  const code = runDock(args, { globalOpts: {}, io, root })
  return { code, out: stdout() }
}

const WIRED = 'node "$CLAUDE_PROJECT_DIR"/.claude/hooks/design-delta-verify.mjs'

describe("#309 dock's hook-wiring notice", () => {
  it("#309 is left out when settings run the hook after an edit", () => {
    settings({ hooks: { PostToolUse: entry(WIRED) } })
    const { code, out } = dock()
    expect(code).toBe(0)
    expect(out).not.toContain(NOTICE)
  })

  it("#309 is printed when there is no settings file", () => {
    const { code, out } = dock()
    expect(code).toBe(0)
    expect(out).toContain(NOTICE)
  })

  it("#309 is printed when settings run other hooks, or this one only before an edit", () => {
    settings({
      hooks: {
        PreToolUse: entry(`${WIRED} --before-edit`),
        PostToolUse: entry("node scripts/format.mjs"),
      },
    })
    expect(dock().out).toContain(NOTICE)
  })

  it("#309 is printed, and dock exits 0, when settings do not parse", () => {
    settings("{ not json")
    const { code, out } = dock()
    expect(code).toBe(0)
    expect(out).toContain(NOTICE)
  })

  it("#309 is printed when settings hold an unexpected shape", () => {
    settings({ hooks: { PostToolUse: { hooks: "x" } } })
    const { code, out } = dock()
    expect(code).toBe(0)
    expect(out).toContain(NOTICE)
  })

  it("#309 follows --dir: wired at that dir's hook path", () => {
    settings({
      hooks: {
        PostToolUse: entry(
          'node "$CLAUDE_PROJECT_DIR"/agent-config/hooks/design-delta-verify.mjs',
        ),
      },
    })
    expect(dock(["--dir", "agent-config"]).out).not.toContain(NOTICE)
    expect(dock().out).toContain(NOTICE)
  })

  it("#309 is printed when settings run a different hook whose path ends in this one's", () => {
    settings({ hooks: { PostToolUse: entry(WIRED) } })
    expect(dock(["--dir", "."]).out).toContain(NOTICE)
    expect(dock(["--dir", "claude"]).out).toContain(NOTICE)
    settings({ hooks: { PostToolUse: entry(`${WIRED}.bak`) } })
    expect(dock().out).toContain(NOTICE)
  })

  it.each([
    [".claude", "node .claude/hooks/design-delta-verify.mjs"],
    [".claude", "node ./.claude/hooks/design-delta-verify.mjs"],
    [
      ".claude",
      "node $CLAUDE_PROJECT_DIR/.claude/hooks/design-delta-verify.mjs",
    ],
    [
      ".claude",
      'node "${CLAUDE_PROJECT_DIR}/.claude/hooks/design-delta-verify.mjs"',
    ],
    [".", 'node "$CLAUDE_PROJECT_DIR"/hooks/design-delta-verify.mjs'],
    ["claude", "node claude/hooks/design-delta-verify.mjs --quiet"],
  ])("#309 is left out under --dir %s for %s", (dir, command) => {
    settings({ hooks: { PostToolUse: entry(command) } })
    expect(dock(["--dir", dir]).out).not.toContain(NOTICE)
  })

  it("#309 is left out for an absolute --dir wired as given", () => {
    const dir = join(root, "agent")
    settings({
      hooks: {
        PostToolUse: entry(`node ${dir}/hooks/design-delta-verify.mjs`),
      },
    })
    expect(dock(["--dir", dir]).out).not.toContain(NOTICE)
  })

  it("#309 never writes the settings file", () => {
    const text = settings({ hooks: { PostToolUse: entry(WIRED) } })
    dock()
    expect(readFileSync(join(root, ".claude/settings.json"), "utf8")).toBe(text)
  })
})
