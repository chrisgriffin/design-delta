/**
 * exemption-expires.test.js — an exemption with an `expires` date holds
 * through that day, and the finding it hid comes back the day after.
 */

import { join } from "node:path"

import { validateConfig } from "../src/core/config.mjs"
import { applyAnswers, buildDecisions } from "../src/core/decisions.mjs"
import { applyExemptions } from "../src/core/exemptions.mjs"
import { renderDecisionsHuman } from "../src/core/report.mjs"
import { todayFor } from "../src/cli/today.mjs"
import { runMain } from "./helpers/cli-capture.mjs"
import { makeTempRoot, removeTempRoot } from "./helpers/temp-dir.mjs"

const RULE = "components/prop-type-mismatch"

const finding = (prop = "label") => ({
  ruleId: RULE,
  severity: "error",
  surface: "components",
  side: "design",
  entity: "field",
  message: `prop "${prop}" type differs`,
  data: { prop, subject: { prop } },
})
const entry = (expires, rest = {}) => ({ entity: "field", expires, ...rest })

const apply = (entries, today, findings = [finding()]) =>
  applyExemptions(findings, { [RULE]: entries }, { today })

describe("an exemption with an end date", () => {
  it("holds through its last day and says until when", () => {
    const { findings, decided } = apply([entry("2027-01-31")], "2027-01-31")
    expect(findings).toEqual([])
    expect(decided[0].decision.expires).toBe("2027-01-31")
    expect(renderDecisionsHuman(decided)).toContain(
      `field  ${RULE} until 2027-01-31`,
    )
  })

  it("gives its finding back the day after, saying why", () => {
    const { findings, decided, exempted } = apply(
      [entry("2027-01-31", { reason: "rebuild pending", issue: "o/r#12" })],
      "2027-02-01",
    )
    expect(findings).toEqual([
      {
        ...finding(),
        message:
          'prop "label" type differs — its exemption ended 2027-01-31 (rebuild pending, o/r#12)',
        data: {
          ...finding().data,
          endedExemption: {
            exemption: "field",
            expires: "2027-01-31",
            reason: "rebuild pending",
            issue: "o/r#12",
          },
        },
      },
    ])
    expect(decided).toEqual([])
    expect(exempted).toBe(0)
  })

  it("covers nothing once ended, but another entry still may", () => {
    const both = [entry("2026-01-01"), entry("2026-06-01"), { entity: "fi*" }]
    expect(apply(both, "2027-01-01").decided[0].decision.exemption).toBe("fi*")
    // Two that ended: the message names the later one, in either order.
    const ended = both.slice(0, 2)
    for (const entries of [ended, ended.toReversed()])
      expect(apply(entries, "2027-01-01").findings[0].message).toBe(
        'prop "label" type differs — its exemption ended 2026-06-01',
      )
  })

  it("is still stale when its rule reports nothing for it", () => {
    const { findings } = apply([entry("2026-01-01")], "2027-01-01", [])
    expect(findings.map(f => f.ruleId)).toEqual(["coverage/stale-exemption"])
  })

  it("is refused by the config schema when it is not a date", () => {
    const errors = expires =>
      validateConfig({ exemptions: { [RULE]: [entry(expires)] } }).errors
    expect(errors("2027-01-31")).toEqual([])
    for (const wrong of ["soon", "2027-02-30", "2027-1-5"])
      expect(errors(wrong).join()).toMatch(/expires/)
  })
})

describe("the date a command compares with", () => {
  it("is today in the config's time zone, and read only when needed", () => {
    expect(todayFor({})).toBeUndefined()
    expect(todayFor({ exemptions: { [RULE]: ["field"] } })).toBeUndefined()
    const exemptions = { _note: "why", [RULE]: ["a", entry("2027-01-31")] }
    const [utc, ahead] = ["UTC", "Pacific/Kiritimati"].map(timeZone =>
      todayFor({ exemptions, report: { timeZone } }),
    )
    expect(utc).toBe(new Date().toISOString().slice(0, 10))
    expect(ahead >= utc).toBe(true)
  })

  it.each(["", "Pacific Time", 42])(
    "is today in UTC when the time zone is %p",
    timeZone => {
      const exemptions = { [RULE]: [entry("2027-01-31")] }
      expect(todayFor({ exemptions, report: { timeZone } })).toBe(
        new Date().toISOString().slice(0, 10),
      )
    },
  )
})

describe("deciding again on a finding that came back", () => {
  const answer = (exemptions, today) => {
    const { findings } = applyExemptions([finding()], exemptions, { today })
    const { decisions } = buildDecisions({ findings })
    const [{ id }] = decisions
    return applyAnswers({
      config: { exemptions },
      decisionsFile: { version: 1, entries: [] },
      decisions,
      answers: {
        version: 1,
        answers: [{ id, answer: "waive", reason: "still pending" }],
      },
      today,
    }).config.exemptions[RULE]
  }
  const renewed = {
    entity: "field",
    subject: { prop: "label" },
    decision: "waived",
    reason: "still pending",
  }

  it("replaces the entry that ended", () => {
    const ended = entry("2026-01-01", { subject: { prop: "label" } })
    expect(answer({ [RULE]: ["other", ended] }, "2027-01-01")).toEqual([
      "other",
      renewed,
    ])
  })

  it("leaves an ended entry for the whole component beside the new one", () => {
    const ended = entry("2026-01-01")
    expect(answer({ [RULE]: [ended] }, "2027-01-01")).toEqual([ended, renewed])
  })
})

describe("the commands", () => {
  let root
  afterEach(() => removeTempRoot(root))

  // One token nothing uses, with a field the token format does not have: one
  // finding for `audit`, one for `lint`, each exempted until `expires`.
  const run = async (command, expires) => {
    const until = [{ entity: "color.old*", expires, reason: "r" }]
    root = makeTempRoot("dd-expires-", {
      "design-delta.json": {
        rules: {
          "tokens/token-unreferenced": "error",
          "lint/unknown-dollar-field": "error",
        },
        exemptions: {
          "tokens/token-unreferenced": until,
          "lint/unknown-dollar-field": until,
        },
      },
      "tokens.json": {
        color: { old: { $type: "color", $value: "#0000ff", $made: "up" } },
      },
    })
    const config = join(root, "design-delta.json")
    const { stdout } = await runMain([
      command,
      "--json",
      "--quiet",
      "--config",
      config,
    ])
    return JSON.parse(stdout)
  }

  it.each(["audit", "lint"])("%s compares it with today", async command => {
    const before = await run(command, "9999-12-31")
    expect(before.findings).toEqual([])
    expect(before.decided).toHaveLength(1)
    removeTempRoot(root)

    const after = await run(command, "2000-01-01")
    expect(after.decided).toEqual([])
    expect(after.findings).toHaveLength(1)
    expect(after.findings[0].message).toMatch(
      / — its exemption ended 2000-01-01 \(r\)$/,
    )
  })
})
