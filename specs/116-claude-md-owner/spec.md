# Spec: Give the owner every CLAUDE.md in CODEOWNERS

Issue: #116

## Overview

The owner keeps every `CLAUDE.md`, the instructions agents follow in this repo. `.github/CODEOWNERS` gets an unanchored `CLAUDE.md @chrisgriffin` rule so it covers the file at any depth, placed after the merge lane's exceptions because the last matching pattern wins and `*.md` would otherwise free it.

## Success criteria

The issue's `Done means` (#116), verbatim:

- [x] `.github/CODEOWNERS` gives `@chrisgriffin` every `CLAUDE.md`, at any depth, through an unanchored `CLAUDE.md @chrisgriffin` rule after the unowned exceptions, so `*.md` no longer frees it.
- [x] A test fails when `.github/CODEOWNERS` has no unanchored `CLAUDE.md @chrisgriffin` rule, or has it before the unowned exceptions.
- [x] `npm run verify` and `npx --yes knip@6.46.1` pass.
- [x] **Runnable:** `grep -qxF 'CLAUDE.md @chrisgriffin' .github/CODEOWNERS` exits 0 (it exits 1 on `develop`).

## Out of scope

- Any other rule in `.github/CODEOWNERS`.
