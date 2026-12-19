# Tasks

## Phase 1: Build

- [x] T001 Write `__tests__/sarif-locations.test.js`: component, element and token uris, `data.file`/`data.line` precedence, rule descriptions, and the command's lint results.
- [x] T002 `renderFindingsSarif` takes `ruleDescriptions` and `locations`; resolves a uri per FR-001..FR-003 and carries descriptions per FR-004.
- [x] T003 `report` gathers lint findings, rule descriptions and locations when `sarif` is requested (FR-005).
- [x] T004 Update `docs/report-structure.md` and `docs/cli.md` for the new uri, descriptor and lint behavior.

## Phase 2: Green

- [x] T005 The runnable line passes; `npm run verify` and Knip pass.
