# Tasks

## Phase 1: Build

- [x] T001 Add a case to the `PUSH_ONLY` loop in `__tests__/ci-workflow.test.js` asserting `skip_main_push: false`; it fails red on `develop`.
- [x] T002 Pass `skip_main_push: false` on `test_24` and `test_26` in `.github/workflows/ci.yml`.
- [x] T003 Say why in `docs/ci.md` § Jobs.

## Phase 2: Green

- [x] T004 The runnable line prints `2`; `npm run verify` and Knip pass.
