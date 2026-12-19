# Plan: #151 dock writes an AGENTS.md section

## Approach

All in `src/cli/commands/dock.mjs`, beside the templates it already renders:

- `renderAgentsMdSection()` renders the section, markers included, from `LINKED_SKILLS` and `skillRelativePath`, so a new packaged skill reaches it with no second list.
- `planAgentsMd(existing)` decides the action (`missing`, `stale`, `up-to-date`, `broken`) and the next file text: splice between the markers, or append after a blank line, in the file's own line endings. Comparison reuses `sameText`, so CRLF from a checkout is not drift.
- `runDock` reports it as `agentsMd` beside `files` in the payload and the human output; `--check` counts `missing`, `stale` and `broken` as drift.

Why a separate `agentsMd` field rather than an entry in `files`: `files` holds the templates under `--dir`; `AGENTS.md` is at the root, is consumer-owned, and has its own `broken` action.

## Surfaces touched

- `dock` command (published surface) → `docs/cli.md` § `dock`, `README.md`, `action.yml`'s `check-skills` description and `docs/github-action.md`'s table row. CHANGELOG is written by the release from the commit.
