/**
 * variant-box-shadow.test.js — a style variant declares the shadow it draws,
 * or that it draws none, and both checks read it (issue #306).
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { runRenderedCheck } from "../src/modules/rendered.mjs"

import { runMain } from "./helpers/cli-capture.mjs"
import { SHADOW_LENGTHS } from "./helpers/shadow-lengths.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  writeJsonUnder,
} from "./helpers/temp-dir.mjs"

const LIFT = { token: "lift" }
const NONE = "raw(none)"
const RAISED = { when: { look: "raised" }, boxShadow: LIFT }

const contractWith = variants => ({
  schemaVersion: 1,
  id: "save",
  title: "Save",
  sources: {
    code: { path: "components/save.tsx", styles: "components/save.css" },
  },
  props: {
    look: { type: "enum", values: ["raised", "flat"], required: false },
  },
  anatomy: { root: { type: "container", element: "p", codeClass: "save" } },
  styles: { root: { base: { boxShadow: LIFT }, variants } },
})

describe("in the stylesheet (#306)", () => {
  let root
  afterEach(() => {
    if (root) removeTempRoot(root)
    root = undefined
  })

  const shadow = {
    $type: "shadow",
    $value: {
      color: { colorSpace: "srgb", components: [0, 0, 0] },
      ...SHADOW_LENGTHS,
    },
  }
  const project = css => {
    root = makeTempRoot("dd-variant-shadow-", {
      "design-delta.json": {
        paths: { componentsDir: "components", contractsDir: "contracts" },
        conventions: { stylesSuffix: ".css" },
      },
      "tokens.json": { lift: shadow, drop: shadow },
      "components/save.tsx": `export function Save({ look }: { look?: "raised" | "flat" }) {
  return <p className="save" data-look={look} />
}
`,
      "components/save.css": `.save { box-shadow: var(--lift); ${css} }\n`,
    })
  }
  const run = (...args) =>
    runMain([...args, "--quiet", "--config", join(root, "design-delta.json")])

  const contractPath = "contracts/save.contract.json"

  it.each([
    ["its token", LIFT, "var(--lift)", []],
    ["another token", LIFT, "var(--drop)", ["styles/token-mismatch"]],
    ["a hardcoded shadow", LIFT, "0 1px 2px red", ["styles/raw-value"]],
    ["no shadow, bound to a token", LIFT, "none", ["styles/raw-value"]],
    ["no shadow, declared so", NONE, "none", []],
  ])("%s", async (_, boxShadow, css, expected) => {
    project(`&[data-look="raised"] { box-shadow: ${css} }`)
    writeJsonUnder(
      root,
      contractPath,
      contractWith([{ when: { look: "raised" }, boxShadow }]),
    )
    expect((await run("contracts")).code).toBe(0)
    const { stdout } = await run("audit", "--styles", "--json")
    expect(JSON.parse(stdout).findings.map(({ ruleId }) => ruleId)).toEqual(
      expected,
    )
  })

  it("is drafted by scaffold in a contract that loads", async () => {
    project(`&[data-look="raised"] { box-shadow: var(--drop) }
      &[data-look="flat"] { box-shadow: none }`)
    expect((await run("scaffold", "Save")).code).toBe(0)
    const drafted = JSON.parse(readFileSync(join(root, contractPath), "utf8"))
    expect(drafted.styles.root.variants).toEqual([
      { when: { look: "raised" }, boxShadow: { token: "drop" } },
      { when: { look: "flat" }, boxShadow: NONE },
    ])
    expect((await run("contracts")).code).toBe(0)
  })
})

describe("on the rendered page (#306)", () => {
  const DRAWN = "rgb(0, 0, 0) 0px 1px 2px 0px"

  // The messages for a page that renders `look`, whose shadow is `value`.
  const judge = (variants, look, value, follows = []) =>
    runRenderedCheck(
      [{ id: "save", contract: contractWith(variants) }],
      [
        {
          id: "save",
          variables: ["--lift", "--drop"],
          elements: [
            {
              name: "root",
              styles: [{ property: "box-shadow", value, set: true, follows }],
            },
          ],
          states: [],
          interactions: [],
        },
      ],
      {
        rendered: {
          components: { save: { url: "/", elements: {}, props: { look } } },
        },
      },
    ).findings.map(({ ruleId }) => ruleId)

  const DROPPED = { when: { look: "raised" }, boxShadow: { token: "drop" } }
  const FLAT = { when: { look: "flat" }, boxShadow: NONE }

  it("holds the page to the variant it renders, and to the base otherwise", () => {
    const variants = [DROPPED, FLAT]
    expect(judge(variants, "raised", DRAWN, ["--drop"])).toEqual([])
    expect(judge(variants, "raised", DRAWN, ["--lift"])).toEqual([
      "styles/rendered-token-mismatch",
    ])
    expect(judge(variants, "raised", DRAWN)).toEqual([
      "styles/rendered-raw-value",
    ])
    expect(judge([RAISED], "flat", DRAWN, ["--lift"])).toEqual([])
  })

  it("takes a declared `none` for one, where the base's token would not be", () => {
    expect(judge([FLAT], "flat", "none")).toEqual([])
    expect(judge([], "flat", "none")).toEqual(["styles/rendered-raw-value"])
  })
})
