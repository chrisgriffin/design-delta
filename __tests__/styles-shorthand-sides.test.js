/**
 * styles-shorthand-sides.test.js — issue #293: a `padding`, `margin` or `gap`
 * shorthand whose every part is a whole `var()` is compared side by side
 * with the contract, each side against the token CSS's own part order puts
 * on it. A shorthand with any other part stays uncompared.
 *
 * Declarations are built through the census's own classifier, so each case
 * reads as the CSS a stylesheet would actually contain.
 */

import { runStylesCheck } from "../src/modules/styles.mjs"
import { classifyDeclarationValue } from "../src/sources/styles.mjs"

const PREFIX = "--acme-"
const config = { conventions: { cssVarPrefix: PREFIX } }
const v = name => `var(--acme-${name})`
const t = name => ({ token: `acme.${name}` })

function audit(base, declarations) {
  const contracts = [
    {
      id: "button",
      file: "button.contract.json",
      contract: {
        id: "button",
        title: "button",
        sources: { code: { styles: "button.css" } },
        anatomy: { root: { type: "container" } },
        styles: { root: { base } },
      },
    },
  ]
  const census = {
    files: [
      {
        file: "button.css",
        selectors: [
          {
            selector: ".button",
            parent: null,
            declarations: Object.entries(declarations).map(
              ([property, value]) => ({
                property,
                ...classifyDeclarationValue(value),
              }),
            ),
          },
        ],
      },
    ],
  }
  return runStylesCheck(contracts, census, config).map(f => ({
    ruleId: f.ruleId,
    property: f.data?.property,
    slots: f.data?.slots ?? f.data?.mismatches.map(m => m.slot),
  }))
}

const mismatch = (property, slots) => [
  { ruleId: "styles/token-mismatch", property, slots },
]

describe("#293 a padding shorthand of var() tokens is compared side by side", () => {
  const contract = {
    padding: { block: t("inset.sm"), inline: t("inset.md") },
  }

  it("#293 the issue's swap reports a mismatch on every side whose token moved", () => {
    expect(
      audit(contract, { padding: `${v("inset-lg")} ${v("inset-xs")}` }),
    ).toEqual(
      mismatch("padding", [
        "blockStart",
        "blockEnd",
        "inlineStart",
        "inlineEnd",
      ]),
    )
  })

  it("#293 each moved side names the token CSS put on it", () => {
    const [finding] = runStylesCheck(
      [
        {
          id: "button",
          file: "button.contract.json",
          contract: {
            id: "button",
            title: "button",
            sources: { code: { styles: "button.css" } },
            anatomy: { root: { type: "container" } },
            styles: { root: { base: contract } },
          },
        },
      ],
      {
        files: [
          {
            file: "button.css",
            selectors: [
              {
                selector: ".button",
                parent: null,
                declarations: [
                  {
                    property: "padding",
                    ...classifyDeclarationValue(
                      `${v("inset-lg")} ${v("inset-xs")}`,
                    ),
                  },
                ],
              },
            ],
          },
        ],
      },
      config,
    )
    expect(
      finding.data.mismatches.map(({ slot, expectedVar, foundVar }) => [
        slot,
        expectedVar,
        foundVar,
      ]),
    ).toEqual([
      ["blockStart", "--acme-inset-sm", "--acme-inset-lg"],
      ["blockEnd", "--acme-inset-sm", "--acme-inset-lg"],
      ["inlineStart", "--acme-inset-md", "--acme-inset-xs"],
      ["inlineEnd", "--acme-inset-md", "--acme-inset-xs"],
    ])
  })

  it("#293 the matching shorthand is silent", () => {
    expect(
      audit(contract, { padding: `${v("inset-sm")} ${v("inset-md")}` }),
    ).toEqual([])
  })

  it("#293 a side that kept its token raises nothing; only the moved one is reported", () => {
    expect(
      audit(contract, { padding: `${v("inset-sm")} ${v("inset-xs")}` }),
    ).toEqual(mismatch("padding", ["inlineStart", "inlineEnd"]))
  })

  it("#293 three parts: top, left and right, bottom", () => {
    const three = {
      padding: {
        blockStart: t("a"),
        inline: t("b"),
        blockEnd: t("c"),
      },
    }
    expect(audit(three, { padding: `${v("a")} ${v("b")} ${v("c")}` })).toEqual(
      [],
    )
    expect(audit(three, { padding: `${v("a")} ${v("b")} ${v("x")}` })).toEqual(
      mismatch("padding", ["blockEnd"]),
    )
  })

  it("#293 four parts: top, right, bottom, left", () => {
    const four = {
      padding: {
        blockStart: t("a"),
        inlineEnd: t("b"),
        blockEnd: t("c"),
        inlineStart: t("d"),
      },
    }
    const css = `${v("a")} ${v("b")} ${v("c")} ${v("d")}`
    expect(audit(four, { padding: css })).toEqual([])
    expect(
      audit(four, { padding: `${v("a")} ${v("x")} ${v("c")} ${v("d")}` }),
    ).toEqual(mismatch("padding", ["inlineEnd"]))
  })

  it("#293 a longhand still wins over the shorthand for its own side", () => {
    expect(
      audit(contract, {
        padding: `${v("inset-sm")} ${v("inset-xs")}`,
        "padding-left": v("inset-md"),
        "padding-right": v("inset-md"),
      }),
    ).toEqual([])
  })

  it("#293 a shorthand the contract declares nothing for is binding-unexpected on every side", () => {
    expect(audit({}, { padding: `${v("a")} ${v("b")}` })).toEqual([
      {
        ruleId: "styles/binding-unexpected",
        property: "padding",
        slots: ["blockStart", "blockEnd", "inlineStart", "inlineEnd"],
      },
    ])
  })
})

