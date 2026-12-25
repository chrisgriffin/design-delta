/**
 * cov-sources-code-tokens.test.js — the token census's less common inputs:
 * sibling-mode folding through arrays, composites, modes and group keys;
 * exclusions inside modes and at the document root; the opacity extension's
 * failure messages; every `resolvedTokensFile` branch; and the loader's
 * read, shape, merge and fallback edges. Each runs `censusTokens` (or
 * `findUnresolvableAliases`) over files written to a temp project.
 */

import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, sep } from "node:path"

import { censusTokens, findUnresolvableAliases } from "../src/sources/code.mjs"

let root
let count = 0
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "dd-cov-tokens-"))
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

// Write `doc` as its own tokens file and census it.
async function census(doc, { paths = {}, conventions, options = {} } = {}) {
  count += 1
  const tokensFile = `tokens-${count}.json`
  writeFileSync(join(root, tokensFile), JSON.stringify(doc))
  return censusTokens(
    {
      paths: { tokensFile, ...paths },
      ...(conventions ? { conventions } : {}),
    },
    { root, ...options },
  )
}

const byId = result => Object.fromEntries(result.tokens.map(t => [t.id, t]))
const codes = result => result.diagnostics.map(d => d.code)
const px = value => ({ value, unit: "px" })

describe("findUnresolvableAliases ordering", () => {
  it("orders one token's diagnostics by target", () => {
    const doc = {
      t: {
        $type: "typography",
        $value: { a: "{x.gone}", b: "{y.gone}", c: "{x.gone}" },
      },
    }
    expect(findUnresolvableAliases(doc).map(d => d.target)).toEqual([
      "x.gone",
      "x.gone",
      "y.gone",
    ])
  })
})

describe("sibling mode sets", () => {
  const black = { colorSpace: "srgb", components: [0, 0, 0], alpha: 1 }
  const white = { colorSpace: "srgb", components: [1, 1, 1], alpha: 1 }
  const doc = {
    palette: { $type: "color", ink: { $value: black } },
    system: { $type: "color", base: { $value: black } },
    "system/light": {
      $type: "color",
      $description: "light set",
      c: { $value: white },
    },
    "system/dark": {
      $type: "color",
      $description: "dark set",
      c: { $value: black },
      ref: { $value: "{system.c}" },
      sameMode: {
        $value: black,
        $extensions: { mode: { hc: white, alt: "{system.c}" } },
      },
      plainMode: { $value: black, $extensions: { mode: { hc: white } } },
      viaPalette: { $value: "{palette.ink}" },
      viaBase: { $value: "{system.base}" },
      sh: {
        $type: "shadow",
        $value: [
          {
            color: "{system.c}",
            offsetX: px(0),
            offsetY: px(1),
            blur: px(2),
            spread: px(0),
          },
        ],
      },
    },
    "other/x": { t: { $type: "color", $value: "{system.base}" } },
  }

  it("folds aliases inside arrays, composites and changed modes only", async () => {
    const result = await census(doc)
    expect(result.ok).toBe(true)
    expect(codes(result)).toEqual([])
    const tokens = byId(result)
    expect(tokens["system/dark.ref"].aliasOf).toBe("system/dark.c")
    expect(tokens["system/dark.sh"].partialAliasOf).toEqual([
      { color: "system/dark.c" },
    ])
    expect(tokens["system/dark.sameMode"].modeCssValues).toEqual({
      alt: "#000",
      hc: "#fff",
    })
    expect(tokens["system/dark.plainMode"].modeCssValues).toEqual({
      hc: "#fff",
    })
    expect(tokens["system/dark.viaPalette"].aliasOf).toBe("palette.ink")
    expect(tokens["system/dark.viaBase"].aliasOf).toBe("system.base")
    expect(tokens["other/x.t"].aliasOf).toBe("system.base")
  })
})

