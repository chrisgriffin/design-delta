# Tasks

## Phase 1: Build

- [x] T001 Point the `cov-cmd-*` suites, `cov-cli-decide`, `cov-cli-mcp-server`, `mcp-truthful`, `verify-checked-nothing` and `scaffold-validates` at `helpers/cli-capture.mjs` instead of their own capture, runner and project wrapper.
- [x] T002 Move each other copy two suites share into one helper module per job, and point both suites at it.
- [x] T003 Fold each suite's in-file copies into named helpers and fixtures.
- [x] T004 Name the shared helpers in `docs/testing.md` § Adding a test.

## Phase 2: Green

- [x] T005 The runnable jscpd line exits 0; the test count matches `develop`; `npm run verify` and Knip pass.
