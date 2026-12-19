# Spec: Keep Node 24/26 running on the push to main once the shared CI skips it

**Issue**: [#112](https://github.com/chrisgriffin/design-delta/issues/112)

## Overview

The shared `_reusable-node-ci.yml` in chrisgriffin/workflows now skips a push to `main` unless its caller passes `skip_main_push: false`, because the release PR already ran the build on that tree. Here `test_24` and `test_26` run only off a pull request, so the push to `main` is the only place Node 24 and 26 are tested. Both jobs opt out of the skip.

## User scenarios

- A release lands on `main` and Node 24 and 26 still run the suite before the package publishes.

## Functional requirements

- FR-001: `test_24` and `test_26` in `.github/workflows/ci.yml` pass `skip_main_push: false`.
- FR-002: A test fails if either push-only job drops the opt-out.

## Success criteria

- [x] After the chrisgriffin/workflows release that carries `skip_main_push` moves `v1`, `test_24` and `test_26` still run on every push to `main`.
- [x] **Runnable:** `grep -c "skip_main_push: false" .github/workflows/ci.yml` prints `2` (it prints `0` on `develop` until this lands).

## Out of scope

- `checks` and `test_22`: both run on the release PR, so the default skip is what they want.