describe("exclusions", () => {
  it("excludes a mode with no value and a mode aliasing an excluded token", async () => {
    const result = await census({
      c: {
        $type: "color",
        gone: { $value: "{nowhere.x}" },
        nullMode: { $value: "#ffffff", $extensions: { mode: { dark: null } } },
        dep: {
          $value: "#ffffff",
          $extensions: { mode: { dark: "{c.gone}" } },
        },
        kept: { $value: "#000000" },
      },
    })
    expect(result.excluded).toEqual(["c.dep", "c.gone", "c.nullMode"])
    expect(result.tokens.map(t => t.id)).toEqual(["c.kept"])
    const dep = result.diagnostics.find(d => d.tokenId === "c.dep")
    expect(dep).toMatchObject({
      code: "alias-to-excluded-token",
      mode: "dark",
      target: "c.gone",
    })
    expect(dep.message).toContain('(mode "dark")')
    expect(
      result.diagnostics.find(d => d.tokenId === "c.nullMode"),
    ).toMatchObject({ code: "token-value-missing", mode: "dark" })
  })

  it("excludes a valueless token at the document root", async () => {
    const result = await census({ $type: "color", $value: null })
    expect(result).toMatchObject({ ok: true, tokens: [], excluded: [""] })
    expect(codes(result)).toEqual(["token-value-missing"])
  })
})

describe("unreadable values", () => {
  // A duration: Terrazzo 2.11 reads a string dimension as written (#145).
  it("names every mode a legacy string value was lost in", async () => {
    const result = await census({
      dur: {
        $type: "duration",
        $value: { value: 150, unit: "ms" },
        $extensions: { mode: { a: "100ms", b: "200ms" } },
      },
    })
    expect(byId(result).dur.cssValue).toBe("150ms")
    expect(result.diagnostics[0].message).toMatch(
      /"100ms" \(mode "a"\) and "200ms" \(mode "b"\) could not be read as CSS .*; those modes have no CSS value; the default value is still compared$/,
    )
  })
})

describe("opacity extension failures", () => {
  const conventions = { opacityExtension: "x.opacity", opacityScale: 100 }
  const messageOf = (result, id) =>
    result.diagnostics.find(d => d.tokenId === id)?.message

  it("names each reason no opacity was applied", async () => {
    const result = await census(
      {
        word: {
          $type: "color",
          $value: "#ff0000",
          $extensions: { "x.opacity": "half" },
        },
        flag: {
          $type: "color",
          $value: "#ff0000",
          $extensions: { "x.opacity": true },
        },
        size: {
          $type: "dimension",
          $value: px(4),
          $extensions: { "x.opacity": 50 },
        },
        noAlpha: {
          $type: "color",
          $value: { colorSpace: "srgb", components: [1, 0, 0], alpha: null },
          $extensions: { "x.opacity": 50 },
        },
      },
      { conventions },
    )
    expect(messageOf(result, "word")).toContain(
      'is not a number or a "{token.id}" alias',
    )
    expect(messageOf(result, "flag")).toContain(
      "resolves to true, not a number",
    )
    expect(messageOf(result, "size")).toContain("its own value is not a color")
    expect(byId(result).noAlpha.cssValue).toBe("#ff000080")
  })
})

describe("resolvedTokensFile", () => {
  const black = { colorSpace: "srgb", components: [0, 0, 0], alpha: 1 }
  const authored = {
    "system/light": { $type: "color", c: { $value: black } },
    "system/dark": { $type: "color", c: { $value: black } },
    comp: {
      $type: "color",
      suggested: { $value: "{system.c}" },
      lost: { $value: "{nowhere.x}" },
      moded: {
        $value: black,
        $extensions: { mode: { dark: "{folded.c}" } },
      },
    },
  }
  const writeResolved = (name, doc) => {
    writeFileSync(join(root, name), JSON.stringify(doc))
    return name
  }

  it("drops suggestions it cannot judge when the file is a directory", async () => {
    mkdirSync(join(root, "resolved-dir"))
    const result = await census(authored, {
      paths: { resolvedTokensFile: "resolved-dir" },
    })
    expect(codes(result)).toContain("resolved-tokens-file-unreadable")
    const lost = result.diagnostics.find(d => d.tokenId === "comp.lost")
    expect(lost.suggestions).toBeUndefined()
  })

  it("re-judges against an absolute path, keeping usable suggestions", async () => {
    const name = writeResolved("resolved-ok.json", {
      "system/light": { $type: "color", c: { $value: black } },
      folded: { $type: "color", c: { $value: black } },
    })
    const result = await census(authored, {
      paths: { resolvedTokensFile: join(root, name) },
    })
    const find = id => result.diagnostics.find(d => d.tokenId === id)
    expect(find("comp.suggested").suggestions).toEqual(["system/light.c"])
    expect(find("comp.suggested").message).toMatch(
      /did you mean "\{system\/light\.c\}"\?$/,
    )
    expect(find("comp.lost")).toMatchObject({ code: "unresolvable-alias" })
    expect(find("comp.lost").suggestions).toBeUndefined()
    expect(find("comp.moded")).toMatchObject({
      code: "alias-resolved-after-preprocessing",
      mode: "dark",
    })
  })
})

