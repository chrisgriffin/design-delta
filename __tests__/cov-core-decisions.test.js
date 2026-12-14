/**
 * cov-core-decisions.test.js — grouping and applying decisions on the paths
 * the main suite leaves unpinned: a repeated finding, a severity raised by a
 * later finding, one entity carrying several messages, a missing decisions
 * file, a repeated answer, and removing an exemption that is not (or not
 * only) in the config. Also the decision page's rendering of labels it has no
 * wording for.
 */

import {
  applyAnswers,
  buildDecisions,
  validateDecisionsFile,
} from "../src/core/decisions.mjs"
import { renderDecisionsPage } from "../src/core/decisions-page.mjs"

const specFinding = over => ({
  ruleId: "spec/thing-wrong",
  severity: "warn",
  surface: "components",
  side: "spec",
  entity: "Widget",
  message: "m",
  ...over,
})

describe("buildDecisions — grouping", () => {
  it("drops an exact repeat and keeps the group at its worst severity", () => {
    const { decisions } = buildDecisions({
      findings: [
        specFinding({ severity: "review" }),
        specFinding({ severity: "review" }),
        specFinding({ entity: "Other", severity: "error" }),
      ],
    })
    expect(decisions).toHaveLength(1)
    expect(decisions[0].severity).toBe("error")
    expect(decisions[0].items.map(item => item.key)).toEqual([
      "Other",
      "Widget",
    ])
  })

  it("orders several messages on one entity by message", () => {
    const { decisions } = buildDecisions({
      findings: [
        specFinding({ message: "c" }),
        specFinding({ message: "a" }),
        specFinding({ message: "b" }),
      ],
    })
    expect(decisions[0].items.map(item => item.message)).toEqual([
      "a",
      "b",
      "c",
    ])
    expect(decisions[0].entities).toEqual(["Widget"])
  })

  it("orders two decisions in one pile and severity by rule id", () => {
    const { decisions } = buildDecisions({
      findings: [
        specFinding({ ruleId: "spec/zeta" }),
        specFinding({ ruleId: "spec/alpha" }),
      ],
    })
    expect(decisions.map(d => d.ruleId)).toEqual(["spec/alpha", "spec/zeta"])
  })

  it("reads a null decisions file as no earlier answers", () => {
    const { decisions, done } = buildDecisions({
      findings: [specFinding()],
      previous: null,
    })
    expect(decisions[0].answered).toBeUndefined()
    expect(done).toEqual([])
  })
})

describe("validateDecisionsFile", () => {
  it("names each schema error, the root as (root)", () => {
    expect(validateDecisionsFile([])).toEqual(["(root) must be object"])
  })
})

describe("applyAnswers — edge paths", () => {
  const stale = {
    ruleId: "coverage/stale-exemption",
    severity: "review",
    surface: "coverage",
    side: "spec",
    entity: "Widget",
    message: "stale",
    data: { ruleId: "spec/thing-wrong", entity: "Widget" },
  }

  it("refuses an answer given twice for one decision", () => {
    const { decisions } = buildDecisions({ findings: [specFinding()] })
    const id = decisions[0].id
    expect(() =>
      applyAnswers({
        config: {},
        decisionsFile: undefined,
        decisions,
        answers: {
          version: 1,
          answers: [
            { id, answer: "change-contract" },
            { id, answer: "change-contract" },
          ],
        },
      }),
    ).toThrow(`answer 2 (${id}): answered twice`)
  })

  it("starts from an empty decisions file when none is given", () => {
    const { decisions } = buildDecisions({ findings: [specFinding()] })
    const { decisionsFile } = applyAnswers({
      config: {},
      decisionsFile: undefined,
      decisions,
      answers: {
        version: 1,
        answers: [{ id: decisions[0].id, answer: "change-contract" }],
      },
    })
    expect(decisionsFile.entries).toEqual([
      {
        id: decisions[0].id,
        ruleId: "spec/thing-wrong",
        pile: "contract",
        entities: ["Widget"],
        answer: "change-contract",
      },
    ])
  })

  it("removes a stale exemption, leaving the rule's other entries and skipping a rule with none", () => {
    const { decisions } = buildDecisions({
      findings: [
        stale,
        {
          ...stale,
          entity: "Gone",
          data: { ruleId: "spec/not-configured", entity: "Gone" },
        },
      ],
    })
    expect(decisions).toHaveLength(1)
    const config = {
      exemptions: { "spec/thing-wrong": ["Widget", "Keep"] },
    }
    const result = applyAnswers({
      config,
      decisionsFile: { version: 1, entries: [] },
      decisions,
      answers: {
        version: 1,
        answers: [{ id: decisions[0].id, answer: "remove-exemption" }],
      },
    })
    expect(result.config.exemptions).toEqual({ "spec/thing-wrong": ["Keep"] })
    expect(result.written).toEqual([
      {
        id: decisions[0].id,
        ruleId: "coverage/stale-exemption",
        answer: "remove-exemption",
        entities: ["spec/not-configured Gone", "spec/thing-wrong Widget"],
        to: "config",
      },
    ])
    // The input config is never mutated.
    expect(config.exemptions["spec/thing-wrong"]).toEqual(["Widget", "Keep"])
  })
})

