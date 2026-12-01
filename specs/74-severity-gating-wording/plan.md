# Plan: The rule reference says warn and review findings gate only under verify --fail-on

## Technical context

- Reword the three strings in `SEVERITY_DESCRIPTIONS` (`src/core/findings.mjs`); only `verify` takes `--fail-on` (`src/cli/commands/verify.mjs`), and `lint` always exits 0 (`src/cli/commands/lint.mjs`), so `error` drops `lint` from its list.
- Regenerate `docs/rules.md` with `node scripts/generate-rules-reference.mjs`.
- Copy the same words into `docs/report-structure.md` § Severities.
- Test in `__tests__/rules-reference.test.js`: no description says "never gating", `warn`/`review` name `verify --fail-on`, `error` says "by default" and drops `lint`, and the report-structure table carries each description verbatim.

## Surfaces touched

- `docs/rules.md` (generated) and `docs/report-structure.md`: the two docs that render the severities; `skills/design-delta/SKILL.md` already words it correctly.
- No published code surface changes shape: the descriptions are prose.
- No workflow, ruleset, vault note, Routine or cron.
