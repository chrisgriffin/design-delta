# Plan: The workflow-timeouts test checks every workflow file, .yaml included, and refuses a timeout that is not a positive whole number

## Technical context

- Test-only change to `__tests__/workflow-timeouts.test.js`; `js-yaml` already parses each file (no new dependency).
- The filter becomes `/\.ya?ml$/` and moves into `workflowFiles(dir)`; `missingIn(dir)` returns `<file> → <job>` for one directory, so the real walk and a temporary-directory fixture share one code path.
- `isCall` guards the body before `in`: `job !== null && typeof job === "object" && "uses" in job`.
- `isCapped(t)`: `Number.isInteger(t) && t > 0`.
- Open incidents (`production dependency advisories could not be read`) touch no file here.

## Surfaces touched

- `__tests__/workflow-timeouts.test.js` — the walk, the two predicates, and three new cases.
- none other — a test-only change: no published surface, workflow, required check, Routine or cron; `docs/testing.md` says the test pins "every `timeout-minutes`", still true.
