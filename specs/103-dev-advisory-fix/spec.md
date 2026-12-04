# Spec: The repo installs with no critical npm advisory

**Issue**: [#103](https://github.com/chrisgriffin/design-delta/issues/103)

## Overview

A clean install of `develop` reports one critical advisory: `cross-spawn` 7.0.6 (GHSA-m6qr-m48x-3xhh, GHSA-ghv9-86vm-4v8m), a dev dependency that arrives through `eslint` and through `jest` → `jest-changed-files` → `execa`. The published package is not affected (`npm audit --omit=dev` reports 0). Both parents accept `cross-spawn@^7.0.x`, so a patched 7.x resolves in the lockfile with no `package.json` change.

## User scenarios

- A maintainer running `npm ci && npm audit` on a fresh checkout sees no high or critical advisory.
- The verify gate passes on the updated dependency tree exactly as before.

## Functional requirements

- FR-001: `package-lock.json` resolves `cross-spawn` to a version outside every advisory's affected range.
- FR-002: No `package.json` dependency or version changes; no source file changes.

## Success criteria

- [ ] A clean install reports no high or critical advisory.
- [ ] `npm run verify` still passes.
- [ ] **Runnable:** `npm ci && npm audit --audit-level=high` exits 0 (exits 1 on `develop`, reporting `1 critical severity vulnerability` in `cross-spawn 7.0.0 - 7.0.6`).

## Out of scope

- Turning on Dependabot alerts for this repo (a repo setting, not a diff).
