/**
 * cov-modules-components-edges.test.js — `src/modules/components.mjs` fed the
 * thin inputs a caller can hand it: absent censuses and lists, enum props with
 * no values, numbers already on the design side, one-sided enum drift, an
 * optional contract prop that code requires, and the variant-combination
 * check's silent and many-combination paths.
 */

import {
  runComponentsCheck,
  runBindingFilesCheck,
} from "../src/modules/components.mjs"

const DESIGN_KEY = "lib:1:1"

function codeContract(id, props) {
  return {
    id,
    file: `${id}.contract.json`,
    contract: { id, title: id, sources: { code: { path: `${id}.ts` } }, props },
  }
}

function designContract(id, props, extra = {}) {
  return {
    id,
    file: `${id}.contract.json`,
    designMatchKey: DESIGN_KEY,
    contract: {
      id,
      title: id,
      sources: { design: { key: DESIGN_KEY } },
      props,
      ...extra,
    },
  }
}

function designCensus(entry) {
  return { entries: [{ matchKey: DESIGN_KEY, name: "Widget", ...entry }] }
}

function runDesign(contracts, entry) {
  return runComponentsCheck(
    contracts,
    { components: [] },
    {},
    undefined,
    designCensus(entry),
  )
}

describe("runComponentsCheck — absent inputs", () => {
  it("treats an absent contract list and code census as empty", () => {
    expect(runComponentsCheck(undefined, undefined)).toEqual([])
  })

  it("treats a usage census with no usages as nothing used", () => {
    const findings = runComponentsCheck(
      [codeContract("chip", {})],
      { components: [{ file: "chip.ts", props: [] }] },
      {},
      {},
    )
    expect(findings.map(f => f.ruleId)).toEqual(["components/unused-component"])
  })

  it("treats a design census with no entries as nothing to match", () => {
    const findings = runComponentsCheck(
      [designContract("chip", {})],
      { components: [] },
      {},
      undefined,
      {},
    )
    expect(findings.map(f => [f.ruleId, f.entity])).toEqual([
      ["coverage/design-missing", "chip"],
    ])
  })
})

describe("runComponentsCheck — code-side enum and optionality edges", () => {
  it("compares an enum with no values on either side as agreeing", () => {
    const findings = runComponentsCheck(
      [codeContract("chip", { size: { type: "enum", required: true } })],
      {
        components: [
          {
            file: "chip.ts",
            props: [{ name: "size", type: "enum", required: true }],
          },
        ],
      },
    )
    expect(findings).toEqual([])
  })

  it('reports values code adds when it removes none, keeping 1 and "1" apart', () => {
    const findings = runComponentsCheck(
      [
        codeContract("chip", {
          size: { type: "enum", values: ["sm"], required: true },
        }),
      ],
      {
        components: [
          {
            file: "chip.ts",
            props: [
              {
                name: "size",
                type: "enum",
                values: ["sm", 1, "1"],
                required: true,
              },
            ],
          },
        ],
      },
    )
    expect(findings).toHaveLength(1)
    expect(findings[0].ruleId).toBe("components/enum-values-mismatch")
    expect(findings[0].data.added).toEqual([1, "1"])
    expect(findings[0].data.removed).toEqual([])
    expect(findings[0].message).toContain('code adds 1, "1"')
    expect(findings[0].message).not.toContain("that code does not")
  })

  it("words an optional contract prop that code requires", () => {
    const findings = runComponentsCheck(
      [codeContract("chip", { label: { type: "string", required: false } })],
      {
        components: [
          {
            file: "chip.ts",
            props: [{ name: "label", type: "string", required: true }],
          },
        ],
      },
    )
    expect(findings.map(f => f.ruleId)).toEqual([
      "components/prop-optionality-mismatch",
    ])
    expect(findings[0].message).toContain(
      "is optional in the contract but required in code",
    )
  })
})

