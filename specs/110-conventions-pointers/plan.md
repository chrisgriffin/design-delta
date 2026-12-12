# Plan: Pointers to `.agents/_conventions.md` name the laid docs that now hold its rules

## Approach

- `CLAUDE.md` line 8, the only live pointer `git grep` finds: name `issue-filing.md` in place of the retired doc. The parenthesis lists spec, branch, commit, PR and the CI-stub coupling; `build.md` holds the first, second and fourth and § Fleet surfaces holds the coupling, and `issue-filing.md` § Outbound + trail holds commits.
- Build minimal: one line; no code, so no test (docs alone are exempt).

## Surfaces touched

- `CLAUDE.md`.
- No fleet-surface row applies: no workflow trigger or cron, no published surface, no directory added or renamed, no secret. The word count is unchanged, so the `CLAUDE.md` budget holds.
