# Plan: Knip's findings cleared and the knip input on

- Un-export the five exports nothing imports: `isRuleDescriptor` (`__tests__/helpers/rule-arrays.mjs`), `SYNTHETIC_REPORT` (`__tests__/helpers/synthetic-project.mjs`), `SKILL_STUB_RELATIVE_PATH` and `checkTemplateFile` (`src/cli/commands/dock.mjs`), `validateAnswers` (`src/core/decisions.mjs`).
- `knip.json`: the changelog preset as an entry, `__tests__/fixtures/**` (read by path), and `@jest/globals`. No file-wide issue ignore.
- Each `export const FLAG_SPEC` in `src/cli/commands/*.mjs` carries `/** @public */`: `__tests__/skills.test.js` reads it by a dynamic import Knip cannot follow. Tagging the export, not the file, keeps every other unused export in a command file reported.
- `.github/workflows/ci.yml`: `knip: true` on the `checks` job.
- `CLAUDE.md` § CI and `docs/ci.md`: the `checks` job also runs Knip, in CI only.

## Surfaces touched

- `.github/workflows/ci.yml` (the `checks` job gains a Knip step; the job id and its required check name are unchanged), `knip.json`.
- `__tests__/helpers/rule-arrays.mjs`, `__tests__/helpers/synthetic-project.mjs`, `src/cli/commands/dock.mjs`, `src/core/decisions.mjs`, and a JSDoc tag on `FLAG_SPEC` in every `src/cli/commands/*.mjs`.
- `CLAUDE.md`, `docs/ci.md`.
- No published export, file, dependency or CLI behaviour changes.
