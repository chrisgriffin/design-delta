# Tasks

## Phase 1: Build

- [x] T001 Write `__tests__/mcp-registry.test.js` red: schema validity, name and repository, the npm package entry, `mcpName`, the release stub's inputs, and the sync script's rewrite and failure.
- [x] T002 Add `server.json` and `package.json`'s `mcpName` (FR-001, FR-002).
- [x] T003 Add `scripts/sync-server-json.mjs` and wire it into `release-pr.yml` (FR-003).
- [x] T004 Update `docs/releasing.md` and `docs/cli.md`.

## Phase 2: Green

- [x] T005 The runnable line's tests pass; `npm run verify` and Knip pass.
