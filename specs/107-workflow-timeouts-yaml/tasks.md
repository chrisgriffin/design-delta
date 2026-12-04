# Tasks

## Phase 1: Build

- [ ] T001 Add failing cases to `__tests__/workflow-timeouts.test.js`: a `.yaml` file in a temporary workflows directory with an uncapped job is reported as `<file> → <job>`; `0`, `-1`, `1.5` and `"10"` are reported missing; a job with an empty body is reported by id.
- [ ] T002 Read `.yml` and `.yaml` through `workflowFiles(dir)` and `missingIn(dir)`, used by the real walk too.
- [ ] T003 Count a cap only when it is a positive whole number; guard `isCall` against a null body.

## Phase 2: Green

- [ ] T004 The runnable line prints at least `1 passed`; `npm run verify` and Knip pass.

## Phase 3: Surfaces

- [ ] T005 `__tests__/workflow-timeouts.test.js` — the only surface; `docs/testing.md` re-read and still true.
