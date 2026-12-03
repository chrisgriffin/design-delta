# Tasks

## Phase 1: Build

- [x] T001 Replace the `issue #117` citations in `src/` and `__tests__/` with "the framework-adapter change".
- [x] T002 Drop the `#142` number in `src/cli/commands/lint.mjs`, `__tests__/docs-parity.test.js` and `docs/spikes/lint-rule-mapping.md`, keeping the date and reason.
- [x] T003 Drop `(issue #88)` from `docs/adr/ADR-003-figma-provider.md`.
- [x] T005 Reword the `#117` and `#88` citations the runnable grep's form misses: wrapped `(issue` / `#117)` in `src/sources/react/extract.mjs`, `Issue #117` in `__tests__/sources-frameworks.test.js`, bare `(#117)` in `__tests__/layering.test.js`, and the gather-determinism spike's `#88` twice in `src/providers/figma/agent/plan.mjs`; `grep -rnE "#(117|142|88)\b" src __tests__ docs` prints nothing.

## Phase 2: Green

- [x] T004 The runnable line prints `0`; `npm run verify` and Knip pass.
