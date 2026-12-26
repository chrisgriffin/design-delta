# Plan

The shared release workflow does the work; this repo grants the permission and documents the npm side.

## Design

- `.github/workflows/create-github-release.yml` and `docs/releasing.md`. No new code.

## Edge cases

- The package has no trusted publisher yet, or it expired: the shared workflow publishes with `NPM_TOKEN` and warns. Tested there.

## Surfaces touched

- `docs/releasing.md` — how the package is published, the npmjs.com setting, the first publish
