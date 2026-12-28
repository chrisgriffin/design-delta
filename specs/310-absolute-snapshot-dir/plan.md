# Plan: Use an absolute `paths.snapshotDir` as given

## Technical context

- `node:path`'s `resolve(root, dir, file)` keeps an absolute `dir` and joins a relative one onto `root`; `gather` already builds its raw directory that way. The other commands use `join`, which never keeps an absolute segment.

## Design

- No new file in `src/`: each `join(root, snapshotDir, …)` in `src/cli/commands/{ingest,audit,snapshot,lint,observe}.mjs` and `src/cli/rendered-pages.mjs` becomes `resolve(…)`. Reuses: `node:path`'s `resolve`, as `gather.mjs` does. Searched `src/` for `snapshotDir`: no shared helper builds the path.
- `__tests__/cli-snapshot-dir-absolute.test.js` — each command against an absolute and a relative `snapshotDir`. Placed by: `CLAUDE.md`, tests live in `__tests__/`. Reuses: `runMain`, `makeTempRoot`, `removeTempRoot`, the stub-browser pattern of `rendered-out-of-date.test.js`.

## Edge cases

- an absolute `snapshotDir` outside the root — read and written there, nothing created under the root. Test: cli-snapshot-dir-absolute › each command, absolute
- a relative `snapshotDir` — under the root, as before. Test: cli-snapshot-dir-absolute › each command, relative
- an unreadable snapshot at the absolute path — the reason names that path. Test: cli-snapshot-dir-absolute › audit, snapshot and lint

## Surfaces touched

- `schema/config.schema.json` `snapshotDir` description, `docs/config-reference.md` regenerated, `CHANGELOG.md` via the release.
