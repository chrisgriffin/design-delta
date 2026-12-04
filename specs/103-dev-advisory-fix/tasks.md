# Tasks

## Phase 1: Build

- [x] T001 Run `npm audit fix` (no `--force`) so `package-lock.json` resolves `cross-spawn` to a patched 7.x.

## Phase 2: Green

- [x] T002 `npm ci && npm audit --audit-level=high` exits 0; `npm run verify` and Knip pass.

## Phase 3: Surfaces

- [x] T003 `package-lock.json` — confirm the diff is the one `cross-spawn` entry and nothing else.
