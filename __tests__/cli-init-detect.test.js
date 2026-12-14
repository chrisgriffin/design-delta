/**
 * cli-init-detect.test.js — `src/cli/init-detect.mjs`, `design-delta init`'s
 * detection heuristics (ADR-001 D8, Phase 4).
 *
 * Real temp directories throughout, not a hand-rolled fake `fs` — the
 * detectors recurse `readdirSync` with `withFileTypes: true`, and faking
 * Dirent's shape would buy little over writing real files, the same call
 * `__tests__/helpers/synthetic-project.mjs` already made for this codebase.
 *
 * Every fixture is generic and in-repo (CLAUDE.md: nothing consumer-specific)
 * — a made-up token/component/prefix vocabulary, never a real project's.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  detectTokensFile,
  detectComponentsDir,
  componentsDirHasContracts,
  detectCssVarPrefix,
  detectStyleRoots,
  detectProject,
} from "../src/cli/init-detect.mjs"

let root

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "design-delta-init-"))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function write(relPath, content) {
  const abs = join(root, relPath)
  mkdirSync(join(abs, ".."), { recursive: true })
  writeFileSync(abs, content)
}

// ---------------------------------------------------------------------------
// detectTokensFile
// ---------------------------------------------------------------------------

describe("detectTokensFile", () => {
  it("finds a DTCG-shaped file at the first candidate path that exists", () => {
    write("tokens.json", JSON.stringify({ color: { fg: { $value: "#000" } } }))
    expect(detectTokensFile(root)).toBe("tokens.json")
  })

  it("prefers the most specific candidate, in the module's own priority order", () => {
    // "tokens/json/tokens.json" is checked before "design-tokens.json" —
    // both plausible, the more specific/common one wins.
    write(
      "tokens/json/tokens.json",
      JSON.stringify({ color: { $value: "#000" } }),
    )
    write("design-tokens.json", JSON.stringify({ color: { $value: "#fff" } }))
    expect(detectTokensFile(root)).toBe("tokens/json/tokens.json")
  })

  it("proposes a directory of DTCG files when no single-file candidate matches", () => {
    write("tokens/json/color/base.json", JSON.stringify({ c: { $value: 1 } }))
    write("tokens/json/space.json", JSON.stringify({ s: { $value: 2 } }))
    expect(detectTokensFile(root)).toBe("tokens/json")
  })

  it("a single-file candidate still wins over a directory", () => {
    write("tokens/json/space.json", JSON.stringify({ s: { $value: 2 } }))
    write("design-tokens.json", JSON.stringify({ x: { $value: 1 } }))
    expect(detectTokensFile(root)).toBe("design-tokens.json")
  })

  it("skips a directory whose JSON files are not DTCG-shaped", () => {
    write("tokens/generated/map.json", JSON.stringify({ name: "a map" }))
    write("tokens/css/system.css", "")
    expect(detectTokensFile(root)).toBeNull()
  })

  it("skips a candidate that exists but is not JSON", () => {
    write("tokens.json", "not json at all")
    write("design-tokens.json", JSON.stringify({ x: { $value: 1 } }))
    expect(detectTokensFile(root)).toBe("design-tokens.json")
  })

  it("skips a candidate that parses but has no $value anywhere — not DTCG-shaped", () => {
    write("tokens.json", JSON.stringify({ name: "just some config" }))
    expect(detectTokensFile(root)).toBeNull()
  })

  it("finds a $value nested several groups deep", () => {
    write(
      "tokens.json",
      JSON.stringify({
        base: { color: { neutral: { 50: { $value: "#eee" } } } },
      }),
    )
    expect(detectTokensFile(root)).toBe("tokens.json")
  })

  it("returns null when nothing at any candidate path exists", () => {
    expect(detectTokensFile(root)).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// detectComponentsDir
// ---------------------------------------------------------------------------

describe("detectComponentsDir", () => {
  it("finds a candidate directory containing component-shaped files", () => {
    write("components/widget/widget.tsx", "export const Widget = () => null")
    expect(detectComponentsDir(root)).toBe("components")
  })

  it("looks arbitrarily deep, not just the immediate children", () => {
    write(
      "components/group/nested/deep/thing.tsx",
      "export const Thing = () => null",
    )
    expect(detectComponentsDir(root)).toBe("components")
  })

  it("skips a candidate directory that exists but holds no component files", () => {
    write("components/readme.md", "# nothing here")
    write("src/components/widget.tsx", "export const Widget = () => null")
    expect(detectComponentsDir(root)).toBe("src/components")
  })

  it("returns null when no candidate directory exists at all", () => {
    expect(detectComponentsDir(root)).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// componentsDirHasContracts
// ---------------------------------------------------------------------------

describe("componentsDirHasContracts", () => {
  it("true when a *.contract.json file is colocated anywhere under componentsDir", () => {
    write("components/widget/widget.tsx", "")
    write("components/widget/widget.contract.json", "{}")
    expect(
      componentsDirHasContracts(root, "components", ".contract.json"),
    ).toBe(true)
  })

  it("false when componentsDir has components but no contracts", () => {
    write("components/widget/widget.tsx", "")
    expect(
      componentsDirHasContracts(root, "components", ".contract.json"),
    ).toBe(false)
  })

  it("false when componentsDir does not exist", () => {
    expect(componentsDirHasContracts(root, "nowhere", ".contract.json")).toBe(
      false,
    )
  })
})

// ---------------------------------------------------------------------------
// detectCssVarPrefix
// ---------------------------------------------------------------------------

describe("detectCssVarPrefix", () => {
  // Five tokens, the evidence every case below checks a prefix against.
  const tokens = () =>
    write(
      "tokens.json",
      JSON.stringify({
        color: {
          $type: "color",
          bg: { $value: "#fff" },
          fg: { $value: "#000" },
        },
        space: {
          $type: "dimension",
          sm: { $value: "4px" },
          md: { $value: "8px" },
        },
        radius: { sm: { $value: "2px" } },
      }),
    )

  it("suggests the prefix under which every token's path is declared", () => {
    tokens()
    write(
      "tokens/css/tokens.css",
      ":root { --acme-color-bg: #fff; --acme-color-fg: #000; --acme-space-sm: 4px; --acme-space-md: 8px; --acme-radius-sm: 2px; }",
    )
    expect(detectCssVarPrefix(root, null, "tokens.json")).toBe("--acme-")
  })

  it("suggests a prefix declared for most tokens, not all", () => {
    tokens()
    write(
      "tokens/css/tokens.css",
      ":root { --acme-color-bg: #fff; --acme-color-fg: #000; --acme-space-sm: 4px; }",
    )
    expect(detectCssVarPrefix(root, null, "tokens.json")).toBe("--acme-")
  })

  it("#147 offers nothing when the prefix covers only half the tokens or fewer", () => {
    tokens()
    write(
      "tokens/css/tokens.css",
      ":root { --acme-color-bg: #fff; --acme-color-fg: #000; }",
    )
    expect(detectCssVarPrefix(root, null, "tokens.json")).toBeNull()
  })

  it("#147 never takes the most common namespace when it is not the tokens'", () => {
    // Many utility vars and a component's locals outnumber the token vars;
    // the old most-common-first-segment guess took `--util-`.
    tokens()
    write(
      "styles/utilities.css",
      Array.from({ length: 30 }, (_, i) => `.u${i} { --util-x-${i}: 0; }`).join(
        "\n",
      ),
    )
    write("components/card/card.module.css", ".c { --card-pad: 1px; }")
    write(
      "tokens/css/tokens.css",
      ":root { --acme-color-bg: #fff; --acme-color-fg: #000; --acme-space-sm: 4px; --acme-space-md: 8px; }",
    )
    expect(detectCssVarPrefix(root, "components", "tokens.json")).toBe(
      "--acme-",
    )
  })

  it("#57 offers nothing when the vars carry no namespace (the engine default `--` applies)", () => {
    tokens()
    write(
      "styles/tokens.css",
      ":root { --color-bg: #fff; --color-fg: #000; --space-sm: 4px; --space-md: 8px; --radius-sm: 2px; }",
    )
    expect(detectCssVarPrefix(root, null, "tokens.json")).toBeNull()
  })

  it("folds a token tree rooted at the prefix's own name, as the engine does", () => {
    write(
      "tokens.json",
      JSON.stringify({
        acme: { color: { bg: { $value: "#fff" }, fg: { $value: "#000" } } },
        other: { $value: "1px" },
      }),
    )
    write(
      "styles/tokens.css",
      ":root { --acme-color-bg: #fff; --acme-color-fg: #000; --acme-other: 1px; }",
    )
    expect(detectCssVarPrefix(root, null, "tokens.json")).toBe("--acme-")
  })

  it("counts a composite token declared only as its parts", () => {
    write(
      "tokens.json",
      JSON.stringify({
        type: {
          body: {
            $type: "typography",
            $value: { fontSize: "14px", lineHeight: 1.5 },
          },
        },
      }),
    )
    write(
      "styles/tokens.css",
      ":root { --acme-type-body-font-size: 14px; --acme-type-body-line-height: 1.5; }",
    )
    expect(detectCssVarPrefix(root, null, "tokens.json")).toBe("--acme-")
  })

  it("reads a directory of token files", () => {
    write(
      "tokens/json/color.json",
      JSON.stringify({ color: { bg: { $value: "#fff" } } }),
    )
    write(
      "tokens/json/space.json",
      JSON.stringify({ space: { sm: { $value: "4px" } } }),
    )
    write(
      "tokens/css/tokens.css",
      ":root { --acme-color-bg: #fff; --acme-space-sm: 4px; }",
    )
    expect(detectCssVarPrefix(root, null, "tokens/json")).toBe("--acme-")
  })

  it("only samples DECLARATIONS, never usage-only var() references", () => {
    tokens()
    write(
      "components/widget/widget.module.css",
      ".w { color: var(--acme-color-bg) var(--acme-color-fg) var(--acme-space-sm); }",
    )
    expect(detectCssVarPrefix(root, "components", "tokens.json")).toBeNull()
  })

  // A primitive another token aliases and no stylesheet declares is inlined
  // at build; it is not a token the prefix must cover.
  const layered = () =>
    write(
      "tokens.json",
      JSON.stringify({
        primitive: {
          $type: "color",
          blue: {
            100: { $value: "#eef" },
            500: { $value: "#00f" },
            900: { $value: "#003" },
          },
        },
        color: {
          $type: "color",
          bg: { $value: "{primitive.blue.100}" },
          fg: { $value: "{primitive.blue.900}" },
        },
      }),
    )

  it("leaves alias-only primitives out of the majority", () => {
    layered()
    write(
      "tokens/css/tokens.css",
      ":root { --acme-color-bg: #eef; --acme-color-fg: #003; }",
    )
    expect(detectCssVarPrefix(root, null, "tokens.json")).toBe("--acme-")
  })

  it("still counts an aliased token the stylesheet declares", () => {
    layered()
    write(
      "tokens/css/tokens.css",
      ":root { --acme-color-bg: #eef; --acme-color-fg: #003; --acme-primitive-blue-100: #eef; }",
    )
    expect(detectCssVarPrefix(root, null, "tokens.json")).toBe("--acme-")
  })

  it("counts alias targets inside a composite value", () => {
    write(
      "tokens.json",
      JSON.stringify({
        base: { size: { $value: "14px" }, lead: { $value: 1.5 } },
        type: {
          body: {
            $type: "typography",
            $value: { fontSize: "{base.size}", lineHeight: "{base.lead}" },
          },
        },
      }),
    )
    write(
      "styles/tokens.css",
      ":root { --acme-type-body-font-size: 14px; --acme-type-body-line-height: 1.5; }",
    )
    expect(detectCssVarPrefix(root, null, "tokens.json")).toBe("--acme-")
  })

  it("does not exclude an unaliased token the stylesheet leaves out", () => {
    layered()
    write("tokens/css/tokens.css", ":root { --acme-color-bg: #eef; }")
    // primitive.blue.500 is aliased by nothing, so it still counts: 1 of 3.
    expect(detectCssVarPrefix(root, null, "tokens.json")).toBeNull()
  })

  it("returns null when no tokens file was found", () => {
    write("styles/tokens.css", ":root { --acme-color-bg: #fff; }")
    expect(detectCssVarPrefix(root, null, null)).toBeNull()
  })

  it("returns null when no stylesheet declares anything", () => {
    tokens()
    write("components/widget/widget.tsx", "")
    expect(detectCssVarPrefix(root, "components", "tokens.json")).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// detectStyleRoots
// ---------------------------------------------------------------------------

describe("detectStyleRoots", () => {
  it("lists every existing candidate, sorted", () => {
    write("styles/x.css", "")
    write("tokens/css/x.css", "")
    expect(detectStyleRoots(root)).toEqual(["styles", "tokens/css"])
  })

  it("returns an empty array when no candidate exists", () => {
    expect(detectStyleRoots(root)).toEqual([])
  })

  it("does not require the directory to hold any CSS — existence alone is the signal", () => {
    mkdirSync(join(root, "styles"), { recursive: true })
    expect(detectStyleRoots(root)).toEqual(["styles"])
  })
})

// ---------------------------------------------------------------------------
// detectProject — the composed call.
// ---------------------------------------------------------------------------

describe("detectProject", () => {
  it("composes every detector into one suggestion set, real project shape", () => {
    write("tokens.json", JSON.stringify({ color: { fg: { $value: "#000" } } }))
    write("components/widget/widget.tsx", "export const Widget = () => null")
    write("components/widget/widget.contract.json", "{}")
    write(
      "components/widget/widget.module.css",
      "odd { --acme-color-fg: red; }",
    )

    expect(detectProject(root)).toEqual({
      tokensFile: "tokens.json",
      componentsDir: "components",
      contractsDir: "components",
      cssVarPrefix: "--acme-",
      styleRoots: [],
    })
  })

  it("every field is null/empty on a project with nothing detectable — never a guess", () => {
    write("README.md", "# empty project")
    expect(detectProject(root)).toEqual({
      tokensFile: null,
      componentsDir: null,
      contractsDir: null,
      cssVarPrefix: null,
      styleRoots: [],
    })
  })

  it("includes styleRoots when a style-root candidate directory exists", () => {
    write("tokens/css/system.css", "")
    write("components/widget/widget.module.css", ".a { --acme-color-bg: red; }")
    expect(detectProject(root).styleRoots).toEqual(["tokens/css"])
  })

  it("contractsDir stays null when components exist but no contracts do", () => {
    write("components/widget/widget.tsx", "export const Widget = () => null")
    write("tokens.json", JSON.stringify({ color: { $value: "#000" } }))
    const result = detectProject(root)
    expect(result.componentsDir).toBe("components")
    expect(result.contractsDir).toBeNull()
  })

  it("respects a NON-DEFAULT contractSuffix, not a hardcoded one", () => {
    write("components/widget/widget.tsx", "")
    write("components/widget/widget.spec.json", "{}")
    const result = detectProject(root, { contractSuffix: ".spec.json" })
    expect(result.contractsDir).toBe("components")
  })

  it("measures the prefix against a given tokensFile, not the detected one", () => {
    write(
      "design/tokens.json",
      JSON.stringify({
        color: { bg: { $value: "#fff" }, fg: { $value: "#000" } },
      }),
    )
    write(
      "tokens/css/tokens.css",
      ":root { --acme-color-bg: #fff; --acme-color-fg: #000; }",
    )
    expect(detectProject(root).cssVarPrefix).toBeNull()
    const result = detectProject(root, { tokensFile: "design/tokens.json" })
    expect(result.cssVarPrefix).toBe("--acme-")
    expect(result.tokensFile).toBeNull()
  })

  it("measures the prefix against a given componentsDir, not the detected one", () => {
    write("tokens.json", JSON.stringify({ color: { fg: { $value: "#000" } } }))
    write("ui/widget/widget.module.css", ".a { --acme-color-fg: red; }")
    expect(detectProject(root).cssVarPrefix).toBeNull()
    expect(detectProject(root, { componentsDir: "ui" }).cssVarPrefix).toBe(
      "--acme-",
    )
  })

  it("throws on a relative root — every detector below assumes absolute", () => {
    expect(() => detectProject("relative/path")).toThrow(/absolute/)
  })
})
