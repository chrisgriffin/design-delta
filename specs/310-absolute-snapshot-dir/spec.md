# Spec: Use an absolute `paths.snapshotDir` as given

**Issue**: [#310](https://github.com/chrisgriffin/design-delta/issues/310)

## Overview

`ingest`, `audit`, `snapshot`, `lint` and `observe` build the snapshot path with `join(root, snapshotDir, …)`, which turns an absolute `snapshotDir` into a directory under the project root. A relative one resolves against the root, as it should.

## User scenarios

- A project keeps its snapshots outside the repo, at an absolute path: `ingest` and `observe` write there, and `audit`, `snapshot` and `lint` read from there.
- A project with a relative `snapshotDir` sees no change.

## Functional requirements

- FR-001: Every command that reads or writes a snapshot resolves `paths.snapshotDir` against the project root, so an absolute one is kept as given.
- FR-002: The schema's `snapshotDir` description says so.

## Success criteria

- [ ] `observe`, `ingest`, `audit`, `snapshot`, `lint` and `gather` read and write an absolute `paths.snapshotDir` exactly as given, and still resolve a relative one against the project root.
- [ ] The `snapshotDir` description in `schema/config.schema.json` says an absolute path is used as given, and `docs/config-reference.md` is regenerated from it.
- [ ] A test covers both shapes and fails on `develop`.
- [ ] **Runnable:** `npm test -- __tests__/cli-snapshot-dir-absolute.test.js` exits 0 (the work adds this test file; on `develop` Jest finds no tests and exits 1).

## Out of scope

- Every other `paths.*` key: the issue names only `snapshotDir`.
