# Tasks

## Phase 1: Build

- [x] T001 Write `__tests__/action-outputs.test.js` red: the input, the outputs, the summary, the pin.
- [x] T002 Add `scripts/action/verify-summary.mjs`.
- [x] T003 `action.yml`: `working-directory`, outputs, the verify step through the script, the SARIF path output, the SHA pin.
- [x] T004 `scripts/ci/check-action.sh`: `--json` in `VERIFY_CMD`, JSON assertions, the summary script run against the tarball.
- [x] T005 `docs/github-action.md`: the new input, Outputs, Job summary.

## Phase 2: Green

- [x] T006 The runnable line passes; `npm run verify` and Knip pass.
