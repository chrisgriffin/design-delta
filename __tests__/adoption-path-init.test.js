/**
 * adoption-path-init.test.js — #147: `design-delta init` writes only config
 * the user saw, and never destroys the config it finds.
 *
 * One test per `Done means` item, through `runInit` itself (the same
 * injectable `prompts`/`isTTY` seams `cli-init.test.js` drives), over real
 * temp directories. Every fixture is a made-up vocabulary (CLAUDE.md:
 * nothing consumer-specific).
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

let root

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "design-delta-adoption-init-"))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function write(relPath, content) {
  const abs = join(root, relPath)
  mkdirSync(join(abs, ".."), { recursive: true })
  writeFileSync(abs, content)
}

function readConfig() {
  return JSON.parse(readFileSync(join(root, "design-delta.json"), "utf8"))
}

function fakeIo() {
  const out = []
  const err = []
  return {
    io: {
      stdout: { write: chunk => out.push(chunk) },
      stderr: { write: chunk => err.push(chunk) },
    },
    out: () => out.join(""),
    err: () => err.join(""),
  }
}

// A fake `@clack/prompts` whose `text` behaves like the real one: the value
// the field SHOWS (its `initialValue`, prefilled) is what Enter submits. A
// `defaultValue` is never shown, so this fake ignores it — a wizard that
// relies on one writes something the user never saw, and the test sees that.
function enterThroughPrompts() {
  const calls = []
  return {
    calls,
    prompts: {
      intro: () => {},
      outro: () => {},
      cancel: () => {},
      note: () => {},
      isCancel: () => false,
      text: async opts => {
        calls.push({ kind: "text", ...opts })
        return opts.initialValue ?? ""
      },
      select: async opts => {
        calls.push({ kind: "select", ...opts })
        return opts.initialValue
      },
      confirm: async () => false,
    },
  }
}

const TOKENS = {
  color: {
    $type: "color",
    bg: { $value: "#fff" },
    fg: { $value: "#000" },
    accent: { $value: "#f00" },
  },
  space: { $type: "dimension", sm: { $value: "4px" }, md: { $value: "8px" } },
}

describe("#147 init — 1. a prefix is suggested only when prefix + token path is declared for most tokens", () => {
  it("suggests the prefix the token stylesheet declares for every token", async () => {
    write("tokens.json", JSON.stringify(TOKENS))
    write(
      "tokens/css/tokens.css",
      ":root { --acme-color-bg: #fff; --acme-color-fg: #000; --acme-color-accent: #f00; --acme-space-sm: 4px; --acme-space-md: 8px; }",
    )
    const code = await runInit(["--yes"], {
      globalOpts: {},
      io: fakeIo().io,
      root,
    })
    expect(code).toBe(0)
    expect(readConfig().conventions?.cssVarPrefix).toBe("--acme-")
  })

  it("never suggests a utility namespace that outnumbers the token vars", async () => {
    write("tokens.json", JSON.stringify(TOKENS))
    write(
      "styles/utilities.css",
      Array.from(
        { length: 40 },
        (_, i) => `.u${i} { --tw-ring-${i}: 0; }`,
      ).join("\n"),
    )
    write("styles/tokens.css", ":root { --acme-color-bg: #fff; }")
    await runInit(["--yes"], { globalOpts: {}, io: fakeIo().io, root })
    expect(readConfig().conventions?.cssVarPrefix).toBeUndefined()
  })

  it("never suggests a component's local namespace", async () => {
    write("tokens.json", JSON.stringify(TOKENS))
    write("components/card/card.tsx", "export const Card = () => null")
    write(
      "components/card/card.module.css",
      ".card { --card-pad: 4px; --card-gap: 2px; --card-radius: 1px; }",
    )
    await runInit(["--yes"], { globalOpts: {}, io: fakeIo().io, root })
    expect(readConfig().conventions?.cssVarPrefix).toBeUndefined()
  })

  it("suggests nothing when no tokens file is found to check a prefix against", async () => {
    write("styles/tokens.css", ":root { --acme-color-bg: #fff; --acme-x: 1; }")
    await runInit(["--yes"], { globalOpts: {}, io: fakeIo().io, root })
    expect(readConfig().conventions?.cssVarPrefix).toBeUndefined()
  })
})

describe("#147 init — 2. the wizard writes exactly what it showed", () => {
  it("every field written is a value a prompt displayed, and nothing else", async () => {
    write("tokens.json", JSON.stringify(TOKENS))
    write("src/components/card/card.tsx", "export const Card = () => null")
    write(
      "tokens/css/tokens.css",
      ":root { --acme-color-bg: #fff; --acme-color-fg: #000; --acme-color-accent: #f00; --acme-space-sm: 4px; --acme-space-md: 8px; }",
    )
    const { prompts, calls } = enterThroughPrompts()
    const code = await runInit([], {
      globalOpts: {},
      io: fakeIo().io,
      root,
      prompts,
      isTTY: true,
    })
    expect(code).toBe(0)

    const shown = calls
      .filter(call => call.kind === "text")
      .map(call => call.initialValue)
    const config = readConfig()
    expect(config.paths.tokensFile).toBe("tokens.json")
    expect(config.paths.componentsDir).toBe("src/components")
    expect(config.conventions.cssVarPrefix).toBe("--acme-")
    expect(config.paths.styleRoots).toEqual(["tokens/css"])
    for (const value of [
      config.paths.tokensFile,
      config.paths.componentsDir,
      config.conventions.cssVarPrefix,
      config.paths.styleRoots.join(", "),
    ])
      expect(shown).toContain(value)
    // A hidden default is how the old wizard wrote what it never showed.
    for (const call of calls) expect(call.defaultValue).toBeUndefined()
  })
})

describe("#147 init — 3. init refuses to replace an unparseable config", () => {
  it.each([
    ["a trailing comma", '{\n  "rules": { "x/y": "off" },\n}\n'],
    ["a comment", '// ours\n{ "rules": { "x/y": "off" } }\n'],
  ])(
    "--yes leaves a config with %s byte for byte, exits 1, says why",
    async (_, text) => {
      write("design-delta.json", text)
      const { io, err } = fakeIo()
      const code = await runInit(["--yes"], { globalOpts: {}, io, root })
      expect(code).toBe(1)
      expect(readFileSync(join(root, "design-delta.json"), "utf8")).toBe(text)
      expect(err()).toMatch(/design-delta\.json/)
      expect(err()).toMatch(/parse/)
    },
  )

  it("a config with a BOM still parses and is updated, not refused", async () => {
    write("design-delta.json", '﻿{ "rules": { "x/y": "off" } }')
    const code = await runInit(["--yes"], {
      globalOpts: {},
      io: fakeIo().io,
      root,
    })
    expect(code).toBe(0)
    expect(readConfig().rules).toEqual({ "x/y": "off" })
  })
})

describe("#147 init — 4. init exits 1 with no TTY unless --yes is passed", () => {
  it("no terminal and no --yes: exit 1, nothing written, the error names --yes", async () => {
    const { io, err } = fakeIo()
    const code = await runInit([], { globalOpts: {}, io, root, isTTY: false })
    expect(code).toBe(1)
    expect(existsSync(join(root, "design-delta.json"))).toBe(false)
    expect(existsSync(join(root, ".claude"))).toBe(false)
    expect(err()).toMatch(/--yes/)
  })

  it("no terminal with --yes still writes the config", async () => {
    const code = await runInit(["--yes"], {
      globalOpts: {},
      io: fakeIo().io,
      root,
      isTTY: false,
    })
    expect(code).toBe(0)
    expect(existsSync(join(root, "design-delta.json"))).toBe(true)
  })
})
