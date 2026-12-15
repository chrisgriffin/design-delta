# Tasks

## Phase 1: Build

- [x] T001 Delete `.github/workflows/publish.yml`.
- [x] T002 Add `workflow_dispatch` to `create-github-release.yml` and let a dispatch past its job `if:`; reword its comment.
- [x] T003 Pin the dispatch trigger and `if:` in `workflow-stubs.test.js`.
- [x] T004 Replace `workflow-timeouts.test.js`'s plain-job floor with a test that every job is a `uses:` call.
- [x] T005 Drop the third site from `registry-url.test.js`; update `CLAUDE.md`, `docs/architecture.md` and `docs/releasing.md`.

## Phase 2: Green

- [x] T006 The verify line prints nothing; `npm run verify` and Knip pass.
