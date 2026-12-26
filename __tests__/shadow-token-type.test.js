/**
 * shadow-token-type.test.js — issue #287: a `box-shadow` that names a color
 * token is reported wherever the stylesheet sets it, and so is a contract
 * that binds `boxShadow` to one. A browser drops the declaration, so the
 * shadow is never drawn (ADR-007: a shadow token is a complete shadow).
 */

import { runShadowTokenTypeCheck } from "../src/modules/styles.mjs"
import { runMain } from "./helpers/cli-capture.mjs"
import { makeTempRoot, removeTempRoot } from "./helpers/temp-dir.mjs"

const RULE = "styles/shadow-token-type"

const color = { colorSpace: "srgb", components: [0.9, 0.88, 0.84] }
const TOKENS = {
  elevation: {
    1: { $type: "color", $value: color },
    2: {
      $type: "shadow",
      $value: {
        color,
        offsetX: { value: 0, unit: "px" },
        offsetY: { value: 1, unit: "px" },
        blur: { value: 2, unit: "px" },
        spread: { value: 0, unit: "px" },
      },
    },
    3: { $type: "string", $value: "0 1px 2px #e6e0d6" },
  },
}

const contract = (id, base) => ({
  schemaVersion: 1,
  id,
  title: id[0].toUpperCase() + id.slice(1),
  sources: {
    code: { path: `components/${id}.tsx`, styles: `styles/${id}.css` },
  },
  props: {},
  anatomy: { root: { type: "container" } },
  styles: { root: { base } },
})

const undeclared = { padding: { all: "raw(0)" } }

let root
afterEach(() => {
  if (root) removeTempRoot(root)
  root = undefined
})

const project = components => {
  const files = {
    "design-delta.json": {
      paths: { contractsDir: "components", tokensFile: "tokens.json" },
    },
    "tokens.json": TOKENS,
    "styles/tokens.css": `:root {
  --elevation-1: #e6e0d6;
  --elevation-2: 0 1px 2px #e6e0d6;
  --elevation-3: 0 1px 2px #e6e0d6;
}
`,
  }
  for (const [id, { base, css }] of Object.entries(components)) {
    files[`components/${id}.contract.json`] = contract(id, base)
    files[`styles/${id}.css`] = css
    files[`components/${id}.tsx`] =
      `import "../styles/${id}.css"\nexport function C() { return <div className="root" /> }\n`
  }
  root = makeTempRoot("dd-shadow-", files)
}

const findings = async () => {
  const { stdout } = await runMain([
    "audit",
    "--json",
    "--quiet",
    "--config",
    `${root}/design-delta.json`,
  ])
  return JSON.parse(stdout).findings.filter(f => f.ruleId === RULE)
}

describe("a box-shadow that names a color token (issue #287)", () => {
  it("is reported in every component that sets it, declared or not", async () => {
    project({
      undeclared: {
        base: undeclared,
        css: ".root { box-shadow: var(--elevation-1); }\n",
      },
      declared: {
        base: { boxShadow: { token: "elevation.1" } },
        css: ".root { box-shadow: var(--elevation-1); }\n",
      },
      nested: {
        base: undeclared,
        css: ".root img { box-shadow: var(--elevation-1); }\n",
      },
    })
    const code = (await findings()).filter(f => f.side === "code")
    expect(code.map(f => f.entity).sort()).toEqual([
      "declared",
      "nested",
      "undeclared",
    ])
    for (const finding of code) {
      expect(finding.message).toContain('"elevation.1"')
      expect(finding.message).toContain("is a color")
    }
    expect(code.find(f => f.entity === "nested").message).toContain(".root img")
  })

  it("is reported in a contract that binds boxShadow to a color token", async () => {
    project({
      declared: {
        base: { boxShadow: { token: "elevation.1" } },
        css: ".root { box-shadow: var(--elevation-2); }\n",
      },
    })
    const spec = (await findings()).filter(f => f.side === "spec")
    expect(spec).toEqual([
      expect.objectContaining({
        entity: "declared",
        data: expect.objectContaining({
          element: "root",
          token: "elevation.1",
          $type: "color",
        }),
      }),
    ])
    expect(spec[0].message).toContain("is a color")
  })

  it("is not reported for a shadow token or a string token holding a whole shadow", async () => {
    project({
      shadow: {
        base: { boxShadow: { token: "elevation.2" } },
        css: ".root { box-shadow: var(--elevation-2); }\n.root img { box-shadow: var(--elevation-2); }\n",
      },
      string: {
        base: { boxShadow: { token: "elevation.3" } },
        css: ".root { box-shadow: var(--elevation-3); }\n",
      },
      part: {
        base: undeclared,
        css: ".root { box-shadow: 0 1px 2px var(--elevation-1); }\n",
      },
    })
    expect(await findings()).toEqual([])
  })
})

describe("runShadowTokenTypeCheck (issue #287)", () => {
  const tokens = [
    { id: "set/light.shade", $type: "color" },
    { id: "set/dark.shade", $type: "color" },
    { id: "depth", $type: "shadow" },
  ]
  const check = contracts =>
    runShadowTokenTypeCheck(
      contracts,
      { files: [{ file: "a.css", selectors: [] }] },
      { tokens },
    )

  it("reads every variant's boxShadow, once per token, by its id without a mode", () => {
    const findings = check([
      {
        id: "card",
        contract: {
          sources: { code: { path: "card.tsx", styles: "a.css" } },
          styles: {
            root: {
              base: { boxShadow: { token: "set.shade" } },
              variants: [
                { when: { raised: true }, boxShadow: { token: "set.shade" } },
                { when: { flat: true } },
                { when: { deep: true }, boxShadow: { token: "depth" } },
              ],
            },
            icon: { base: {} },
            label: { variants: [{ when: { raised: true } }] },
          },
        },
      },
      { id: "bare", contract: { sources: { code: { path: "bare.tsx" } } } },
      { id: "loose", contract: {} },
    ])
    expect(findings.map(f => [f.side, f.entity, f.data.token])).toEqual([
      ["spec", "card", "set.shade"],
    ])
  })
})
