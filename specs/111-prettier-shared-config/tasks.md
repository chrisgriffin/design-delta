# Tasks: Prettier settings from @chrisgriffinio/config

## Phase 1: tests

- [x] T001 Write `__tests__/prettier-config.test.js` › `reads the shared Prettier config, with no local override`, seen failing on `develop`

## Phase 2: change

- [ ] T002 Add `"prettier": "@chrisgriffinio/config/prettier"` to `package.json`; delete `.prettierrc`
- [ ] T003 `npx prettier --write .`; confirm no word changes and `action.yml` parses to the same YAML

## Phase 3: surfaces

- [ ] T004 `docs/testing.md` and `CLAUDE.md` — confirm no stale line about `.prettierrc`
