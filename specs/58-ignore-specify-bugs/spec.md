# Spec: Ignore Spec Kit bug reports under .specify/bugs/

**Issue**: [#58](https://github.com/chrisgriffin/design-delta/issues/58)

## Overview

Spec Kit's bug flow writes its assessment, fix and test reports to `.specify/bugs/<slug>/`. This repo's committed `.gitignore` covers only `.specify/feature.json`, so in a fresh clone those reports show as untracked and can be committed by accident.

## User scenarios

- A build agent runs the bug flow in a clone of this repo; `git status` does not list the reports and `git add -A` does not stage them.

## Functional requirements

- FR-001: The committed `.gitignore` ignores everything under `.specify/bugs/`.
- FR-002: No path tracked under `.specify/` today becomes ignored (none is tracked today).
- FR-003: A test checks both against the committed `.gitignore` alone, so a `.gitignore` laid into the checkout at runtime cannot make it pass.

## Success criteria

- [ ] A bug report under `.specify/bugs/` is ignored by git in a fresh clone. **Runnable:** `git check-ignore -q .specify/bugs/x/assessment.md` exits `0`.
- [ ] Nothing tracked under `.specify/` today stops being tracked.

## Out of scope

- Ignoring the rest of `.specify/`: the issue asks only for the bug reports.
