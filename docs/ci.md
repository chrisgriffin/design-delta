# CI

The job layout behind `CLAUDE.md` § Verify gate, which states only what a session runs.

## Jobs

`.github/workflows/ci.yml` runs on every PR into `develop`/`main`, and on
pushes to `main` — not `develop`, whose every commit a PR already checked.
Four independent jobs, one of them a required check.

`test_22`, `test_24` and `test_26` are three separate jobs rather than a
`strategy.matrix` on one, because each calls the shared reusable workflow with
its own `node_version` input. `test_24` and `test_26` run on a push to `main`
or a manual run, never on a PR: about 7 billed minutes per PR push for a
version skew that has never differed from 22. The shared workflow skips a push
to `main` by default, since the release PR already checked that tree, so both
pass `skip_main_push: false`: no PR ever ran them, and that push is the only
place they run (#112). The fast checks share one `build` job because GitHub
bills every job rounded up to a whole minute and they did 66 seconds of work
between them.

That job runs `npm run checks`, plus two steps the shared workflow adds from
its inputs, so `npm run verify` does not run them: the `CLAUDE.md` byte budget
(`claude_md_budget`) and Knip (`knip: true`; locally
`npx --yes knip@6.46.1`, configured by `knip.json`). The chain lives once, in
`package.json`'s `checks` script, run cheapest-first so the first failure
fails the job. It was once written out in this workflow and two docs, and a
dropped lint step went unnoticed in all three (#10). It deliberately does not
run `npm run verify`, the local gate, which is `checks` then `npm test`: the
suite already has its own job, `test_22`, and running it inside `build` too
would bill it twice on every PR. `__tests__/ci-workflow.test.js` pins both:
the `build` job's `run:` is the script call, and a PR runs the suite in
exactly one job.

The shared workflow also runs the copied-code check (jscpd) on a pull
request unless a job passes `jscpd: false`. `test_22` passes it, so the check
runs in `build` alone and reports each copy once (#188); the same test pins it.

## Thin stubs

Every job `uses:` the shared `_reusable-node-ci.yml`, hosted in the public
[chrisgriffin/workflows](https://github.com/chrisgriffin/workflows) repo, for
its actual work — 4 jobs, 1 required check, no mirror overhead. Both branch
rulesets require the check by its `<job id> / ci` name directly, rather
than pairing each `uses:` job with a plain job that exists only to keep an
old bare check name alive.

## The required-check list

`build / ci`, plus `Evaluator`, the commit status the PR review gate sets:
the same pair the fleet's shared ruleset requires in every repo, which is why
the fast-checks job is named `build` (#185; it was `checks`, and `test_22`'s check
was required too). `test_22` still runs on every PR, but no ruleset requires it
by name, and the fleet's gate counts only a ruleset's required checks once it
names any, so a red `test_22` no longer blocks a merge on its own: a failing
suite shows on the PR and is the reviewer's to catch. `UNREQUIRED_PR_JOBS` in
the record says so. A `uses:` job skipped by its `if:`
emits no check-run at all, so the push-only `test_24` and `test_26` can never
be required without blocking every PR.

**A ruleset edit has to land _before_ the workflow change that renames or gates
a check**, or every PR blocks forever on a check that can no longer report.
`__tests__/ci-workflow.test.js` locks the job-id-to-check mapping, the
unrequired PR job and the push-only pair against the record in `scripts/ci/required-checks.mjs`.

## Checking the record against the live rulesets

That record is typed in by hand, so a ruleset edit leaves it stale with every
test green. Compare it live:

```bash
GH_TOKEN=<token> node scripts/ci/check-ruleset.mjs
```

It reads every active ruleset on the repo `package.json` names and exits `1`
naming each context the rulesets require that the record does not pin, each
pinned context no ruleset requires, and the ruleset each came from; `0` when
they agree. `GITHUB_TOKEN` works too. The token needs only read access to this
repo's rulesets: `metadata: read` for a fine-grained token or GitHub App, the
`repo` scope for a classic token.

It is deliberately **not** one of the `build` job's commands: every other
command there runs with no token, and a required check that cannot run on a
fork PR is the same class of breakage this script exists to catch. It is run
by hand.
