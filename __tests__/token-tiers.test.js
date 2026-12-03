/**
 * token-tiers.test.js — default token tiers (ADR-006): how a token's tier is
 * read, the tier-direction check running on defaults, and
 * `tokens/component-token-unreferenced`, all driven with no `rules` or `lint`
 * config unless a case says so.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { run } from "../src/cli/main.mjs"
import {
  componentTierIndex,
  DEFAULT_TIERS,
  tierIndexOf,
} from "../src/core/tiers.mjs"
import { resolveConfig } from "../src/core/config.mjs"
import { runTokensCheck } from "../src/modules/tokens.mjs"
import { pileOf } from "../src/core/piles.mjs"
import { recommendationFor } from "../src/core/recommendations.mjs"

const COMPONENT_RULE = "tokens/component-token-unreferenced"
const COLOR = { $type: "color", $value: "#111111" }

// One project per case: a tokens path (a folder, or one file), one component
// stylesheet that uses `--used` only, and whatever config the case adds.
async function withProject({ files, tokensFile = "tokens", config = {} }, fn) {
  const root = mkdtempSync(join(tmpdir(), "token-tiers-"))
  const write = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  for (const [path, doc] of Object.entries(files))
    write(path, JSON.stringify(doc))
  write(
    "ui/card/card.module.css",
    ".card { color: var(--used); background: var(--shared-x); }",
  )
  write("ui/card/card.tsx", "export function Card() { return null }\n")
  write(
    "design-delta.json",
    JSON.stringify({
      ...config,
      paths: {
        tokensFile,
        componentsDir: "ui",
        contractsDir: "contracts",
        styleRoots: ["ui"],
      },
    }),
  )
  const cwd = process.cwd()
  process.chdir(root)
  try {
    return await fn(async (...argv) => {
      const out = []
      const code = await run([...argv, "--config", "design-delta.json"], {
        stdout: { write: chunk => out.push(chunk) },
        stderr: { write: () => {} },
      })
      return { code, text: out.join("") }
    })
  } finally {
    process.chdir(cwd)
    rmSync(root, { recursive: true, force: true })
  }
}

const audit = async (cli, ...argv) =>
  JSON.parse((await cli("audit", "--tokens", "--json", ...argv)).text)
const byToken = ({ findings }) =>
  Object.fromEntries(
    findings
      .filter(f => f.data?.token)
      .map(f => [f.data.token, `${f.ruleId} ${f.severity}`]),
  )

const FOLDERS = {
  "tokens/primitives/color.json": { ink: COLOR },
  "tokens/semantics/color.json": { text: COLOR },
  "tokens/components/card.json": { card: { bg: COLOR } },
  "tokens/other/color.json": { loose: COLOR, used: COLOR },
}

describe("tierIndexOf — how a token's tier is read", () => {
  const where = source => ({ source, tokensFile: "tokens" })

  it("reads the first part of the id, plural or before a mode suffix", () => {
    expect(tierIndexOf("semantic.text", DEFAULT_TIERS)).toBe(1)
    expect(tierIndexOf("components.card.bg", DEFAULT_TIERS)).toBe(2)
    expect(tierIndexOf("semantic/dark.text", DEFAULT_TIERS)).toBe(1)
    expect(tierIndexOf("color.primitive", DEFAULT_TIERS)).toBeNull()
  })

  it("reads the outermost folder that names a tier when the id does not", () => {
    expect(
      tierIndexOf("a", DEFAULT_TIERS, where("tokens/primitives/x.json")),
    ).toBe(0)
    expect(
      tierIndexOf(
        "a",
        DEFAULT_TIERS,
        where("./tokens/semantic/component/x.json"),
      ),
    ).toBe(1)
    expect(
      tierIndexOf("a", DEFAULT_TIERS, where("tokens/json/component/x.json")),
    ).toBe(2)
    // A file name is not a folder.
    expect(
      tierIndexOf("a", DEFAULT_TIERS, where("tokens/component.json")),
    ).toBeNull()
  })

  it("lets the id win over the folder", () => {
    expect(
      tierIndexOf("semantic.a", DEFAULT_TIERS, where("tokens/components/x")),
    ).toBe(1)
  })

  it("never reads a folder above paths.tokensFile", () => {
    expect(
      tierIndexOf("a", DEFAULT_TIERS, {
        source: "components/tokens/x.json",
        tokensFile: "components/tokens",
      }),
    ).toBeNull()
    expect(
      tierIndexOf("a", DEFAULT_TIERS, where("components/x.json")),
    ).toBeNull()
  })

  it("prefers an exact tier name to a plural one", () => {
    expect(tierIndexOf("brands.a", ["brand", "brands"])).toBe(1)
  })
})

describe("componentTierIndex — which tier holds component tokens", () => {
  it.each([
    [DEFAULT_TIERS, 2],
    [["components", "base"], 0],
    [["quarry", "forge", "facade"], 2],
    [["quarry", "forge"], null],
    [["quarry", "forge", "mill", "facade"], null],
    [undefined, null],
  ])("%j → %j", (tiers, expected) => {
    expect(componentTierIndex(tiers)).toBe(expected)
  })
})

describe("lint.tiers — defaults", () => {
  it("defaults, is replaced by a list, and is off for a list too short to have a direction", () => {
    expect(resolveConfig({}).lint.tiers).toEqual([
      "primitive",
      "semantic",
      "component",
    ])
    expect(
      resolveConfig({ lint: { tiers: ["quarry", "forge"] } }).lint.tiers,
    ).toEqual(["quarry", "forge"])
    expect(
      resolveConfig({ lint: { tiers: ["quarry"] } }).lint.tiers,
    ).toBeUndefined()
  })
})

describe("tokens/component-token-unreferenced", () => {
  it("an unused component token fails audit --check", async () => {
    await withProject({ files: FOLDERS }, async cli => {
      const { code, text } = await cli("audit", "--tokens", "--check")
      expect(code).toBe(1)
      expect(text).toContain("card.bg")
    })
  })

  it("is an error by folder, and every other unused token is a review", async () => {
    await withProject({ files: FOLDERS }, async cli => {
      expect(byToken(await audit(cli))).toEqual({
        "card.bg": `${COMPONENT_RULE} error`,
        ink: "tokens/token-unemitted review",
        text: "tokens/token-unemitted review",
        loose: "tokens/token-unemitted review",
      })
    })
  })

  it("is an error by id in a single tokens file", async () => {
    await withProject(
      {
        tokensFile: "tokens.json",
        files: {
          "tokens.json": {
            component: { card: { bg: COLOR } },
            semantic: { text: COLOR },
          },
        },
      },
      async cli => {
        expect(byToken(await audit(cli))).toEqual({
          "component.card.bg": `${COMPONENT_RULE} error`,
          "semantic.text": "tokens/token-unemitted review",
        })
      },
    )
  })

  it("says nothing about a component token a component uses or a token aliases", async () => {
    await withProject(
      {
        files: {
          "tokens/components/card.json": {
            used: COLOR,
            base: COLOR,
            shared: { x: { $type: "color", $value: "{base}" } },
          },
        },
      },
      async cli => expect(byToken(await audit(cli))).toEqual({}),
    )
  })

  it("reports a mode group once, and leaves a variable a token in another tier shares", () => {
    const check = ids =>
      runTokensCheck(
        { ok: true, tokens: ids.map(id => ({ id })) },
        { ok: true, vars: [] },
        { conventions: { cssVarPrefix: "--component-" } },
      ).map(f => f.ruleId)
    expect(check(["component/dark.bg", "component/light.bg"])).toEqual([
      COMPONENT_RULE,
    ])
    // Both fold to `--component-semantic-bg`.
    expect(check(["component.semantic.bg", "semantic.bg"])).toEqual([
      "tokens/token-unreferenced",
    ])
  })

  it("follows lint.tiers: the third of three names is the component tier", async () => {
    await withProject(
      {
        files: {
          "tokens/facade/card.json": { card: COLOR },
          "tokens/components/x.json": { x: COLOR },
        },
        config: { lint: { tiers: ["quarry", "forge", "facade"] } },
      },
      async cli => {
        expect(byToken(await audit(cli))).toEqual({
          card: `${COMPONENT_RULE} error`,
          x: "tokens/token-unemitted review",
        })
      },
    )
  })

  it.each([
    [{ ignorePrefixes: ["card."] }],
    [{ ignoreSources: ["tokens/components/*"] }],
  ])("is scoped by tokens/token-unreferenced's %j", async options => {
    await withProject(
      {
        files: FOLDERS,
        config: { rules: { "tokens/token-unreferenced": ["warn", options] } },
      },
      async cli => expect(byToken(await audit(cli))["card.bg"]).toBeUndefined(),
    )
  })

  it.each([
    "tokens/token-unreferenced",
    "tokens/token-unemitted",
    COMPONENT_RULE,
  ])("is covered by an exemption under %s", async ruleId => {
    await withProject(
      {
        files: FOLDERS,
        config: {
          exemptions: { [ruleId]: ["card.bg"] },
        },
      },
      async cli => {
        const report = await audit(cli)
        expect(byToken(report)["card.bg"]).toBeUndefined()
        expect(report.counts.exempted).toBe(1)
      },
    )
  })

  it("turned off, hands the token back to the older rules", async () => {
    await withProject(
      { files: FOLDERS, config: { rules: { [COMPONENT_RULE]: "off" } } },
      async cli =>
        expect(byToken(await audit(cli))["card.bg"]).toBe(
          "tokens/token-unemitted review",
        ),
    )
  })

  it.each(["tokens/token-unreferenced", "tokens/token-unemitted"])(
    "turned off, keeps an exemption under %s live, not stale",
    async ruleId => {
      await withProject(
        {
          files: FOLDERS,
          config: {
            rules: { [COMPONENT_RULE]: "off" },
            exemptions: { [ruleId]: ["card.bg"] },
          },
        },
        async cli => {
          const report = await audit(cli)
          expect(report.counts.exempted).toBe(1)
          expect(
            report.findings.filter(
              f => f.ruleId === "coverage/stale-exemption",
            ),
          ).toEqual([])
        },
      )
    },
  )

  it("sits in the tokens-config pile and asks for the token to be used or deleted", () => {
    const pile = pileOf({ ruleId: COMPONENT_RULE, data: {} })
    expect(pile).toBe("tokens-config")
    expect(recommendationFor(COMPONENT_RULE, pile).reason).toContain(
      "use it or delete it",
    )
  })

  it("counts as an unreferenced token in map", async () => {
    await withProject({ files: FOLDERS }, async cli => {
      const { text } = await cli("map", "--json")
      expect(JSON.parse(text).tokens).toMatchObject({
        total: 5,
        unreferenced: 4,
      })
    })
  })
})

describe("lint — tier direction with no lint config", () => {
  const inverted = async cli =>
    JSON.parse((await cli("lint", "--json")).text)
      .findings.filter(f => f.ruleId === "lint/tier-alias-inverted")
      .map(f => f.entity)

  it("reports a primitive folder aliasing upward, and a token in no tier is skipped", async () => {
    await withProject(
      {
        files: {
          "tokens/primitives/a.json": {
            ink: { $type: "color", $value: "{text}" },
          },
          "tokens/semantics/a.json": { text: COLOR },
          "tokens/other/a.json": {
            loose: { $type: "color", $value: "{text}" },
          },
        },
      },
      async cli => expect(await inverted(cli)).toEqual(["ink"]),
    )
  })

  it("reports the same by id, in a single file", async () => {
    await withProject(
      {
        tokensFile: "tokens.json",
        files: {
          "tokens.json": {
            primitive: { ink: { $type: "color", $value: "{component.bg}" } },
            component: { bg: COLOR },
          },
        },
      },
      async cli => expect(await inverted(cli)).toEqual(["primitive.ink"]),
    )
  })

  it("uses lint.tiers in place of the defaults", async () => {
    await withProject(
      {
        files: {
          "tokens/primitives/a.json": {
            ink: { $type: "color", $value: "{text}" },
          },
          "tokens/semantics/a.json": { text: COLOR },
        },
        config: { lint: { tiers: ["quarry", "forge"] } },
      },
      async cli => expect(await inverted(cli)).toEqual([]),
    )
  })

  it("says nothing new to a project with no tokens file", async () => {
    await withProject({ files: {}, tokensFile: "tokens.json" }, async cli => {
      const { code, text } = await cli("lint", "--json")
      expect(code).toBe(0)
      expect(JSON.parse(text)).toMatchObject({ findings: [], diagnostics: [] })
    })
  })
})
