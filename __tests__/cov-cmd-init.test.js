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
  const asked = []
  const next = async opts => {
    asked.push(opts)
    return answers[i++]
  }
  return {
    cancels,
    asked,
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
      "",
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
    [
      "the style roots prompt",
      ["tokens.json", "components", "contracts", "--x-", "CANCEL"],
    ],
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

  it("measures the prefix on the default paths when the tokens and components answers are empty", async () => {
    writeFileSync(
      join(root, "tokens.json"),
      JSON.stringify({ a: { $value: "1" }, b: { $value: "2" } }),
    )
    mkdirSync(join(root, "components"), { recursive: true })
    writeFileSync(
      join(root, "components", "a.css"),
      ":root { --acme-a: 1; --acme-b: 2; }\n",
    )
    const { prompts, asked } = scriptedPrompts([
      "",
      "",
      "contracts",
      "--acme-",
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
    expect(asked[3].initialValue).toBe("--acme-")
  })

  it("offers no style roots for an existing null, and an empty answer leaves it as it was", async () => {
    writeConfig({ paths: { styleRoots: null } })
    const { prompts, asked } = scriptedPrompts([
      "tokens.json",
      "components",
      "contracts",
      "--x-",
      undefined,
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
    expect(asked[4].initialValue).toBeUndefined()
    expect(readConfig().paths.styleRoots).toBeNull()
  })
})

describe("init — no terminal", () => {
  it("refuses when stdin is a terminal but stdout is not", async () => {
    const stdin = Object.getOwnPropertyDescriptor(process.stdin, "isTTY")
    const stdout = Object.getOwnPropertyDescriptor(process.stdout, "isTTY")
    Object.defineProperty(process.stdin, "isTTY", {
      value: true,
      configurable: true,
    })
    Object.defineProperty(process.stdout, "isTTY", {
      value: false,
      configurable: true,
    })
    try {
      const c = capture()
      const code = await runInit([], { globalOpts: {}, io: c.io, root })
      expect(code).toBe(1)
      expect(c.err()).toContain("no terminal to prompt on")
      expect(existsSync(join(root, "design-delta.json"))).toBe(false)
    } finally {
      for (const [stream, desc] of [
        [process.stdin, stdin],
        [process.stdout, stdout],
      ])
        if (desc) Object.defineProperty(stream, "isTTY", desc)
        else delete stream.isTTY
    }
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
