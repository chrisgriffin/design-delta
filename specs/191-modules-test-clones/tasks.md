# Tasks

## Phase 1: Build

- [x] T001 Move the determinism check `modules-anatomy` and `modules-styles` both copied into `__tests__/helpers/order-independent.mjs`, and point both suites at it.
- [x] T002 Fold each suite's in-file copies into named helpers and fixtures: `anatomy`, `styles`, `components`, `tokens`.

## Phase 2: Green

- [x] T003 The runnable jscpd line exits 0; the test count matches `develop` (500); `npm run verify` and Knip pass.
