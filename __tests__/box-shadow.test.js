/**
 * box-shadow.test.js — a contract binds a shadow to a token, and a hardcoded
 * one is reported, in the stylesheet and on the rendered page (ADR-007).
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { runRenderedCheck } from "../src/modules/rendered.mjs"

import { runMain } from "./helpers/cli-capture.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  writeJsonUnder,
} from "./helpers/temp-dir.mjs"

const LIFT = { boxShadow: { token: "lift" } }

let root
afterEach(() => {
  if (root) removeTempRoot(root)
  root = undefined
})

describe("in the stylesheet", () => {
  const run = (...args) =>
    runMain([...args, "--quiet", "--config", join(root, "design-delta.json")])

  it("is compared with its token in the stylesheet, and drafted from it", async () => {
    const write = css => ({
      "design-delta.json": {
        paths: { componentsDir: "components", contractsDir: "contracts" },
        conventions: { stylesSuffix: ".css" },
      },
      "tokens.json": {
        lift: {
          $type: "shadow",
          $value: {
            color: { colorSpace: "srgb", components: [0, 0, 0] },
            offsetX: { value: 0, unit: "px" },
            offsetY: { value: 1, unit: "px" },
            blur: { value: 2, unit: "px" },
            spread: { value: 0, unit: "px" },
          },
        },
      },
      "components/save.tsx":
        "export function Save() { return <button className='save' /> }\n",
      "components/save.css": `.save { box-shadow: ${css} }\n`,
    })
    root = makeTempRoot("dd-shadow-", write("var(--lift)"))
    expect((await run("scaffold", "Save")).code).toBe(0)
    const path = "contracts/save.contract.json"
    const drafted = JSON.parse(readFileSync(join(root, path), "utf8"))
    expect(drafted.styles.root.base).toEqual(LIFT)

    const shadows = async () =>
      JSON.parse(
        (await run("audit", "--styles", "--json")).stdout,
      ).findings.filter(({ data }) => data?.property === "boxShadow")
    expect(await shadows()).toEqual([])
    writeJsonUnder(
      root,
      "components/save.css",
      ".save { box-shadow: 0 1px 2px black }\n",
    )
    expect((await shadows()).map(({ ruleId }) => ruleId)).toEqual([
      "styles/raw-value",
    ])
  })
})

describe("on the rendered page", () => {
  const DRAWN = "rgb(0, 0, 0) 0px 1px 2px 0px"
  const shadow = (value, follows = []) => ({
    property: "box-shadow",
    value,
    set: true,
    follows,
  })
  const judge = (styles, base = LIFT) =>
    runRenderedCheck(
      [
        {
          id: "save",
          contract: { id: "save", ...(base && { styles: { root: { base } } }) },
        },
      ],
      [
        {
          id: "save",
          variables: ["--lift"],
          elements: [{ name: "root", styles }],
          states: [],
          interactions: [],
        },
      ],
      { rendered: { components: { save: { url: "/", elements: {} } } } },
    ).findings.map(({ message }) => message)

  it("passes when it follows its token, and is reported when it does not", () => {
    expect(judge([shadow(DRAWN, ["--lift"])])).toEqual([])
    expect(judge([shadow(DRAWN)])).toEqual([
      `"root" declares the token "lift" for "boxShadow", but the page shows a hardcoded ${DRAWN}: no custom property moves it`,
    ])
  })

  it("is not blamed on the page when an earlier version never read it", () => {
    expect(judge([])).toEqual([
      '"root" declares the token "lift" for "boxShadow", which was not checked on the page: an earlier version read the page — run `design-delta observe`',
    ])
  })

  it.each([
    ["none", null],
    ["rgb(0, 0, 0) 0px 1px 2px 0px", "rgb(0, 0, 0) 0px 1px 2px 0px"],
    [
      "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 1px 2px 0px",
      null,
    ],
    ["rgb(1, 1, 1) 0px 0px 0px 0px", null],
    ["oklch(0 0 0 / 0) 0px 1px 2px 0px", null],
    [
      "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0.1) 0px 1px 2px 0px",
      "rgba(0, 0, 0, 0.1) 0px 1px 2px 0px",
    ],
  ])("shows of the shadow %s only what is drawn", (value, shown) => {
    expect(judge([shadow(value)], null)).toEqual(
      shown
        ? [
            `"root" shows a hardcoded ${shown} for "boxShadow", which the contract does not declare`,
          ]
        : [],
    )
  })
})
