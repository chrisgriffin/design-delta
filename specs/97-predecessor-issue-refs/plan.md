# Plan: Code comments, test names and docs cite no issue number from the predecessor repository

## Technical context

- 11 lines on `develop` (`d37a14b`) match the runnable grep: 6 cite `issue #117`, 3 cite `#142`, 1 cites `(issue #88)` (config.mjs carries two `#117` lines). Five more cite the same issues in forms that grep misses (wrapped, capitalised or bare `#117`; the spike's `#88` twice in `plan.mjs`) and are reworded the same way.
- `#117` becomes "the framework-adapter change", the description the issue gives it; `frameworks.mjs` keeps its date.
- `#142` keeps its date, 2026-08-06, and the "mission-scope boundary" reason the surrounding text already gives.
- ADR-003's `(issue #88)` is dropped: "The gather-determinism spike" already names it.
- Comments, a `describe` title and docs only: no test owed (the build role's docs-and-comments carve-out); the gate is `npm run verify` plus Knip.

## Surfaces touched

- `src/cli/commands/audit.mjs`, `src/cli/commands/lint.mjs`, `src/core/config.mjs`, `src/sources/frameworks.mjs`, `src/sources/react/adapter.mjs`, `src/sources/react/extract.mjs`, `src/providers/figma/agent/plan.mjs`: comments only.
- `__tests__/sources-frameworks.test.js` (a `describe` title), `__tests__/core-config.test.js`, `__tests__/docs-parity.test.js`, `__tests__/layering.test.js`: comment and test-name text only.
- `docs/spikes/lint-rule-mapping.md`, `docs/adr/ADR-003-figma-provider.md`: prose only, outside any fleet block.
- No published code surface, schema, workflow, ruleset, Routine or cron.
