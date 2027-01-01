/**
 * dock-hook-reworded-advice.test.js — the hook `design-delta dock` writes
 * keeps a known finding known when only its advice is reworded (#283).
 *
 * The hook reads each gating finding's advice from `verify --json`, so this
 * runs the generated hook against the real `verify`: an `npx` stub on `PATH`
 * runs this checkout's CLI, and the finding is a reference to a token that a
 * rename took away, whose advice names the token it became.
 */

import { spawnSync } from "node:child_process"
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { runVerify } from "../src/cli/commands/verify.mjs"
import { captureIo } from "./helpers/cli-capture.mjs"
import { installEngine } from "./helpers/installed-engine.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  writeJsonUnder,
} from "./helpers/temp-dir.mjs"

const HERE = dirname(fileURLToPath(import.meta.url))
const CLI = join(HERE, "../src/cli/main.mjs")

let root
let bin

const token = (...names) => ({
  color: Object.fromEntries(
    names.map(name => [
      name,
      {
        $type: "color",
        $value: { colorSpace: "srgb", components: [1, 0, 0], alpha: 1 },
      },
    ]),
  ),
})

const run = (file, args) =>
  spawnSync(file, args, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, PATH: bin, CLAUDE_PROJECT_DIR: root },
  })

const cli = (...args) => run(process.execPath, [CLI, ...args])
const hook = () =>
  run(process.execPath, [join(root, ".claude/hooks/design-delta-verify.mjs")])

beforeEach(() => {
  root = makeTempRoot("dd-283-", {
    "package.json": { type: "module" },
    "design-delta.json": {
      paths: {
        componentsDir: "components",
        contractsDir: "components",
        tokensFile: "tokens/tokens.json",
      },
      conventions: { cssVarPrefix: "--ds-", stylesSuffix: ".module.css" },
    },
    "components/badge/badge.tsx":
      'import s from "./badge.module.css"\nexport const Badge = () => <p className={s.badge}>x</p>\n',
    "components/badge/badge.module.css":
      ".badge { color: var(--ds-color-brand); }\n",
    "components/badge/badge.contract.json": {
      id: "badge",
      title: "Badge",
      sources: {
        code: {
          path: "components/badge/badge.tsx",
          styles: "components/badge/badge.module.css",
        },
      },
      anatomy: { root: { type: "text", element: "p", codeClass: "badge" } },
    },
    "tokens/tokens.json": token("brand", "mark"),
  })
  // The project's own TypeScript, which the code source loads.
  mkdirSync(join(root, "node_modules"))
  symlinkSync(
    join(HERE, "../node_modules/typescript"),
    join(root, "node_modules/typescript"),
  )
  installEngine(root)
  bin = join(root, ".bin")
  mkdirSync(bin)
  writeFileSync(
    join(bin, "npx"),
    `#!/bin/sh\nshift\nexec "${process.execPath}" "${CLI}" "$@"\n`,
  )
  chmodSync(join(bin, "npx"), 0o755)
  expect(cli("snapshot", "--quiet").status).toBe(0)
  expect(cli("dock").status).toBe(0)
})

afterEach(() => removeTempRoot(root))

describe("the dock hook against the real verify --json (#283)", () => {
  it("does not block a baselined finding whose advice alone was reworded", () => {
    writeJsonUnder(root, "tokens/tokens.json", token("accent"))
    const first = hook()
    expect(first.status).toBe(2)
    expect(first.stderr).toContain('"--ds-color-accent"')
    expect(hook().status).toBe(0)

    writeJsonUnder(root, "tokens/tokens.json", token("primary"))
    const reworded = hook()
    expect(reworded.stderr).toBe("")
    expect(reworded.status).toBe(0)
  })

  it("still blocks a finding not in the baseline, showing its advice", () => {
    writeJsonUnder(root, "tokens/tokens.json", token("accent", "mark"))
    expect(hook().status).toBe(2)
    expect(hook().status).toBe(0)

    writeJsonUnder(
      root,
      "components/badge/badge.module.css",
      ".badge { color: var(--ds-color-brand); background: var(--ds-color-mark); }\n",
    )
    writeJsonUnder(root, "tokens/tokens.json", token("primary", "highlight"))
    const result = hook()
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('use "--ds-color-highlight"')
    expect(result.stderr).not.toContain("  --ds-color-brand  ")
  })

  it("lists the advice of a gating finding that has one, and none otherwise", async () => {
    writeJsonUnder(root, "tokens/tokens.json", token("accent", "mark"))
    writeJsonUnder(
      root,
      "components/badge/badge.module.css",
      ".badge { color: var(--ds-color-brand); background: var(--ds-color-none); }\n",
    )
    const cap = captureIo()
    const cwd = process.cwd()
    process.chdir(root)
    try {
      await runVerify(["--json"], { io: cap.io, globalOpts: {}, bus: null })
    } finally {
      process.chdir(cwd)
    }
    const gating = JSON.parse(cap.stdout()).findings.gating
    const byEntity = Object.fromEntries(gating.map(f => [f.entity, f]))
    const { message, data } = byEntity["--ds-color-brand"]
    expect(data.advice).toContain('use "--ds-color-accent"')
    expect(message.endsWith(data.advice)).toBe(true)
    expect(byEntity["--ds-color-none"]).not.toHaveProperty("data")
  })
})
