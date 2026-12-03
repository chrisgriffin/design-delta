/**
 * tiers-plural.test.js — #96: a tier name matches with or without one
 * trailing `s`, in both directions, so a project that lists its tiers in the plural still
 * gets a tier for a token named, or kept in a folder named, in the singular.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { run } from "../src/cli/main.mjs"
import { componentTierIndex, tierIndexOf } from "../src/core/tiers.mjs"

const PLURAL = ["primitives", "semantics", "components"]
const SINGULAR = ["primitive", "semantic", "component"]
const COLOR = { $type: "color", $value: "#111111" }

const where = source => ({ source, tokensFile: "tokens" })

describe("#96 a tier name matches its singular and its plural", () => {
  it.each([
    ["primitive.color.x", 0],
    ["semantic.color.x", 1],
    ["component.card.bg", 2],
    ["semantic/dark.color.x", 1],
  ])("plural tiers: the singular id %s → %j", (id, expected) => {
    expect(tierIndexOf(id, PLURAL)).toBe(expected)
  })

  it.each([
    ["tokens/primitive/color.json", 0],
    ["tokens/semantic/color.json", 1],
    ["tokens/component/card.json", 2],
  ])(
    "plural tiers: a token under the singular folder %s → %j",
    (source, expected) => {
      expect(tierIndexOf("a.b", PLURAL, where(source))).toBe(expected)
    },
  )

  it.each([
    ["primitives.color.x", 0],
    ["semantics.color.x", 1],
    ["components.card.bg", 2],
  ])("singular tiers: the plural id %s → %j", (id, expected) => {
    expect(tierIndexOf(id, SINGULAR)).toBe(expected)
  })

  it("names the same component tier in either form", () => {
    expect(componentTierIndex(PLURAL)).toBe(2)
    expect(componentTierIndex(SINGULAR)).toBe(2)
  })

  it.each([
    ["aliases.a", ["base", "alias", "component"]],
    ["alias.a", ["bases", "aliases", "components"]],
    ["categories.a", ["category"]],
    ["classes.a", ["class"]],
  ])("matches only one trailing s: %s in %j → null", (id, tiers) => {
    expect(tierIndexOf(id, tiers)).toBeNull()
  })

  it("matches only one trailing s by folder too", () => {
    const tiers = ["base", "alias", "component"]
    expect(tierIndexOf("a.b", tiers, where("tokens/aliases/x.json"))).toBeNull()
  })

  it("keeps an exact name ahead of a singular or plural one", () => {
    expect(tierIndexOf("brand.a", ["brand", "brands"])).toBe(0)
    expect(tierIndexOf("brands.a", ["brand", "brands"])).toBe(1)
    expect(tierIndexOf("brand.a", ["brands", "brand"])).toBe(1)
    expect(tierIndexOf("brands.a", ["brands", "brand"])).toBe(0)
  })

  it("leaves a name that is neither form of a tier in no tier", () => {
    expect(tierIndexOf("compo.card.bg", PLURAL)).toBeNull()
    expect(tierIndexOf("color.component", PLURAL)).toBeNull()
  })

  it("reports an unused singular-named component token as an error when lint.tiers is plural", async () => {
    const root = mkdtempSync(join(tmpdir(), "tiers-plural-"))
    const write = (path, content) => {
      mkdirSync(dirname(join(root, path)), { recursive: true })
      writeFileSync(join(root, path), content)
    }
    write(
      "tokens/tokens.json",
      JSON.stringify({
        component: { card: { bg: COLOR } },
        semantic: { used: COLOR },
      }),
    )
    write("ui/card/card.module.css", ".card { color: var(--semantic-used); }")
    write("ui/card/card.tsx", "export function Card() { return null }\n")
    write(
      "design-delta.json",
      JSON.stringify({
        lint: { tiers: PLURAL },
        paths: {
          tokensFile: "tokens/tokens.json",
          componentsDir: "ui",
          contractsDir: "contracts",
          styleRoots: ["ui"],
        },
      }),
    )
    const cwd = process.cwd()
    process.chdir(root)
    try {
      const out = []
      await run(
        ["audit", "--tokens", "--json", "--config", "design-delta.json"],
        { stdout: { write: c => out.push(c) }, stderr: { write: () => {} } },
      )
      const found = JSON.parse(out.join(""))
        .findings.filter(f => f.data?.token === "component.card.bg")
        .map(f => `${f.ruleId} ${f.severity}`)
      expect(found).toEqual(["tokens/component-token-unreferenced error"])
    } finally {
      process.chdir(cwd)
      rmSync(root, { recursive: true, force: true })
    }
  })
})