describe("runComponentsCheck — design-side enum edges", () => {
  it("compares an enum with no values on either side as agreeing", () => {
    const findings = runDesign(
      [designContract("chip", { size: { type: "enum", required: true } })],
      { props: [{ name: "size", type: "enum" }] },
    )
    expect(findings).toEqual([])
  })

  it("leaves a design value that is already a number as it is", () => {
    const findings = runDesign(
      [
        designContract("grid", {
          cols: { type: "enum", values: [2, 3], required: true },
        }),
      ],
      { props: [{ name: "cols", type: "enum", values: [2, 3, 4] }] },
    )
    expect(findings).toHaveLength(1)
    expect(findings[0].data.added).toEqual([4])
    expect(findings[0].data.removed).toEqual([])
    expect(findings[0].message).toContain("design adds 4")
    expect(findings[0].message).not.toContain("that design does not")
  })
})

describe("runComponentsCheck — variant combinations edges", () => {
  const sizeProps = {
    size: { type: "enum", values: ["sm", "lg"], required: false },
  }
  const sizeDesign = [{ name: "size", type: "enum", values: ["sm", "lg"] }]

  it("stays silent when the design publishes an empty combination list", () => {
    const findings = runDesign(
      [
        designContract("chip", sizeProps, {
          invalidVariantCombinations: [{ size: "lg" }],
        }),
      ],
      { props: sizeDesign, variantCombinations: [] },
    )
    expect(findings).toEqual([])
  })

  it("stays silent when no compared enum prop has values", () => {
    const findings = runDesign(
      [
        designContract(
          "chip",
          { size: { type: "enum", values: [], required: false } },
          { invalidVariantCombinations: [{ size: "lg" }] },
        ),
      ],
      {
        props: [{ name: "size", type: "enum", values: [] }],
        variantCombinations: [{ size: "lg" }],
      },
    )
    expect(findings).toEqual([])
  })

  it("stays silent when a published combination is not an object", () => {
    const findings = runDesign(
      [
        designContract("chip", sizeProps, {
          invalidVariantCombinations: [{ size: "lg" }],
        }),
      ],
      { props: sizeDesign, variantCombinations: [{ size: "lg" }, null] },
    )
    expect(findings).toEqual([])
  })

  it("ignores an empty forbidden entry, which forbids nothing", () => {
    const findings = runDesign(
      [designContract("chip", sizeProps, { invalidVariantCombinations: [{}] })],
      { props: sizeDesign, variantCombinations: [{ size: "sm" }] },
    )
    expect(findings.map(f => f.ruleId)).toEqual([
      "components/variant-combinations-mismatch",
    ])
    expect(findings[0].data).toEqual({ invalid: [], missing: [{ size: "lg" }] })
  })

  it("lists five combinations and counts the rest", () => {
    const props = {
      a: { type: "enum", values: ["1", "2", "3"], required: false },
      b: { type: "enum", values: ["x", "y"], required: false },
    }
    const findings = runDesign(
      [
        designContract("chip", props, {
          invalidVariantCombinations: [{ a: "9" }],
        }),
      ],
      {
        props: [
          { name: "a", type: "enum", values: ["1", "2", "3"] },
          { name: "b", type: "enum", values: ["x", "y"] },
        ],
        variantCombinations: [{ a: "9", b: "z" }],
      },
    )
    expect(findings).toHaveLength(1)
    expect(findings[0].data.missing).toHaveLength(6)
    expect(findings[0].message).toContain(
      'the contract implies 6 the design does not have ({"a":"1","b":"x"}, {"a":"1","b":"y"}, {"a":"2","b":"x"}, {"a":"2","b":"y"}, {"a":"3","b":"x"}, +1 more)',
    )
  })
})

describe("runBindingFilesCheck — thin inputs", () => {
  it("returns nothing for an absent entry list", () => {
    expect(runBindingFilesCheck(undefined)).toEqual([])
  })

  it("uses the default config when none is passed", () => {
    const findings = runBindingFilesCheck([
      { id: "chip", outputPath: "chip.bind.ts", status: "missing" },
    ])
    expect(findings.map(f => [f.ruleId, f.data.expected])).toEqual([
      ["components/binding-file-missing", null],
    ])
  })
})
