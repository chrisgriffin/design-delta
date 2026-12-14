# Plan: design-delta installs as a Claude Code plugin from its own marketplace file

## Technical context

- Claude Code's marketplace reference: with no `plugin.json`, the marketplace entry is the plugin's manifest; for an entry whose `source` is the marketplace root, a `skills` list loads only the listed directories. Listing them is how `design-delta-doctor` stays out.
- Checked by hand in a scratch config: `claude plugin validate .` passes, and after `claude plugin marketplace add <checkout>` and `claude plugin install design-delta@design-delta`, `claude plugin details` shows the nine listed skills and no doctor.
- The test reads the list against `skills/` and against `dock`'s `LINKED_SKILLS`, so the plugin and `dock` give a consumer the same set. No new dependency.
- No `version` on the entry: Claude Code falls back to the commit, and `release-pr.yml` needs no new sync step.

## Surfaces touched

- `.claude-plugin/marketplace.json` — new.
- `__tests__/plugin-marketplace.test.js` — new.
- `README.md` § Agent skills — the install lines.
- `docs/architecture.md` — the new file in the layout list.
- not the npm package: `.claude-plugin/` is outside `files`, so `check-package.sh` is unchanged. No workflow, required check, Routine or cron.