describe("applyAnswers — removing a rule's last exemption", () => {
  it("drops the rule from the config once its list is empty", () => {
    const { decisions } = buildDecisions({
      findings: [
        {
          ruleId: "coverage/stale-exemption",
          severity: "review",
          surface: "coverage",
          side: "spec",
          entity: "Widget",
          message: "stale",
          data: { ruleId: "spec/thing-wrong", entity: "Widget" },
        },
      ],
    })
    const result = applyAnswers({
      config: { exemptions: { "spec/thing-wrong": ["Widget"] } },
      decisionsFile: { version: 1, entries: [] },
      decisions,
      answers: {
        version: 1,
        answers: [{ id: decisions[0].id, answer: "remove-exemption" }],
      },
    })
    expect(result.config).toEqual({ exemptions: {} })
  })
})

describe("renderDecisionsPage — labels it has no wording for", () => {
  const decision = {
    id: "abc123",
    ruleId: "x/custom",
    pile: "elsewhere",
    severity: "warn",
    surface: "components",
    entities: ["Widget"],
    items: [
      { key: "Widget", message: "one" },
      { key: "Widget", message: "two" },
    ],
    options: ["custom-answer", "accept"],
    recommended: "custom-answer",
    reason: "because",
    answered: [{ answer: "custom-answer", entities: ["Widget"] }],
  }

  const html = renderDecisionsPage({
    decisions: [decision],
    codeCount: 2,
    done: [{ id: "d1" }],
    mode: "static",
    generatedAt: "2026-01-02T03:04:05Z",
  })

  it("prints an unknown answer, pile or recommendation as written", () => {
    expect(html).toContain(
      '<input type="radio" name="d0-answer" value="custom-answer"> custom-answer <span class="badge">Recommended</span>',
    )
    expect(html).toContain(
      "<li><strong>custom-answer</strong> for <code>Widget</code></li>",
    )
    expect(html).toContain('<span class="pile">elsewhere</span>')
    expect(html).toContain("<strong>Recommended: custom-answer.</strong>")
  })

  it("counts plural findings and code findings, one done answer, and the run time", () => {
    expect(html).toContain("· 2 findings</p>")
    expect(html).toContain(
      "<p>2 more findings can be fixed in code without a decision. The resolve skill clears them.</p>",
    )
    expect(html).toContain(
      "1 earlier answer has been carried out and was removed from the decisions file.",
    )
    expect(html).toContain(
      "1 decision waiting on you. From the audit run 2026-01-02T03:04:05Z.",
    )
  })

  it("closes the findings list past three, and says a design snapshot has no date", () => {
    const items = ["a", "b", "c", "d"].map(key => ({ key, message: key }))
    const page = renderDecisionsPage({
      decisions: [
        {
          ...decision,
          pile: "design",
          entities: ["a", "b", "c", "d"],
          items,
          answered: undefined,
        },
      ],
      codeCount: 0,
      mode: "static",
    })
    expect(page).toContain("<details><summary>What the audit found</summary>")
    expect(page).toContain(
      "Design-side findings come from a snapshot with no recorded date.",
    )
  })

  it("says it for a single code finding and they were for several done answers", () => {
    const page = renderDecisionsPage({
      decisions: [],
      codeCount: 1,
      done: [{ id: "a" }, { id: "b" }],
      mode: "serve",
      token: "t",
    })
    expect(page).toContain(
      "<p>1 more finding can be fixed in code without a decision. The resolve skill clears it.</p>",
    )
    expect(page).toContain(
      "2 earlier answers have been carried out and were removed from the decisions file.",
    )
  })
})
