/**
 * cov-cmd-init.test.js — the `design-delta init` paths `cli-init.test.js`
 * does not reach: style roots travelling into the written config, a select
 * prompt that answers nothing, cancellation at each text prompt, and an
 * absolute `--config`. Real temp directories for the fs side and a scripted
 * fake for `@clack/prompts`, the same seams `runInit` exposes for its own
 * suite.
 */

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { runInit } from "../src/cli/commands/init.mjs"
import { listProviders } from "../src/providers/index.mjs"

// The one provider the engine ships, by its own registry key — so no
// design tool is named here.
const PROVIDER = listProviders()[0]

let root

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "design-delta-cov-cmd-init-"))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function capture() {
  const out = []
  const err = []
  return {
    io: {
      stdout: { write: chunk => out.push(String(chunk)) },
      stderr: { write: chunk => err.push(String(chunk)) },
    },
    out: () => out.join(""),
    err: () => err.join(""),
  }
}

function writeConfig(config, relPath = "design-delta.json") {
  const abs = join(root, relPath)
  mkdirSync(join(abs, ".."), { recursive: true })
  writeFileSync(abs, JSON.stringify(config, null, 2))
}

function readConfig(relPath = "design-delta.json") {
  return JSON.parse(readFileSync(join(root, relPath), "utf8"))
}

function scriptedPrompts(answers) {
  let i = 0
  const cancels = []
  const next = async () => answers[i++]
  return {
    cancels,
    prompts: {
      intro: () => {},
      outro: () => {},
      cancel: message => cancels.push(message),
      isCancel: value => value === "CANCEL",
      text: next,
      select: next,
    },
  }
}

describe("init --yes — style roots", () => {
  it("writes an existing config's styleRoots back alongside its prefix", async () => {
    writeConfig({
      paths: { styleRoots: ["src/theme"] },
      conventions: { cssVarPrefix: "--acme-" },
    })
    const c = capture()
    const code = await runInit(["--yes"], { globalOpts: {}, io: c.io, root })
    expect(code).toBe(0)
    const written = readConfig()
    expect(written.paths.styleRoots).toEqual(["src/theme"])
    expect(written.conventions.cssVarPrefix).toBe("--acme-")
  })
})

describe("init — interactive", () => {
  it("a select prompt that answers nothing leaves the existing design block as it was", async () => {
    writeConfig({ design: { provider: PROVIDER } })
    const { prompts } = scriptedPrompts([
      "tokens.json",
      "components",
      "contracts",
      "--x-",
      undefined,
    ])
    const c = capture()
    const code = await runInit([], {
      globalOpts: {},
      io: c.io,
      root,
      prompts,
      isTTY: true,
    })
    expect(code).toBe(0)
    expect(readConfig().design).toEqual({ provider: PROVIDER })
  })

  it.each([
    ["the tokens prompt", ["CANCEL"]],
    ["the contracts prompt", ["tokens.json", "components", "CANCEL"]],
    ["the prefix prompt", ["tokens.json", "components", "contracts", "CANCEL"]],
  ])("cancelling at %s writes nothing and exits 1", async (_label, answers) => {
    const { prompts, cancels } = scriptedPrompts(answers)
    const c = capture()
    const code = await runInit([], {
      globalOpts: {},
      io: c.io,
      root,
      prompts,
      isTTY: true,
    })
    expect(code).toBe(1)
    expect(cancels).toEqual(["Cancelled — nothing was written."])
    expect(existsSync(join(root, "design-delta.json"))).toBe(false)
    expect(c.out()).toBe("")
  })
})

describe("init — interactive, #170's prefix and style-roots prompts", () => {
  it("measures the prefix on the default paths when the path prompts are left empty", async () => {
    const { prompts } = scriptedPrompts([
      "",
      "",
      "contracts",
      "--x-",
      "",
      "none",
    ])
    const c = capture()
    const code = await runInit([], {
      globalOpts: {},
      io: c.io,
      root,
      prompts,
      isTTY: true,
    })
    expect(code).toBe(0)
    expect(readConfig().conventions.cssVarPrefix).toBe("--x-")
  })

  it("offers no style roots when the existing config's are null", async () => {
    writeConfig({ paths: { styleRoots: null } })
    const seen = []
    const { prompts } = scriptedPrompts([
      "tokens.json",
      "components",
      "contracts",
      "--x-",
      "",
      "none",
    ])
    const text = prompts.text
    prompts.text = async options => {
      seen.push(options)
      return text(options)
    }
    const code = await runInit([], {
      globalOpts: {},
      io: capture().io,
      root,
      prompts,
      isTTY: true,
    })
    expect(code).toBe(0)
    expect(seen[4].initialValue).toBeUndefined()
  })

  it("cancelling at the style-roots prompt writes nothing and exits 1", async () => {
    const { prompts, cancels } = scriptedPrompts([
      "tokens.json",
      "components",
      "contracts",
      "--x-",
      "CANCEL",
    ])
    const code = await runInit([], {
      globalOpts: {},
      io: capture().io,
      root,
      prompts,
      isTTY: true,
    })
    expect(code).toBe(1)
    expect(cancels).toEqual(["Cancelled — nothing was written."])
    expect(existsSync(join(root, "design-delta.json"))).toBe(false)
  })
})

describe("init — the terminal check with no isTTY in ctx", () => {
  const saved = {}
  beforeEach(() => {
    saved.stdin = process.stdin.isTTY
    saved.stdout = process.stdout.isTTY
  })
  afterEach(() => {
    process.stdin.isTTY = saved.stdin
    process.stdout.isTTY = saved.stdout
  })

  it.each([
    ["stdin and stdout are terminals", true, true, 1, 0],
    ["only stdin is a terminal", true, false, 0, 1],
  ])("%s", async (_label, stdinTTY, stdoutTTY, cancelCount, refused) => {
    process.stdin.isTTY = stdinTTY
    process.stdout.isTTY = stdoutTTY
    const { prompts, cancels } = scriptedPrompts(["CANCEL"])
    const c = capture()
    const code = await runInit([], {
      globalOpts: {},
      io: c.io,
      root,
      prompts,
    })
    // A terminal reaches the first prompt, which cancels; no terminal is
    // refused before any prompt.
    expect(cancels).toHaveLength(cancelCount)
    expect(code).toBe(1)
    expect(c.err().includes("no terminal")).toBe(Boolean(refused))
  })
})

describe("init --config <absolute path>", () => {
  it("writes to that path as given, not under the root", async () => {
    const elsewhere = mkdtempSync(
      join(tmpdir(), "design-delta-cov-cmd-init-abs-"),
    )
    try {
      const target = join(elsewhere, "nested", "dd.json")
      const c = capture()
      const code = await runInit(["--yes"], {
        globalOpts: { config: target },
        io: c.io,
        root,
      })
      expect(code).toBe(0)
      expect(c.out()).toContain(`design-delta init: wrote ${target}\n`)
      expect(JSON.parse(readFileSync(target, "utf8")).$schema).toBeDefined()
      expect(existsSync(join(root, "design-delta.json"))).toBe(false)
    } finally {
      rmSync(elsewhere, { recursive: true, force: true })
    }
  })
})
