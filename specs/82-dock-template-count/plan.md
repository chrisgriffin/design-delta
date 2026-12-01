# Plan: docs/cli.md's dock section gives the template count its own list gives

## Technical context

- `dock` writes the hook, `skills/design-delta-verify/SKILL.md`, and `linkedStubTemplates()`: the router stub plus one per `LINKED_SKILLS` entry (eight), eleven files in all (`src/cli/commands/dock.mjs`).
- Drop the number from "Writes nine generic templates" rather than write "eleven": the list beside it already enumerates every file, and the number is the part that went stale.
- Rejoin the procedure-stub list and the linked-stubs exception list with commas and one final "and".
- Docs only: no test owed (the build role's docs carve-out); the gate is `npm run verify` plus Knip.

## Surfaces touched

- `docs/cli.md` § `dock` only. No other doc states a template count (grep of `README.md`, `docs/`, `skills/`).
- No published code surface, workflow, ruleset, Routine or cron.