describe("#293 margin and gap take the same reading", () => {
  it("#293 margin: the moved side is reported", () => {
    const contract = { margin: { block: t("a"), inline: t("b") } }
    expect(audit(contract, { margin: `${v("a")} ${v("b")}` })).toEqual([])
    expect(audit(contract, { margin: `${v("x")} ${v("b")}` })).toEqual(
      mismatch("margin", ["blockStart", "blockEnd"]),
    )
  })

  it("#293 gap: row, then column", () => {
    const contract = { gap: { row: t("a"), column: t("b") } }
    expect(audit(contract, { gap: `${v("a")} ${v("b")}` })).toEqual([])
    expect(audit(contract, { gap: `${v("b")} ${v("a")}` })).toEqual(
      mismatch("gap", ["row", "column"]),
    )
  })
})

describe("#293 a shorthand with any part that is not a whole var() stays silent", () => {
  const contract = { padding: { block: t("a"), inline: t("b") } }

  it.each([
    ["a literal", `${v("x")} 4px`],
    ["calc()", `calc(${v("x")} * 2) ${v("y")}`],
    ["a fallback", `var(--acme-x, 4px) ${v("y")}`],
    ["a keyword", `${v("x")} auto`],
  ])("#293 %s", (_, value) => {
    expect(audit(contract, { padding: value })).toEqual([])
  })

  it("#293 an axis shorthand stays out of scope", () => {
    expect(
      audit(
        { padding: { block: t("a") } },
        { "padding-block": `${v("x")} ${v("y")}` },
      ),
    ).toEqual([])
  })
})

describe("#293 the census lists a value's whole var() parts in order", () => {
  it.each([
    ["var(--b) var(--a)", ["--b", "--a"]],
    ["var( --a )   var(--b)", ["--a", "--b"]],
    ["var(--a) var(--b) var(--c) var(--d)", ["--a", "--b", "--c", "--d"]],
  ])("#293 %s", (value, parts) => {
    expect(classifyDeclarationValue(value).parts).toEqual(parts)
  })

  it.each([
    "var(--a) 4px",
    "var(--a, 4px) var(--b)",
    "var(--a)var(--b)",
    "calc(var(--a) * 2) var(--b)",
    "1px solid var(--a)",
  ])("#293 %s has no parts", value => {
    const decl = classifyDeclarationValue(value)
    expect(decl.kind).toBe("compound")
    expect(decl).not.toHaveProperty("parts")
  })
})
