/**
 * core-health-score.test.js — `core/health-score.mjs`'s `computeHealthScore`
 * (issue #219).
 *
 * Pure function, no fixture project needed: findings + counts in, a score
 * out. These pin the three behaviors the issue's "Done means" checklist names
 * explicitly (clean = 100, proportional findings score lower, size never
 * changes the score on its own), plus the boundary rules the formula depends
 * on to make those three hold at all.
 */

import {
  HEALTH_SCORE_MAX,
  PILLAR_MAX,
  computeHealthScore as compute,
} from "../src/core/health-score.mjs"

function finding(ruleId, severity = "warn") {
  return {
    ruleId,
    severity,
    surface: ruleId.split("/")[0],
    side: "code",
    entity: "x",
    message: "x",
  }
}

const CENSUS = {
  tokens: 100,
  components: 40,
  styleFiles: 20,
  styleDeclarations: 200,
  styleBindings: 80,
  anatomyComponents: 40,
}

// One rule per pillar: enough for each to have been graded.
const EVALUATED = [
  "styles/raw-value",
  "tokens/token-unreferenced",
  "lint/tier-alias-inverted",
]
const computeHealthScore = input =>
  compute({ evaluatedRules: EVALUATED, ...input })

describe("computeHealthScore", () => {
  it("PILLAR_MAX sums to 100 — the score's own contract", () => {
    expect(Object.values(PILLAR_MAX).reduce((a, b) => a + b, 0)).toBe(
      HEALTH_SCORE_MAX,
    )
    expect(HEALTH_SCORE_MAX).toBe(100)
  })

  it("a clean project (no findings) scores 100, every pillar at its max", () => {
    const { total, pillars } = computeHealthScore({
      findings: [],
      counts: CENSUS,
    })
    expect(total).toBe(100)
    expect(pillars).toEqual({
      valueDiscipline: 60,
      tokenHealth: 20,
      consistency: 10,
      criticalIssues: 10,
    })
  })

  it("a run that censused nothing has no score, and no pillar at full marks (#216)", () => {
    expect(computeHealthScore({ findings: [], counts: {} })).toEqual({
      total: null,
      pillars: {
        valueDiscipline: null,
        tokenHealth: null,
        consistency: null,
        criticalIssues: null,
      },
      reason: "no style was compared with a contract",
    })
  })

  it("names a missing contract as the reason when none was loaded (#216)", () => {
    // Tokens alone are gradable, and are graded, but 60 of the 100 points
    // are about styles nothing read.
    const { total, pillars, reason } = computeHealthScore({
      counts: { ...CENSUS, contracts: 0, styleBindings: 0 },
    })
    expect(total).toBeNull()
    expect(reason).toBe("no contract loaded")
    expect(pillars.tokenHealth).toBe(20)
    expect(pillars.valueDiscipline).toBeNull()
  })

  it("scores the rest out of 100 when a pillar graded nothing (#216)", () => {
    // No token census: 70 points are left to earn. Half the declarations
    // hold a raw value, so 30 + 10 of 70, which is 57 of 100. Full marks
    // for the two token pillars would have read 70.
    const { total, pillars, reason } = computeHealthScore({
      findings: Array.from({ length: 100 }, () => finding("styles/raw-value")),
      counts: { ...CENSUS, tokens: 0 },
    })
    expect(pillars).toEqual({
      valueDiscipline: 30,
      tokenHealth: null,
      consistency: null,
      criticalIssues: 10,
    })
    expect(total).toBe(57)
    expect(reason).toBeNull()
  })

  it("has no score when stylesheets were read but no declared style was compared (#216)", () => {
    const { total, pillars, reason } = computeHealthScore({
      counts: { ...CENSUS, contracts: 4, styleBindings: 0 },
    })
    expect(pillars.valueDiscipline).toBeNull()
    expect(total).toBeNull()
    expect(reason).toBe("no style was compared with a contract")
  })

  it.each([
    ["styles/raw-value", "valueDiscipline", null],
    ["tokens/token-unreferenced", "tokenHealth", 100],
    ["lint/tier-alias-inverted", "consistency", 100],
  ])("with %s not evaluated, %s is ungraded (#216)", (ruleId, key, total) => {
    const score = computeHealthScore({
      counts: CENSUS,
      evaluatedRules: EVALUATED.filter(id => id !== ruleId),
    })
    expect(score.pillars[key]).toBeNull()
    expect(score.total).toBe(total)
  })

  it.each([
    ["with a stylesheet", {}],
    ["on a rendered page", { styleBindings: 0, renderedBindings: 8 }],
  ])(
    "names styles/raw-value when it is off and a style was compared %s",
    (_, compared) => {
      // Styles were compared: the score is missing because the rule
      // that grades them did not run.
      const { total, reason } = compute({
        counts: { ...CENSUS, contracts: 5, ...compared },
        evaluatedRules: EVALUATED.filter(id => id !== "styles/raw-value"),
      })
      expect(total).toBeNull()
      expect(reason).toBe("styles/raw-value did not run")
    },
  )

  it("findings in each pillar score it lower, proportionally to their density", () => {
    // 20 of the 200 censused style declarations are raw-value findings — a
    // 10% density, so Value Discipline should land at 90% of its 60 points.
    const findings = Array.from({ length: 20 }, () =>
      finding("styles/raw-value"),
    )
    const { pillars } = computeHealthScore({ findings, counts: CENSUS })
    expect(pillars.valueDiscipline).toBe(54) // 60 * (1 - 20/200)
  })

  it.each(["tokens/token-unemitted", "tokens/component-token-unreferenced"])(
    "counts %s under Token Health, like token-unreferenced (#562)",
    ruleId => {
      const findings = Array.from({ length: 10 }, () => finding(ruleId))
      const { pillars } = computeHealthScore({ findings, counts: CENSUS })
      expect(pillars.tokenHealth).toBe(18) // 20 * (1 - 10/100)
    },
  )

  it("scores each pillar independently from its own findings and denominator", () => {
    const findings = [
      ...Array.from({ length: 10 }, () => finding("styles/raw-value")), // 10/200
      ...Array.from({ length: 10 }, () => finding("tokens/token-unreferenced")), // 10/100
      ...Array.from({ length: 1 }, () => finding("lint/vocabulary-invalid")), // 1/100
      ...Array.from({ length: 1 }, () =>
        finding("components/enum-values-mismatch", "error"),
      ),
    ]
    const { total, pillars } = computeHealthScore({ findings, counts: CENSUS })
    expect(pillars.valueDiscipline).toBe(57) // 60 * (1 - 10/200)
    expect(pillars.tokenHealth).toBe(18) // 20 * (1 - 10/100)
    expect(pillars.consistency).toBe(10) // 10 * (1 - 1/100), rounds back to 10
    // criticalIssues: 1 error / (40+100+20+40)=200 surface area
    expect(pillars.criticalIssues).toBe(10) // rounds to 10 at this density
    expect(total).toBe(
      pillars.valueDiscipline +
        pillars.tokenHealth +
        pillars.consistency +
        pillars.criticalIssues,
    )
  })

  it("density normalization: doubling the project at the same finding density scores the same", () => {
    const small = {
      findings: Array.from({ length: 10 }, () => finding("styles/raw-value")),
      counts: { ...CENSUS, styleDeclarations: 100 },
    }
    const large = {
      // Same 10% density, twice the census AND twice the findings.
      findings: Array.from({ length: 20 }, () => finding("styles/raw-value")),
      counts: {
        tokens: 200,
        components: 80,
        styleFiles: 40,
        styleDeclarations: 200,
        styleBindings: 160,
        anatomyComponents: 80,
      },
    }
    expect(computeHealthScore(small)).toEqual(computeHealthScore(large))
  })

  it("clamps a pillar at 0 rather than going negative when findings exceed the census", () => {
    // Pathological input (more matching findings than the denominator) must
    // never produce a negative sub-score.
    const findings = Array.from({ length: 500 }, () =>
      finding("tokens/token-untracked"),
    )
    const { pillars } = computeHealthScore({
      findings,
      counts: { ...CENSUS, tokens: 10 },
    })
    expect(pillars.tokenHealth).toBe(0)
  })

  it("only counts a finding toward a pillar whose exact rule ids it names", () => {
    // `styles/binding-missing` is a real styles-surface finding, but it is
    // NOT `styles/raw-value` — Value
    // Discipline must stay untouched by it (its error severity still counts
    // toward Critical Issues, which is a different assertion).
    const findings = [finding("styles/binding-missing", "error")]
    const { pillars } = computeHealthScore({ findings, counts: CENSUS })
    expect(pillars.valueDiscipline).toBe(60)
  })
})
