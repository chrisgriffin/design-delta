# Plan: Ignore Spec Kit bug reports under .specify/bugs/

## Technical context

- `.gitignore`: add `.specify/bugs/` beside the existing `.specify/feature.json` entry, under the same Spec Kit comment.
- Test `__tests__/gitignore.test.js`: copy the committed `.gitignore` into a fresh temp repo (`git init` from an empty template, so an empty `info/exclude`; every `GIT_*` env key stripped and global and system config off, so no other repo or config leaks in; `core.excludesFile` off) and run `git check-ignore` there, so only the committed rules count. Asserts the bug-report path is ignored and every `git ls-files .specify` path is not.
- Rungs: one line of `.gitignore`, stock `git`; no dependency.

## Surfaces touched

- `.gitignore` — one new rule.
- `docs/testing.md` lists test files by step, not by name; no doc names `.specify/bugs/` or this rule, so none is stale.
- none — no published export, file, `bin`, workflow, ruleset, vault note, Routine or cron.
