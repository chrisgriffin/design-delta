/**
 * token-renames.test.js — a `var()` left behind by a renamed token names the
 * token it is now, from what the last `snapshot` recorded. Nothing is edited.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { findRenames, recordTokens } from "../src/core/token-renames.mjs"
import { runMain } from "./helpers/cli-capture.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  writeJsonUnder,
  writeUnder,
} from "./helpers/temp-dir.mjs"

const STATE = ".agents/design-delta/state.json"

const token = (id, value) => ({ id, $type: "color", value })
const renamesOf = (before, after) =>
  Object.fromEntries(findRenames(recordTokens({}, before), after))

describe("a token that left, beside one that came in with its value", () => {
  it("is paired by value, and only with a new token", () => {
    const kept = token("color.primary", "blue")
    expect(
      renamesOf(
        [kept, token("color.brand", "blue"), token("color.old", "red")],
        [kept, token("color.accent", "blue"), token("color.new", "green")],
      ),
    ).toEqual({ "color.brand": ["color.accent"], "color.old": [] })
  })

  it("goes to the id most like its own, or to each that is as like", () => {
    expect(
      renamesOf(
        [token("color.brand.text", "blue"), token("a.b", "red")],
        [
          token("border.focus", "blue"),
          token("color.accent.text", "blue"),
          token("a.b.base", "red"),
          token("y.b", "red"),
          token("a.z", "red"),
        ],
      ),
    ).toEqual({
      "color.brand.text": ["color.accent.text"],
      "a.b": ["a.b.base"],
    })
    expect(
      renamesOf(
        [token("a.b", "red")],
        [token("y.b", "red"), token("a.z", "red")],
      ),
    ).toEqual({ "a.b": ["a.z", "y.b"] })
  })

  it("is not paired when its type or a mode's value differs", () => {
    const themed = (id, dark) => ({
      ...token(id, "blue"),
      modeCssValues: { dark },
    })
    expect(renamesOf([themed("a", "navy")], [themed("b", "black")])).toEqual({
      a: [],
    })
  })

  it("is followed through a second rename, and forgotten once it is back", () => {
    const first = recordTokens(recordTokens({}, [token("a", "red")]), [
      token("b", "red"),
    ])
    expect(first.renamedTokens).toEqual({ a: ["b"] })
    expect(first.tokens).toEqual({ b: expect.any(String) })
    const second = recordTokens(first, [token("c", "red")])
    expect(second.renamedTokens).toEqual({ a: ["c"], b: ["c"] })
    expect(
      recordTokens(second, [token("a", "red"), token("c", "red")])
        .renamedTokens,
    ).toEqual({ b: ["c"] })
    expect(recordTokens(second, []).renamedTokens).toEqual({})
    // A pair in a state file somebody edited, naming a token never recorded.
    expect(findRenames({ renamedTokens: { a: ["x"] } }, [])).toEqual(
      new Map([["a", []]]),
    )
  })
})

describe("the commands", () => {
  let root
  afterEach(() => removeTempRoot(root))

  const color = $value => ({ $type: "color", $value })
  const type = fontSize => ({
    $type: "typography",
    $value: {
      fontFamily: "Inter",
      fontSize,
      fontWeight: 400,
      letterSpacing: "0px",
      lineHeight: 1.5,
    },
  })
  const run = (...argv) =>
    runMain([...argv, "--quiet", "--config", join(root, "design-delta.json")])
  const json = async (...argv) =>
    JSON.parse((await run(...argv, "--json")).stdout)
  const state = () => JSON.parse(readFileSync(join(root, STATE), "utf8"))
  const unresolved = async () =>
    (await json("audit", "--tokens")).findings
      .filter(({ ruleId }) => /^tokens\/var-/.test(ruleId))
      .map(({ message, data }) => ({ message, ...data }))

  const project = (tokens, css) => {
    root = makeTempRoot("dd-renames-", {
      "design-delta.json": { paths: { componentsDir: "ui" } },
      "tokens.json": tokens,
      "ui/card.css": css,
    })
  }

  it("names what to use in place of the old property", async () => {
    project(
      { color: { brand: color("#0000ff"), gone: color("#ff0000") } },
      ".a { color: var(--color-brand); fill: var(--color-gone, red);\n border-color: var(--color-typo); }",
    )
    const snapshot = await json("snapshot")
    expect(snapshot.counts.tokens).toBe(2)
    expect(state().lastRunByScope.tokens).toBe(state().lastRun)

    writeJsonUnder(root, "tokens.json", {
      color: { accent: color("#0000ff") },
    })
    const expected = {
      var: "--color-brand",
      formerToken: "color.brand",
      renamedTo: ["color.accent"],
      useInstead: ["--color-accent"],
      message:
        '"--color-brand" is used by a component but never declared, and no token in the contract accounts for it — the token "color.brand" it named is gone since the last `design-delta snapshot`, and "color.accent" came in with its value: use "--color-accent"',
    }
    const found = await unresolved()
    expect(found).toEqual([
      expected,
      expect.objectContaining({
        var: "--color-typo",
        message: expect.stringMatching(/accounts for it$/),
      }),
      {
        var: "--color-gone",
        formerToken: "color.gone",
        message: expect.stringMatching(
          /the fallback always renders — the token "color\.gone" it named is gone since the last `design-delta snapshot`, and no new token has its value$/,
        ),
      },
    ])

    // A later snapshot no longer has the old token, and still knows.
    await run("snapshot")
    expect(state().renamedTokens).toEqual({ "color.brand": ["color.accent"] })
    expect((await unresolved())[0]).toEqual(expected)
  })

  it("names every token it could be, and the part of one that has parts", async () => {
    project(
      { a: { b: color("#0000ff") }, body: type("14px") },
      ".a { color: var(--a-b); font-size: var(--body-font-size); margin: var(--body-gap) }",
    )
    await run("snapshot")
    writeJsonUnder(root, "tokens.json", {
      a: { z: color("#0000ff") },
      y: { b: color("#0000ff") },
      text: type("14px"),
    })
    const [either, part, unknown] = await unresolved()
    expect(either.useInstead).toEqual(["--a-z", "--y-b"])
    expect(either.message).toMatch(
      /2 tokens came in with its value: use "--a-z" or "--y-b"$/,
    )
    expect(part.useInstead).toEqual(["--text-font-size"])
    expect(unknown.formerToken).toBeUndefined()
  })

  it("records none for a project with no tokens file", async () => {
    root = makeTempRoot("dd-renames-", { "design-delta.json": {} })
    const { stdout, stderr } = await run("snapshot")
    expect(stdout).toBe(`wrote ${STATE} (0 entities, 0 skipped, 0 token(s))\n`)
    expect(stderr).toBe("")
    expect(state().tokens).toBeUndefined()
  })

  it("keeps what it knew when the tokens cannot be read", async () => {
    project({ color: { brand: color("#0000ff") } }, "")
    await run("snapshot")
    const { tokens } = state()
    writeUnder(root, "tokens.json", "{")
    const { code, stderr } = await run("snapshot")
    expect(code).toBe(0)
    expect(stderr).toMatch(/tokens not recorded — /)
    expect(state().tokens).toEqual(tokens)
  })
})
