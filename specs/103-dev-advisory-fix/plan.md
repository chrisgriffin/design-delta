# Plan: The repo installs with no critical npm advisory

## Technical context

- `npm audit fix` (no `--force`) moves `cross-spawn` from 7.0.6 to 7.1.2 inside the ranges `eslint` and `execa` already declare: a lockfile-only change, one entry.
- No new dependency, no override block: the semver ranges already admit the patched version (build rung 7, the minimal change).
- No test is added: the diff changes no code, workflow, hook, script or skill (`.agents/build.md` act path step 4); the runnable line is the check.

## Surfaces touched

- `package-lock.json` — the `node_modules/cross-spawn` entry moves to 7.1.2.
- none other — dev-only lockfile entry: no published surface (`npm audit --omit=dev` was already 0 and the packed files are unchanged), no workflow, required check, Routine or cron; no doc under `docs/`, the README or `CLAUDE.md` names `cross-spawn` or the audit (grep for `cross-spawn`, `npm audit`).
