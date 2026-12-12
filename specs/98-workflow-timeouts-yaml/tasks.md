# Tasks

## Phase 1: Build

- [x] T001 Add an inline-fixture case: a job with no `timeout-minutes` and a job with only a step-level one are reported; a capped job and a `uses:` call are not.
- [x] T002 Parse each workflow with `js-yaml` in `__tests__/workflow-timeouts.test.js`, replacing the indentation regexes.
- [x] T003 Rewrite the comment to give only reasons true of the repo today; drop the `ponytail:` line.
- [x] T005 Reword the sibling comments in `ci-workflow.test.js`, `registry-url.test.js` and `docs-parity.test.js` that cited this test's "no YAML parser" reasoning.

## Phase 2: Green

- [x] T004 The runnable line prints `0`; `npm run verify` and Knip pass.
