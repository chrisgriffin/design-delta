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
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs"
import { tmpdir } from "os"
import { join } from "path"
import yaml from "js-yaml"

const WORKFLOWS = join(process.cwd(), ".github", "workflows")

// GitHub runs a workflow saved as `.yaml` exactly as it runs a `.yml` one.
const workflowFiles = dir => readdirSync(dir).filter(f => /\.ya?ml$/.test(f))
const FILES = workflowFiles(WORKFLOWS)

function jobsOf(text) {
  return Object.entries(yaml.load(text)?.jobs ?? {}).map(([id, job]) => ({
    id,
    job,
  }))
}

const jobsIn = file => jobsOf(readFileSync(join(WORKFLOWS, file), "utf8"))

// A job that calls a reusable workflow: GitHub rejects `timeout-minutes` on
// one outright, so its cap belongs on the called workflow in the shared workflows repo.
// A job with an empty body is null, and is no call.
const isCall = ({ job }) =>
  job !== null && typeof job === "object" && "uses" in job

// Zero, a negative or a fraction caps nothing.
const isCap = minutes => Number.isInteger(minutes) && minutes > 0

// The jobs in one file's text that owe a job-level `timeout-minutes` and lack it.
const missingTimeouts = text =>
  jobsOf(text)
    .filter(j => !isCall(j))
    .filter(({ job }) => !isCap(job?.["timeout-minutes"]))
    .map(({ id }) => id)

// Every `<file> → <job>` in one workflows directory that lacks its cap.
const missingIn = dir =>
  workflowFiles(dir).flatMap(file =>
    missingTimeouts(readFileSync(join(dir, file), "utf8")).map(
      id => `${file} → ${id}`,
    ),
  )

describe("workflow job timeouts", () => {
  it("the walk actually finds the jobs", () => {
    // Without this, a broken parse would find zero jobs and the assertion
    // below would pass vacuously — a guard that always passes is worse than
    // no guard, because it reads like coverage.
    const all = FILES.flatMap(jobsIn)
    // 4 since the merge-back stub went, when a GitHub App took over;
    // 5 since the gate stub went, when the loop App's webhook took over;
    // 6 since evaluator-trigger.yml went with the Evaluator routine;
    // 7 before that, when request-reviewer.yml became CODEOWNERS.
    expect(FILES.length).toBeGreaterThanOrEqual(4)
    // The non-call floor was 7 while ci.yml carried 7 mirror jobs pairing
    // each `uses:` call with a plain job that only existed to keep an old
    // required-check name alive (GitHub renames a `uses:`
    // job's check-run, and a ruleset requires checks by exact string). Those
    // mirrors were deleted 2026-08-22 once both of this repo's rulesets were
    // updated to require the NEW `<job id> / ci` names directly — see
    // ci-workflow.test.js.
    //
    // It dropped to 1 again on 2026-08-23 when pr-issue-reference.yml was
    // deleted fleet-wide — it had been carrying the last mirror job — and to
    // 0 in #183, when the manual publish workflow went: the shared release
    // body's `republish` job retries a failed publish now. With no plain
    // `runs-on:` job left here, the guard on this repo's own files would pass
    // vacuously, so it is gone; the inline cases below keep `missingTimeouts`
    // proven against a failing job.
    expect(all.filter(isCall).length).toBeGreaterThanOrEqual(7)
  })

  it("#183 every job here is a `uses:` call on a shared body, so none owes a timeout", () => {
    // build / ci fails any workflow whose jobs are not calls on a
    // chrisgriffin/workflows `_reusable-*.yml`; a plain job, such as a
    // returning bespoke publish workflow, fails here first, naming it.
    const plain = FILES.flatMap(file =>
      jobsIn(file)
        .filter(j => !isCall(j))
        .map(({ id }) => `${file} → ${id}`),
    )
    expect(plain).toEqual([])
    expect(missingIn(WORKFLOWS)).toEqual([])
  })

  it("#107 a .yaml workflow is walked too, naming the file and the job", () => {
    const dir = mkdtempSync(join(tmpdir(), "workflows-"))
    try {
      const uncapped = "jobs:\n  build:\n    runs-on: ubuntu-latest\n"
      writeFileSync(join(dir, "long.yaml"), uncapped)
      writeFileSync(join(dir, "short.yml"), uncapped)
      writeFileSync(join(dir, "notes.txt"), uncapped)
      expect(missingIn(dir).sort()).toEqual([
        "long.yaml → build",
        "short.yml → build",
      ])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it("#107 a timeout of zero, a negative or a fraction is no timeout", () => {
    const text = `
jobs:
  ten:
    runs-on: ubuntu-latest
    timeout-minutes: 10
  zero:
    runs-on: ubuntu-latest
    timeout-minutes: 0
  negative:
    runs-on: ubuntu-latest
    timeout-minutes: -1
  fraction:
    runs-on: ubuntu-latest
    timeout-minutes: 1.5
  quoted:
    runs-on: ubuntu-latest
    timeout-minutes: "10"
`
    expect(missingTimeouts(text)).toEqual([
      "zero",
      "negative",
      "fraction",
      "quoted",
    ])
  })

  it("#107 a job with an empty body is reported by its id", () => {
    expect(missingTimeouts("jobs:\n  empty:\n")).toEqual(["empty"])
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
