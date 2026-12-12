/**
 * exemption-granularity.test.js — an exemption covers only the finding it
 * was written for (issue #137).
 *
 * Keyed by rule and entity alone, accepting one prop's type mismatch on a
 * component silenced every later mismatch of that rule on the same
 * component. A finding now declares its sub-key as `data.subject`, an
 * exemption entry may narrow by it, and `decide` writes the narrow form.
 */

import { applyAnswers, buildDecisions } from "../src/core/decisions.mjs"
import { applyExemptions, subjectKey } from "../src/core/exemptions.mjs"
import { withSubject } from "../src/core/findings.mjs"
import { runComponentsCheck } from "../src/modules/components.mjs"

const RULE = "components/prop-type-mismatch"
const STALE = "coverage/stale-exemption"

const propFinding = prop => ({
  ruleId: RULE,
  severity: "error",
  surface: "components",
  side: "design",
  entity: "field",
  message: `prop "${prop}" type differs`,
  data: { prop, subject: { prop } },
})

const reported = result =>
  result.findings.filter(finding => finding.ruleId !== STALE)
const stale = result =>
  result.findings.filter(finding => finding.ruleId === STALE)

describe("#137 an exemption narrows by the finding's subject", () => {
  it("covers only the prop it names", () => {
    const result = applyExemptions(
      [propFinding("label"), propFinding("tone")],
      {
        [RULE]: [
          { entity: "field", subject: { prop: "label" }, decision: "accepted" },
        ],
      },
    )
    expect(reported(result).map(f => f.data.prop)).toEqual(["tone"])
    expect(result.exempted).toBe(1)
    expect(result.decided[0].decision.subject).toEqual({ prop: "label" })
    expect(stale(result)).toEqual([])
  })

  it("keeps an entity-only entry covering every sub-key, as before", () => {
    const result = applyExemptions(
      [propFinding("label"), propFinding("tone")],
      {
        [RULE]: [{ entity: "field" }],
      },
    )
    expect(reported(result)).toEqual([])
    expect(result.exempted).toBe(2)
  })

  it("does not match a finding that declares no subject", () => {
    const bare = { ...propFinding("label"), data: { prop: "label" } }
    const result = applyExemptions([bare], {
      [RULE]: [{ entity: "field", subject: { prop: "label" } }],
    })
    expect(reported(result)).toHaveLength(1)
    expect(stale(result)).toHaveLength(1)
  })

  it("reports a narrow entry stale when its sub-key is fixed, naming the subject", () => {
    const result = applyExemptions([propFinding("tone")], {
      [RULE]: [{ entity: "field", subject: { prop: "label" } }],
    })
    expect(reported(result)).toHaveLength(1)
    expect(stale(result)).toHaveLength(1)
    expect(stale(result)[0].data).toEqual({
      ruleId: RULE,
      entity: "field",
      subject: { prop: "label" },
    })
    expect(stale(result)[0].message).toContain('prop "label"')
  })

  it("is declared by the module that raises the finding", () => {
    const findings = runComponentsCheck(
      [
        {
          id: "field",
          file: "field.contract.json",
          contract: {
            id: "field",
            title: "field",
            sources: { code: { path: "field.tsx" } },
            props: {
              label: { type: "string", required: true },
              tone: { type: "string", required: true },
            },
          },
        },
      ],
      {
        ok: true,
        components: [
          {
            file: "field.tsx",
            props: [
              { name: "label", type: "number", required: true },
              { name: "tone", type: "boolean", required: true },
            ],
          },
        ],
      },
      {},
    ).filter(finding => finding.ruleId === RULE)
    expect(findings.map(f => f.data.subject)).toEqual([
      { prop: "label" },
      { prop: "tone" },
    ])
  })

  it("withSubject picks only string keys and leaves data alone without one", () => {
    expect(withSubject({ prop: "a", type: "x" }, ["prop"])).toEqual({
      prop: "a",
      type: "x",
      subject: { prop: "a" },
    })
    const data = { token: "a" }
    expect(withSubject(data, ["mode"])).toBe(data)
    expect(withSubject(undefined, ["mode"])).toBeUndefined()
  })
})

