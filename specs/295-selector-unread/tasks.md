# Tasks

## Phase 1: Red

- [ ] T001 Write `__tests__/styles-unread.test.js`: `:focus-within` and `.other` reported, bound states and named classes silent, `:not()`/`:global()` and structural pseudo-classes silent, an unmapped root silent, a raised severity, and the issue's `audit --json` case; prove it red.

## Phase 2: Build

- [ ] T002 Register `styles/selector-unread` and add the pass to `runStylesCheck`.
- [ ] T003 Place it in the review pile, give it a recommendation, regenerate `docs/rules.md`, and say it in the authoring guide.

## Phase 3: Green

- [ ] T004 The runnable line exits 0; `npm run verify` and Knip pass.
