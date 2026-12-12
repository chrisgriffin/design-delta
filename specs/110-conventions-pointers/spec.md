# Spec: Pointers to `.agents/_conventions.md` name the laid docs that now hold its rules

Issue: #110

## Overview

The build loop no longer lays the fleet's conventions doc; its rules now live in docs it does lay. `CLAUDE.md` still names the retired doc beside `build.md`, so that pointer leads nowhere. It names the laid docs that hold those rules instead: `build.md` (spec, branch, PR, and the CI-stub coupling in § Fleet surfaces) and `issue-filing.md` (commits, in § Outbound + trail).

## Success criteria

The issue's `Done means` (#110), verbatim:

- [x] No live doc or comment in this repo names the retired conventions doc; each pointer names the laid doc that now holds the rule. Spec folders, which record history, are left as they are.
- [x] **Runnable:** `git grep -n "_conventions\.md" -- . ':!specs' ':!CHANGELOG.md'` prints nothing and exits 1.

## Out of scope

- Spec folders and `CHANGELOG.md`, which record history.
- Restating any fleet rule in `CLAUDE.md`.
