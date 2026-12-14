# Plan: Cover every statement, branch, function and line, and fail the suite below 100%

## Technical context

- Jest's built-in `collectCoverage`, `collectCoverageFrom` and `coverageThreshold` (build rung 4): no new dependency.
- `collectCoverage: true` in `jest.config.mjs` rather than a `--coverage` flag in the `test` script, so a bare `npx jest` and CI's `npm test` enforce the same bar.
- Reporters `text-summary` (one short block in the log) and `json-summary` (machine-readable per-file gaps under the gitignored `coverage/`).
- Tests are added per layer (`scripts/`, `src/cli/`, `src/core/` + `src/spec/`, `src/modules/` + `src/providers/`, `src/sources/`), reusing each layer's existing test file and fixtures where one exists.
- Unreachable code (a guard no caller can trip) is deleted and named on the PR's `Removed:` line; nothing is ignored.

## Surfaces touched

- `jest.config.mjs` — coverage collection and threshold.
- `__tests__/` — new and extended cases.
- `src/`, `scripts/` — only deletions of unreachable code, each named in the PR.
- `docs/testing.md` — states the 100% bar and where it lives.
- none other — no published surface, schema, workflow, required check, Routine or cron changes; CI's `test_22` already runs `npm test`.
