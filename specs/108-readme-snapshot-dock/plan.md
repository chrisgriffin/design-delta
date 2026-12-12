# Plan: the README says the tool reads a saved snapshot of the design file, and that a skill new in a release needs `dock` run again

## Technical context

- `README.md` line 3: swap "the design file" for "a saved snapshot of the design file", matching § Design tools ("`audit` reads the snapshot `ingest` saves").
- `README.md` § Agent skills: keep "upgrading the package updates them" for linked skills, add that a skill new in a release is linked only once `dock` runs again, then the existing `dock --check` sentence.
- Docs only: no test owed (the build role's docs carve-out); the gate is `npm run verify` plus Knip.

## Surfaces touched

- `README.md` only. `docs/cli.md` § `dock` already states the re-run rule (grep of `docs/` and `skills/` for the old wording: no other copy).
- No published code surface, workflow, ruleset, Routine or cron.
