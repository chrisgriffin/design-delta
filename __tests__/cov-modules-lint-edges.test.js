/**
 * cov-modules-lint-edges.test.js — `src/modules/lint.mjs` called the way a
 * minimal caller can: no config argument, a census or contract list that is
 * absent, a color whose components are not numbers, an enum prop with no
 * values, and a design-name pattern with no names to test.
 */

import {
  runTierCheck,
  runTierAliasMissingCheck,
  runUnknownDollarFieldCheck,
  runVocabularyCheck,
  runRampCheck,
  runContractLintCheck,
  compileDesignNamePatterns,
  runDesignNamingCheck,
} from "../src/modules/lint.mjs"

const TIERS = ["quarry", "forge", "facade"]

describe("lint checks with no config argument", () => {
  it("each falls back to the default config", () => {
    // The default tiers apply, so an inverted alias between them still fires.
    const inverted = {
      tokens: [{ id: "primitive.a", aliasChain: ["semantic.b"] }],
    }
    expect(runTierCheck(inverted).map(f => f.ruleId)).toEqual([
      "lint/tier-alias-inverted",
    ])
    // Opt-in rules stay silent without `rules`; the rest have nothing configured.
    expect(runTierAliasMissingCheck(inverted)).toEqual([])
    expect(
      runUnknownDollarFieldCheck({ dollarFields: [{ path: "a", key: "$x" }] }),
    ).toEqual([])
    expect(runVocabularyCheck(inverted)).toEqual([])
    expect(runRampCheck(inverted)).toEqual([])
    expect(runContractLintCheck([{ id: "c", contract: {} }])).toEqual([])
    expect(compileDesignNamePatterns()).toEqual({ patterns: {}, errors: [] })
    expect(runDesignNamingCheck({ variables: ["Bad Name"] })).toEqual([])
  })
})

describe("lint checks with an absent census", () => {
  it("reports nothing when the token census carries no tokens", () => {
    expect(runTierCheck({}, { lint: { tiers: TIERS } })).toEqual([])
    expect(
      runTierAliasMissingCheck(
        {},
        {
          lint: { tiers: TIERS },
          rules: { "lint/tier-alias-missing": "warn" },
        },
      ),
    ).toEqual([])
    expect(
      runVocabularyCheck(undefined, {
        lint: { vocabularies: [{ paths: ["size"], values: ["sm"] }] },
      }),
    ).toEqual([])
    expect(
      runRampCheck(undefined, { lint: { rampPaths: ["hue.slate"] } }),
    ).toEqual([])
  })

  it("reports nothing when the census lists no dollar fields", () => {
    expect(
      runUnknownDollarFieldCheck(
        {},
        { rules: { "lint/unknown-dollar-field": "warn" } },
      ),
    ).toEqual([])
  })

  it("reports nothing when the contract list is absent", () => {
    expect(
      runContractLintCheck(undefined, {
        lint: { contracts: { nameCase: "camelCase" } },
      }),
    ).toEqual([])
  })
})

describe("lint/ramp-not-monotonic — unreadable colors", () => {
  it("skips a color whose components are not all finite numbers", () => {
    const tokens = [
      { id: "hue.slate.100", $type: "color", value: { components: [1, 1, 1] } },
      {
        id: "hue.slate.200",
        $type: "color",
        value: { components: ["x", 0, 0] },
      },
      { id: "hue.slate.300", $type: "color", value: { components: [0, 0, 0] } },
    ]
    // With the unreadable middle step skipped the ramp only darkens: no finding.
    expect(
      runRampCheck({ tokens }, { lint: { rampPaths: ["hue.slate"] } }),
    ).toEqual([])
  })
})

describe("lint/contract-enum-invalid — an enum with no values", () => {
  it("has nothing to hold against the vocabulary", () => {
    const config = {
      lint: {
        contracts: {
          enumVocabularies: [{ props: ["size"], values: ["sm", "md"] }],
        },
      },
    }
    const contracts = [
      { id: "chip", contract: { props: { size: { type: "enum" } } } },
    ]
    expect(runContractLintCheck(contracts, config)).toEqual([])
  })
})

describe("lint/design-name-invalid — a configured kind with no names", () => {
  it("tests only the names that were passed", () => {
    const config = {
      lint: {
        designNames: {
          variablePattern: "^[a-z/]+$",
          componentPattern: "^[A-Z]",
        },
      },
    }
    const findings = runDesignNamingCheck({ components: ["lower"] }, config)
    expect(findings.map(f => [f.entity, f.data.kind])).toEqual([
      ["lower", "component"],
    ])
  })
})
