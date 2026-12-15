# Spec: Retire publish.yml: the shared release body retries a failed publish

**Issue**: [#183](https://github.com/chrisgriffin/design-delta/issues/183)

## Overview

`.github/workflows/publish.yml` is a bespoke manual `workflow_dispatch` job that retries a failed npm publish. The shared `_reusable-create-github-release.yml` now does that retry (chrisgriffin/workflows#164): its `republish` job runs when the caller's release stub is dispatched from `main`, skipping a version the registry already has, and `build / ci` fails any workflow whose jobs are not `uses:` calls on a shared body. This change deletes `publish.yml` and lets the release stub take a dispatch.

## User scenarios

- A maintainer whose release published nothing runs Create GitHub Release from `main` in the Actions tab, and `main`'s version is published.
- A maintainer reading the docs finds that retry, not a workflow that no longer exists.

## Functional requirements

- FR-001: `.github/workflows/publish.yml` is deleted.
- FR-002: `create-github-release.yml` lists `workflow_dispatch` under `on:`, and its job `if:` passes a dispatch as well as a merged PR.
- FR-003: `CLAUDE.md`, `docs/architecture.md`, `docs/releasing.md` and the tests describe the retry as running the release stub from `main`; `registry-url.test.js` compares the two registry URLs left.
- FR-004: A test fails if any workflow here carries a job that is not a `uses:` call, and a test pins the stub's dispatch trigger and `if:`.

## Success Criteria

- [ ] `.github/workflows/publish.yml` no longer exists, and a test fails if it comes back
- [ ] `create-github-release.yml` takes `workflow_dispatch`, and its job's `if:` lets a dispatch reach the called workflow, pinned by a test
- [ ] No file outside `specs/` and `CHANGELOG.md` names `publish.yml`
- [ ] **Runnable:** `npm run verify` passes
- [ ] **Verify:** `git grep -n publish.yml -- . ':!specs' ':!CHANGELOG.md'` prints nothing

## Out of scope

- `CHANGELOG.md` and earlier `specs/` history; the shared workflow itself (chrisgriffin/workflows#164).
