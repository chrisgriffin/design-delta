# Spec: The copied-code check runs once per pull request, in the build job alone

**Issue**: [#188](https://github.com/chrisgriffin/design-delta/issues/188)

## Overview

`ci.yml`'s `test_22` job calls the shared Node CI body beside `build`, and that body's copied-code check (chrisgriffin/workflows#170) is on by default, so a pull request scans twice and reports each copy twice. `test_22` passes `jscpd: false`, so the check runs in `build` alone.

## Functional requirements

- FR-001: `test_22` passes `jscpd: false`; `build` keeps the default.
- FR-002: No job id or check name changes.
- FR-003: `__tests__/ci-workflow.test.js` fails when any pull-request job other than `build` runs the check.

## Success criteria

- [x] On a pull request, the copied-code check runs in the `build` job and in no other.
- [x] No job or check name changes.
- [x] **Runnable:** `grep -c 'jscpd: false' .github/workflows/ci.yml` prints 1 (prints 0 and exits 1 today).

## Out of scope

- `test_24` and `test_26`: they never run on a pull request, where the check runs.
