# Tasks

## Phase 1: Build

- [x] T001 Move the capture, project and chdir helpers every CLI suite copied into `__tests__/helpers/cli-capture.mjs`, and point each suite at it.
- [x] T002 Share the remaining cross-suite copies: io capture (`decide`, `verify`, `dock`, `init`), the temp-root write (`init`, `init-detect`), the contracted button (`snapshot`, `movers`), and the audit/staged pair.
- [x] T003 Fold each suite's in-file copies into named helpers: `audit`, `staged`, `scaffold`, `ingest`, `gather`, `is-new`, `query`, `lint`, `impact`, `movers`, `decide`, `init`, `audit-contract-scope`.

## Phase 2: Green

- [x] T004 The runnable jscpd line exits 0; the test count matches `develop`; `npm run verify` and Knip pass.
