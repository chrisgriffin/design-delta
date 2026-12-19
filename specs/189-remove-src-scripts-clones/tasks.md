# Tasks

## Phase 1: Build

- [x] T001 `parseCommandFlags` in `src/cli/flags.mjs`, used by the 16 subcommands that repeated the error loop; a test in `__tests__/cli-main.test.js`.
- [x] T002 `createEmitter` in `src/core/rules.mjs`, used by `anatomy` (both checkers), `components` and `styles`; a test in `__tests__/core-rules.test.js`.
- [x] T003 `sortById` in `src/core/findings.mjs`, used by `anatomy`, `components`, `styles` and `tokens`; a test in `__tests__/core-findings.test.js`.
- [x] T004 `loadParseableDocument` in `src/sources/code.mjs` for `censusTokens` and `censusTokenLint`, its reasons moved into its docblock.
- [x] T005 `jsx.mjs` imports `extract.mjs`'s `compilerOptions`; its module comment no longer claims a deliberate duplicate.
- [x] T006 `fileLines` shared by `dock`'s two human renderers.
- [x] T007 `scripts/ci/pack-install.sh`, sourced by `check-action.sh` and `check-package.sh`; `docs/architecture.md` names it.

## Phase 2: Green

- [x] T008 The runnable line exits 0; `npm run verify` and Knip pass.
