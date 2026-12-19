# Plan: The copied-code check runs once per pull request, in the build job alone

## Technical context

- `_reusable-node-ci.yml@develop` has a boolean `jscpd` input, default true, that runs the check on a pull request only.
- One line in the `test_22` job's `with:`; a test in `__tests__/ci-workflow.test.js` pins that only `build` scans among pull-request jobs.

## Surfaces touched

- `.github/workflows/ci.yml`, `__tests__/ci-workflow.test.js`, `docs/ci.md`.
- No job id, check name, ruleset, Routine, cron or published surface.
