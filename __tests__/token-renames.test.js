/**
 * token-renames.test.js — a `var()` left behind by a renamed token names the
 * token it is now, from what the last `snapshot` recorded. Nothing is edited.
 */

import { readFileSync, rmSync } from "node:fs"
import { join } from "node:path"

import { findRenames, recordTokens } from "../src/core/token-renames.mjs"
import { runTokensCheck } from "../src/modules/tokens.mjs"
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

describe("a token the census excluded this run", () => {
  it("is neither gone nor an arrival, and keeps what was recorded", () => {
    const first = recordTokens({}, [
      token("color.focus", "blue"),
      token("color.ring", "blue"),
    ])
    const second = recordTokens(first, [token("color.ring", "blue")], {
      excluded: ["color.focus"],
    })
    expect(second.tokens).toEqual(first.tokens)
    expect(second.renamedTokens).toEqual({})
    // Its alias fixed and color.ring deleted: color.focus never left, so it
    // is no successor.
    expect(
      Object.fromEntries(findRenames(second, [token("color.focus", "blue")])),
    ).toEqual({ "color.ring": [] })
    expect(
      findRenames(first, [token("color.ring", "blue")], ["color.focus"]),
    ).toEqual(new Map())
  })
})

describe("the note on a var nothing declares", () => {
  const unresolved = (names, renames, tokens = [], parts) =>
    runTokensCheck(
      { tokens },
      {
        vars: names.map(name => ({
          name,
          declarations: [],
          usages: [{ fallback: null }],
        })),
      },
      {},
      undefined,
      {},
      new Map(Object.entries(renames)),
      parts,
    )
      .filter(({ ruleId }) => ruleId === "tokens/var-unresolved")
      .map(({ message, data }) => ({ message, ...data }))

  it("answers for every mode of one gone token, and names every new one", () => {
    const [found] = unresolved(
      ["--system-color-brand"],
      {
        "system/dark.color.brand": [],
        "system/light.color.brand": ["system/light.color.accent"],
      },
      [token("system/light.color.accent", "blue")],
    )
    expect(found).toMatchObject({
      formerTokens: ["system/dark.color.brand", "system/light.color.brand"],
      renamedTo: ["system/light.color.accent"],
      useInstead: ["--system-color-accent"],
    })
    expect(found.message).toMatch(
      /the tokens "system\/dark\.color\.brand" and "system\/light\.color\.brand" it named are gone since the last `design-delta snapshot`, and "system\/light\.color\.accent" came in with their value: use "--system-color-accent"$/,
    )

    const [several] = unresolved(
      ["--set-old"],
      {
        "set/dark.old": ["set/dark.a", "set/dark.b"],
        "set/light.old": ["set/light.a"],
      },
      ["set/dark.a", "set/light.a", "set/dark.b"].map(id => token(id, "x")),
    )
    expect(several.useInstead).toEqual(["--set-a", "--set-b"])
    expect(several.message).toMatch(
      /"set\/dark\.a", "set\/dark\.b" and "set\/light\.a" came in with their value: use "--set-a" or "--set-b"$/,
    )
  })

  it("says when no new token has the value of any of its modes", () => {
    const [found] = unresolved(["--set-gone"], {
      "set/dark.gone": [],
      "set/light.gone": [],
    })
    expect(found.formerTokens).toEqual(["set/dark.gone", "set/light.gone"])
    expect(found.message).toMatch(
      /the tokens "set\/dark\.gone" and "set\/light\.gone" it named are gone since the last `design-delta snapshot`, and no new token has their value$/,
    )
  })

  it("names a part of a gone composite as gone, and only a part it had", () => {
    const found = unresolved(
      ["--body", "--body-font-size", "--body-gap"],
      { body: [] },
      [],
      { body: ["font-family", "font-size"] },
    )
    expect(
      found.map(({ var: name, formerTokens }) => [name, formerTokens]),
    ).toEqual([
      ["--body", ["body"]],
      ["--body-font-size", ["body"]],
      ["--body-gap", undefined],
    ])
    expect(found[1].message).toMatch(
      /the token "body" it named is gone since the last `design-delta snapshot`, and no new token has its value$/,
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
    const advice =
      ' — the token "color.brand" it named is gone since the last `design-delta snapshot`, and "color.accent" came in with its value: use "--color-accent"'
    const expected = {
      var: "--color-brand",
      formerTokens: ["color.brand"],
      renamedTo: ["color.accent"],
      useInstead: ["--color-accent"],
      advice,
      message: `"--color-brand" is used by a component but never declared, and no token in the contract accounts for it${advice}`,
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
        formerTokens: ["color.gone"],
        advice: expect.stringMatching(/^ — the token "color\.gone"/),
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
      /"a\.z" and "y\.b" came in with its value: use "--a-z" or "--y-b"$/,
    )
    expect(part.useInstead).toEqual(["--text-font-size"])
    expect(unknown.formerTokens).toBeUndefined()
  })

  it("records none for a project with no tokens file", async () => {
    root = makeTempRoot("dd-renames-", { "design-delta.json": {} })
    const { stdout, stderr } = await run("snapshot")
    expect(stdout).toBe(`wrote ${STATE} (0 entities, 0 skipped, 0 token(s))\n`)
    expect(stderr).toBe("")
    expect(state().tokens).toBeUndefined()
  })

  it("records a composite's parts, and names one as gone with no successor", async () => {
    project({ body: type("14px") }, ".a { font-size: var(--body-font-size) }")
    await run("snapshot")
    expect(state().tokenParts).toEqual({
      body: [
        "font-family",
        "font-size",
        "font-weight",
        "letter-spacing",
        "line-height",
      ],
    })
    writeJsonUnder(root, "tokens.json", { other: color("#0000ff") })
    const [part] = await unresolved()
    expect(part).toMatchObject({
      var: "--body-font-size",
      formerTokens: ["body"],
    })
  })

  it("records none once the tokens file is gone", async () => {
    project({ color: { brand: color("#0000ff") } }, "")
    await run("snapshot")
    expect(Object.keys(state().tokens)).toEqual(["color.brand"])
    rmSync(join(root, "tokens.json"))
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