describe("#137 decide writes the narrow form", () => {
  const config = { exemptions: {} }

  it("writes one entry per subject, and a new sub-key is reported afterwards", () => {
    const { decisions } = buildDecisions({
      findings: [propFinding("label")],
    })
    const decision = decisions.find(d => d.ruleId === RULE)
    const { config: next } = applyAnswers({
      config,
      decisionsFile: { version: 1, entries: [] },
      decisions,
      answers: {
        version: 1,
        answers: [{ id: decision.id, answer: "accept", reason: "by design" }],
      },
    })
    expect(next.exemptions[RULE]).toEqual([
      {
        entity: "field",
        subject: { prop: "label" },
        decision: "accepted",
        reason: "by design",
      },
    ])

    const later = applyExemptions(
      [propFinding("label"), propFinding("tone")],
      next.exemptions,
    )
    expect(reported(later).map(f => f.data.prop)).toEqual(["tone"])
    expect(later.exempted).toBe(1)
  })

  it("does not duplicate an entry that is already there", () => {
    const { decisions } = buildDecisions({ findings: [propFinding("label")] })
    const decision = decisions.find(d => d.ruleId === RULE)
    const existing = {
      exemptions: {
        [RULE]: [{ entity: "field", subject: { prop: "label" } }],
      },
    }
    const { config: next } = applyAnswers({
      config: existing,
      decisionsFile: { version: 1, entries: [] },
      decisions,
      answers: {
        version: 1,
        answers: [{ id: decision.id, answer: "waive", reason: "later" }],
      },
    })
    expect(next.exemptions[RULE]).toHaveLength(1)
  })

  it("selects one subject of an entity without the others", () => {
    const { decisions } = buildDecisions({
      findings: [propFinding("label"), propFinding("tone")],
    })
    const decision = decisions.find(d => d.ruleId === RULE)
    expect(decision.entities).toEqual([
      'field {"prop":"label"}',
      'field {"prop":"tone"}',
    ])
    const { config: next } = applyAnswers({
      config,
      decisionsFile: { version: 1, entries: [] },
      decisions,
      answers: {
        version: 1,
        answers: [
          {
            id: decision.id,
            answer: "accept",
            reason: "by design",
            entities: ['field {"prop":"label"}'],
          },
        ],
      },
    })
    expect(next.exemptions[RULE]).toEqual([
      {
        entity: "field",
        subject: { prop: "label" },
        decision: "accepted",
        reason: "by design",
      },
    ])
  })

  it("removes only the stale entry whose subject it names", () => {
    const exemptions = {
      [RULE]: [
        { entity: "field", subject: { prop: "label" } },
        { entity: "field", subject: { prop: "tone" } },
      ],
    }
    const result = applyExemptions([propFinding("tone")], exemptions)
    const { decisions } = buildDecisions({ findings: result.findings })
    const decision = decisions.find(d => d.ruleId === STALE)
    expect(decision.entities).toEqual([`${RULE} field {"prop":"label"}`])
    const { config: next } = applyAnswers({
      config: { exemptions },
      decisionsFile: { version: 1, entries: [] },
      decisions,
      answers: {
        version: 1,
        answers: [{ id: decision.id, answer: "remove-exemption" }],
      },
    })
    expect(next.exemptions[RULE]).toEqual([
      { entity: "field", subject: { prop: "tone" } },
    ])
  })
})

describe("#137 subjects never collide", () => {
  const finding = subject => ({
    ...propFinding("x"),
    data: { subject },
  })
  const one = { a: "x y=z" }
  const two = { a: "x", y: "z" }

  it("keeps two subjects apart whose key=value spellings would match", () => {
    expect(subjectKey(one)).not.toBe(subjectKey(two))
    const result = applyExemptions([finding(one)], {
      [RULE]: [
        { entity: "field", subject: one },
        { entity: "field", subject: two },
      ],
    })
    expect(result.exempted).toBe(1)
    expect(stale(result).map(f => f.data.subject)).toEqual([two])
  })

  it("removes only the stale entry it names", () => {
    const exemptions = {
      [RULE]: [
        { entity: "field", subject: one },
        { entity: "field", subject: two },
      ],
    }
    const result = applyExemptions([finding(one)], exemptions)
    const { decisions } = buildDecisions({ findings: result.findings })
    const decision = decisions.find(d => d.ruleId === STALE)
    const { config: next } = applyAnswers({
      config: { exemptions },
      decisionsFile: { version: 1, entries: [] },
      decisions,
      answers: {
        version: 1,
        answers: [{ id: decision.id, answer: "remove-exemption" }],
      },
    })
    expect(next.exemptions[RULE]).toEqual([{ entity: "field", subject: one }])
  })
})

describe("#137 a waiver that matched a grouped finding is not stale", () => {
  it("marks every declaring token's entry matched", () => {
    const grouped = {
      ruleId: "tokens/token-unreferenced",
      severity: "warn",
      surface: "tokens",
      side: "code",
      entity: "--color-fg",
      message: "unreferenced",
      data: {
        token: "color.fg.light",
        tokens: ["color.fg.light", "color.fg.dark"],
        expectedVar: "--color-fg",
      },
    }
    const result = applyExemptions([grouped], {
      "tokens/token-unreferenced": ["color.fg.light", "color.fg.dark"],
    })
    expect(result.exempted).toBe(1)
    expect(stale(result)).toEqual([])
  })
})

describe("#137 matching is indexed per rule", () => {
  it("applies 3,000 exemptions to 3,000 findings well under a second", () => {
    const n = 3000
    const findings = Array.from({ length: n }, (_, i) => ({
      ruleId: "tokens/token-unreferenced",
      severity: "warn",
      surface: "tokens",
      side: "code",
      entity: `token.${i}`,
      message: `token ${i}`,
      data: { tokens: [`token.${i}`] },
    }))
    const exemptions = {
      "tokens/token-unreferenced": Array.from({ length: n }, (_, i) => ({
        entity: `token.${i}`,
        reason: "r",
      })),
    }
    const started = performance.now()
    const result = applyExemptions(findings, exemptions)
    const elapsed = performance.now() - started
    expect(result.exempted).toBe(n)
    expect(stale(result)).toEqual([])
    expect(elapsed).toBeLessThan(500)
  })
})
