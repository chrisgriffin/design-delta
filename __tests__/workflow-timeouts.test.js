/**
 * A GitHub Actions job with no `timeout-minutes` inherits GitHub's default
 * ceiling of SIX HOURS. That is not a theoretical bill: an intermittent hang
 * in `conventional-recommended-bump` stalled five runs of the shared
 * `_reusable-release-pr.yml` — four of them this repo's — and each burned the
 * full 6h before being force-cancelled, 1,824 billed minutes in one 48-hour
 * window.
 *
 * The fix is one line per job, which is exactly the kind of line a new
 * workflow forgets. This walks the directory rather than a hardcoded list so
 * a workflow added tomorrow is covered without anyone remembering to add it
 * here.
 *
 * Each file is parsed with `js-yaml`, the YAML parser `action.test.js`,
 * `cli-dock.test.js` and `skills.test.js` already use, so a job is whatever
 * GitHub reads as one:
 * `timeout-minutes` counts only as a key of the job itself, never of a step
 * under it, and a job that calls a reusable workflow is one with a `uses:`
 * key, whatever the file's indentation.
 */
import { readdirSync, readFileSync } from "fs"
import { join } from "path"
import yaml from "js-yaml"

const WORKFLOWS = join(process.cwd(), ".github", "workflows")
const FILES = readdirSync(WORKFLOWS).filter(f => f.endsWith(".yml"))

function jobsOf(text) {
  return Object.entries(yaml.load(text)?.jobs ?? {}).map(([id, job]) => ({
    id,
    job,
  }))
}

const jobsIn = file => jobsOf(readFileSync(join(WORKFLOWS, file), "utf8"))

// A job that calls a reusable workflow: GitHub rejects `timeout-minutes` on
// one outright, so its cap belongs on the called workflow in the shared workflows repo.
const isCall = ({ job }) => "uses" in job

// The jobs in one file's text that owe a job-level `timeout-minutes` and lack it.
const missingTimeouts = text =>
  jobsOf(text)
    .filter(j => !isCall(j))
    .filter(({ job }) => !Number.isInteger(job["timeout-minutes"]))
    .map(({ id }) => id)

describe("workflow job timeouts", () => {
  it("the walk actually finds both kinds of job", () => {
    // Without this, a broken parse would find zero jobs and the assertion
    // below would pass vacuously — a guard that always passes is worse than
    // no guard, because it reads like coverage.
    const all = FILES.flatMap(jobsIn)
    // 6 since evaluator-trigger.yml went with the Evaluator routine;
    // 7 before that, when request-reviewer.yml became CODEOWNERS.
    expect(FILES.length).toBeGreaterThanOrEqual(6)
    // The non-call floor was 7 while ci.yml carried 7 mirror jobs pairing
    // each `uses:` call with a plain job that only existed to keep an old
    // required-check name alive (GitHub renames a `uses:`
    // job's check-run, and a ruleset requires checks by exact string). Those
    // mirrors were deleted 2026-08-22 once both of this repo's rulesets were
    // updated to require the NEW `<job id> / ci` names directly — see
    // ci-workflow.test.js.
    //
    // It dropped to 1 again on 2026-08-23 when pr-issue-reference.yml was
    // deleted fleet-wide — it had been carrying the
    // last mirror job. `publish.yml` is now the only workflow here with a
    // plain `runs-on:` job, so it alone keeps the timeout guard below
    // non-vacuous. If publish.yml ever becomes a `uses:` call too, that
    // guard stops asserting anything and should be deleted rather than left
    // reading like coverage.
    expect(all.filter(j => !isCall(j)).length).toBeGreaterThanOrEqual(1)
    expect(all.filter(isCall).length).toBeGreaterThanOrEqual(7)
  })

  it("every job that isn't a reusable-workflow call declares timeout-minutes", () => {
    const missing = []
    for (const file of FILES) {
      const text = readFileSync(join(WORKFLOWS, file), "utf8")
      for (const id of missingTimeouts(text)) missing.push(`${file} → ${id}`)
    }
    expect(missing).toEqual([])
  })

  it("a job without timeout-minutes fails, and a step's does not stand in for it", () => {
    const text = `
jobs:
  capped:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - run: true
  uncapped:
    runs-on: ubuntu-latest
    steps:
      - run: true
  step-capped-only:
    runs-on: ubuntu-latest
    steps:
      - run: true
        timeout-minutes: 5
  call:
    uses: owner/repo/.github/workflows/x.yml@v1
`
    expect(missingTimeouts(text)).toEqual(["uncapped", "step-capped-only"])
  })
})