describe("loading", () => {
  it("reads a file whose stat fails as a single file", async () => {
    const tokensFile = join(root, "stat-fails.json")
    writeFileSync(
      tokensFile,
      JSON.stringify({ a: { $type: "color", $value: "#ffffff" } }),
    )
    const fs = {
      existsSync: () => true,
      statSync: () => {
        throw new Error("stat failed")
      },
      readFileSync: (path, enc) => readFileSync(path, enc),
    }
    const result = await censusTokens({ paths: { tokensFile } }, { root, fs })
    expect(result.tokens.map(t => t.id)).toEqual(["a"])
  })

  it("reports a file it cannot read", async () => {
    const fs = {
      existsSync: () => true,
      readFileSync: () => {
        throw new Error("denied")
      },
    }
    const result = await censusTokens(
      { paths: { tokensFile: "any.json" } },
      { root, fs },
    )
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: "read-error",
        message: "could not read any.json (paths.tokensFile): denied",
      }),
    ])
  })

  it("names the type of a document that is not an object", async () => {
    const result = await census(5)
    expect(result.diagnostics[0].message).toBe(
      `tokens-${count}.json must be a JSON object (got number)`,
    )
  })

  it("reads with no ignore list and a root ending in a separator", async () => {
    const result = await census(
      { a: { $type: "color", $value: "#ffffff" } },
      { paths: { ignore: undefined }, options: { root: root + sep } },
    )
    expect(result.tokens.map(t => t.id)).toEqual(["a"])
  })

  describe("a directory", () => {
    const dir = name => {
      const abs = join(root, name)
      mkdirSync(abs)
      return abs
    }
    const write = (abs, file, doc) =>
      writeFileSync(join(abs, file), JSON.stringify(doc))

    it("reports a root key set differently in two files", async () => {
      const abs = dir("root-conflict")
      write(abs, "a.json", {
        $description: "one",
        a: { $type: "color", $value: "#ffffff" },
      })
      write(abs, "b.json", { $description: "two" })
      const result = await censusTokens(
        { paths: { tokensFile: "root-conflict" } },
        { root },
      )
      expect(result.diagnostics[0]).toMatchObject({
        code: "group-key-conflict",
        message:
          "the root sets $description differently in root-conflict/a.json and root-conflict/b.json — the value in root-conflict/a.json is used",
      })
    })

    it("hands a file that lost nothing to the parser untouched", async () => {
      const abs = dir("one-bad")
      write(abs, "a.json", { a: { $type: "color", $value: "{gone.x}" } })
      write(abs, "b.json", { b: { $type: "color", $value: "#ffffff" } })
      const result = await censusTokens(
        { paths: { tokensFile: "one-bad" } },
        { root },
      )
      expect(result.excluded).toEqual(["a"])
      expect(result.sources).toEqual({ b: "one-bad/b.json" })
    })

    it("leaves tokens no file defines out of the source map", async () => {
      const abs = dir("extends")
      write(abs, "a.json", {
        base: { $type: "color", x: { $value: "#ffffff" } },
        more: { $extends: "{base}" },
      })
      const result = await censusTokens(
        { paths: { tokensFile: "extends" } },
        { root },
      )
      expect(result.tokens.map(t => t.id)).toEqual(["base.x", "more.x"])
      expect(result.sources).toEqual({ "base.x": "extends/a.json" })
    })

    it("orders unknown $ fields by path, key, then file", async () => {
      const abs = dir("dollar")
      write(abs, "a.json", {
        g: { $zeta: 1, $alpha: 1, t: { $type: "color", $value: "#ffffff" } },
      })
      write(abs, "b.json", { g: { $alpha: 1 } })
      const result = await censusTokens(
        { paths: { tokensFile: "dollar" } },
        { root },
      )
      expect(result.dollarFields).toEqual([
        { path: "g", key: "$alpha", file: "dollar/a.json" },
        { path: "g", key: "$alpha", file: "dollar/b.json" },
        { path: "g", key: "$zeta", file: "dollar/a.json" },
      ])
    })
  })
})
