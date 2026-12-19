# Plan: Remove the copied code among the modules tests

## Technical context

- jscpd 5.4.3 at `--threshold 0` over the six `__tests__/modules-*` files: 53 clones, 555 duplicated lines on `develop@6c706a9`.
- One copy crosses suites: the contract-order determinism check in `modules-anatomy` and `modules-styles`. It moves to `__tests__/helpers/order-independent.mjs`.
- The rest repeat within a suite: the contract → census → run arrange of each case, and fixtures several cases spell out again. Each becomes a named helper or constant at the top of its suite (`checkWidget`, `checkDesign`, `checkDesignProps`, `checkWithDesign`) or of its `describe`.
- Test-only: the gate is `npm run verify` plus Knip, and the test count stays at 500.

## Surfaces touched

- `__tests__/modules-anatomy.test.js`, `modules-styles.test.js`, `modules-components.test.js`, `modules-tokens.test.js`, and new `__tests__/helpers/order-independent.mjs`.
- No published surface, schema, workflow, ruleset, Routine or cron.
