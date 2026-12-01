/**
 * `action.yml`'s step conditions, run as GitHub runs a composite action's
 * steps (#75).
 *
 * The action's `dock --check` and `verify` steps are both gates. A step with
 * no `if:` runs only on `success()`, so a failing `dock --check` used to skip
 * `verify`, and a consumer saw the stale-skills verdict alone. This suite
 * plays each step's `if:` over simulated outcomes and holds the action to:
 * a failed `dock --check` or a failed SARIF upload still runs `verify` and
 * still ends the run red; a passing or disabled one behaves as before; a
 * failed SARIF report still skips `verify`; a run cancelled after a failed
 * `dock --check` does not start it.
 *
 * The expressions are translated to JavaScript for the handful of functions
 * and operators GitHub's expression syntax gives this file; anything else
 * fails the translation instead of being guessed at.
 */
import { readFileSync } from "fs"
import { join } from "path"

import yaml from "js-yaml"

const ACTION = yaml.load(
  readFileSync(join(process.cwd(), "action.yml"), "utf8"),
)
const STEPS = ACTION.runs.steps

const DOCK = "design-delta dock --check"
const VERIFY = "design-delta verify"
const REPORT = "design-delta report --format sarif"
const UPLOAD = "Upload SARIF to code scanning"

// What a step's `if:` reads, as JavaScript. The ordering matters: contexts
// and functions are replaced before the operators, and whatever remains must
// be operators, parentheses, literals and whitespace.
function translate(expression, { inputs, outcomes, failed, cancelled }) {
  const body = expression.replace(/^\$\{\{([\s\S]*)\}\}$/, "$1").trim()
  const js = body
    .replace(/\binputs\.([a-z0-9-]+)/g, (_, name) =>
      JSON.stringify(inputs[name] ?? ""),
    )
    .replace(/\bsteps\.([a-z0-9-]+)\.outcome\b/g, (_, id) =>
      JSON.stringify(outcomes[id] ?? ""),
    )
    .replace(/\bsuccess\(\)/g, String(!failed && !cancelled))
    .replace(/\bfailure\(\)/g, String(failed))
    .replace(/\bcancelled\(\)/g, String(cancelled))
    .replace(/\balways\(\)/g, "true")
    .replace(/'([^']*)'/g, (_, s) => JSON.stringify(s))
    .replace(/==/g, "===")
    .replace(/!=(?!=)/g, "!==")
  const rest = js.replace(/"[^"]*"|\btrue\b|\bfalse\b/g, "")
  if (!/^[\s()!&|=]*$/.test(rest)) {
    throw new Error(`untranslatable step condition: ${expression}`)
  }
  return js
}

function evaluate(expression, state) {
  return Boolean(new Function(`return (${translate(expression, state)})`)())
}

// Runs the steps in order. `fails` names the steps that exit non-zero when
// they run; `cancelAfter` names a step after which the run is cancelled.
// Returns which steps ran and whether the action ended red.
function run({
  inputs = {},
  fails = [],
  cancelled: cancelledAtStart = false,
  cancelAfter,
} = {}) {
  let cancelled = cancelledAtStart
  const resolved = { ...defaults(), ...inputs }
  const outcomes = {}
  const ran = []
  let failed = false
  for (const step of STEPS) {
    const condition = implicitSuccess(String(step.if ?? "success()"))
    const state = { inputs: resolved, outcomes, failed, cancelled }
    if (!evaluate(condition, state)) {
      if (step.id) outcomes[step.id] = "skipped"
      continue
    }
    ran.push(step.name)
    const stepFailed = fails.includes(step.name)
    if (step.id) outcomes[step.id] = stepFailed ? "failure" : "success"
    if (stepFailed && !step["continue-on-error"]) failed = true
    if (step.name === cancelAfter) cancelled = true
  }
  return { ran, red: failed }
}

// GitHub prefixes a condition that calls no status function with
// `success() &&`, so a plain `inputs.x == 'true'` step skips after a failure.
function implicitSuccess(condition) {
  const body = condition.replace(/^\$\{\{([\s\S]*)\}\}$/, "$1").trim()
  return /\b(success|failure|cancelled|always)\(\)/.test(body)
    ? body
    : `success() && (${body})`
}

function defaults() {
  return Object.fromEntries(
    Object.entries(ACTION.inputs).map(([name, spec]) => [name, spec.default]),
  )
}

describe("action.yml step conditions (#75)", () => {
  test("every step this suite names exists", () => {
    const names = STEPS.map(step => step.name)
    expect(names).toEqual(
      expect.arrayContaining([DOCK, VERIFY, REPORT, UPLOAD]),
    )
  })

  test("#75 a failing dock --check still runs verify, and the run ends red", () => {
    const { ran, red } = run({
      inputs: { "check-skills": "true" },
      fails: [DOCK],
    })
    expect(ran).toContain(DOCK)
    expect(ran).toContain(VERIFY)
    expect(red).toBe(true)
  })

  test("a failing dock --check and a failing verify end the run red", () => {
    const { ran, red } = run({
      inputs: { "check-skills": "true" },
      fails: [DOCK, VERIFY],
    })
    expect(ran).toContain(VERIFY)
    expect(red).toBe(true)
  })

  test("a passing dock --check runs verify, and verify alone decides the run", () => {
    const pass = run({ inputs: { "check-skills": "true" } })
    expect(pass.ran).toEqual([DOCK, VERIFY])
    expect(pass.red).toBe(false)

    const fail = run({ inputs: { "check-skills": "true" }, fails: [VERIFY] })
    expect(fail.ran).toEqual([DOCK, VERIFY])
    expect(fail.red).toBe(true)
  })

  test("with check-skills off, only verify runs", () => {
    expect(run().ran).toEqual([VERIFY])
  })

  test("a failing SARIF report still skips verify, as before", () => {
    const { ran, red } = run({
      inputs: { sarif: "true", "check-skills": "true" },
      fails: [REPORT],
    })
    expect(ran).toEqual([REPORT])
    expect(red).toBe(true)
  })

  test("a failing SARIF upload still runs verify, and the run ends red", () => {
    const { ran, red } = run({ inputs: { sarif: "true" }, fails: [UPLOAD] })
    expect(ran).toEqual([REPORT, UPLOAD, VERIFY])
    expect(red).toBe(true)
  })

  test("a failing SARIF upload and a failing verify end the run red", () => {
    const { ran, red } = run({
      inputs: { sarif: "true" },
      fails: [UPLOAD, VERIFY],
    })
    expect(ran).toContain(VERIFY)
    expect(red).toBe(true)
  })

  test("a cancelled run does not start verify", () => {
    const { ran } = run({ inputs: { "check-skills": "true" }, cancelled: true })
    expect(ran).not.toContain(VERIFY)
  })

  test("a run cancelled after a failing dock --check does not start verify", () => {
    const { ran } = run({
      inputs: { "check-skills": "true" },
      fails: [DOCK],
      cancelAfter: DOCK,
    })
    expect(ran).toEqual([DOCK])
  })

  test("a run cancelled after a failing SARIF upload does not start verify", () => {
    const { ran } = run({
      inputs: { sarif: "true" },
      fails: [UPLOAD],
      cancelAfter: UPLOAD,
    })
    expect(ran).toEqual([REPORT, UPLOAD])
  })

  test("an unknown function in a condition fails the translation", () => {
    expect(() =>
      translate("hashFiles('x') != ''", {
        inputs: {},
        outcomes: {},
        failed: false,
        cancelled: false,
      }),
    ).toThrow(/untranslatable/)
  })
})
