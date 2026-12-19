# Tasks

## Phase 1: Build

- [x] T001 Pin `@terrazzo/parser` and `@terrazzo/token-tools` to 2.11.0 exactly.
- [x] T002 Diff `censusTokens` and `censusTokenLint` output over every `__tests__/fixtures/*.json` on 2.5.0 and 2.11.0.
- [x] T003 Move the #53 unreadable-value cases onto string durations; add a #145 case that a string dimension and a border built on one get a CSS value.
- [x] T004 Fix the comments in `src/sources/code.mjs` and the passage in `docs/cli.md` that named a string dimension as unreadable.

## Phase 2: Green

- [x] T005 The runnable line exits 0; `npm run verify` and Knip pass.
