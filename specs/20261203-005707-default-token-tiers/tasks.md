# Tasks: Token tiers have defaults, and an unused component token is an error

## Phase 1: Foundation

- [ ] T001 Write failing tests in `__tests__/token-tiers.test.js`
- [ ] T002 Add `src/core/tiers.mjs` and default `tiers` in `src/core/config.mjs`

## Phase 2: Rules

- [ ] T003 Tier checks read folders and defaults in `src/modules/lint.mjs` and `src/cli/commands/lint.mjs`
- [ ] T004 Add `tokens/component-token-unreferenced` and the `warn` defaults in `src/modules/tokens.mjs`
- [ ] T005 Handle the new rule in `src/cli/commands/audit.mjs`, `src/cli/commands/map.mjs`, `src/core/health-score.mjs`, `src/core/piles.mjs`, `src/core/recommendations.mjs`, and comments in `src/core/exemptions.mjs`
- [ ] T006 Update existing tests for the new default severities

## Phase 3: Surfaces

- [ ] T007 Published surface: name the new rule, the two changed severities and the default tiers in the PR body
- [ ] T008 Migration: name in the PR body what a consumer sees and how to reverse it
- [ ] T009 `schema/config.schema.json` descriptions and regenerated `docs/config-reference.md`
- [ ] T010 Regenerated `docs/rules.md`
- [ ] T011 `docs/cli.md`, `docs/report-structure.md`, `docs/deferred-rules.md`
- [ ] T012 `skills/design-delta-token/SKILL.md`
- [ ] T013 `docs/adr/ADR-006-default-token-tiers.md` and `docs/adr/README.md`
