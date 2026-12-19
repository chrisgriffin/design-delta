# Plan: Give the owner every CLAUDE.md in CODEOWNERS

## Approach

- `.github/CODEOWNERS`: `CLAUDE.md @chrisgriffin` in a block after the unowned exceptions (the last matching pattern wins, and `*.md` frees every Markdown file before it). Unanchored, so GitHub matches it at any depth.
- `__tests__/codeowners.test.js`: fails unless that exact rule is there and comes after the unowned exceptions. The root `CLAUDE.md` exists, so the existing path check still holds for it.
- Docs: `docs/testing.md` name the new rule beside the test.
- Build minimal: one line and one assertion; no dependency.

## Surfaces touched

- `.github/CODEOWNERS`, `__tests__/codeowners.test.js`, `docs/testing.md`.
- No fleet-surface row applies: no workflow trigger or cron, no published surface, no directory added or renamed, no secret.
