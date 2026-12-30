# Plan: Prettier settings from @chrisgriffinio/config

## Technical context

Prettier 3 resolves a `"prettier"` key in `package.json` naming a package export; `@chrisgriffinio/config@^1.3.0` (a devDependency since #298) exports `./prettier` → `prettier.json` with `proseWrap: "never"` and `preserve` overrides for files the fleet keeps hand-wrapped. Prettier picks `.prettierrc` over the `package.json` key, so the file must go.

## Design

- none — the change edits `package.json`, deletes `.prettierrc` and reformats files that exist; it adds and moves no file.

## Edge cases

- `.prettierrc` re-added later — Prettier would prefer it and silently drop the shared settings. Test: `__tests__/prettier-config.test.js` › `reads the shared Prettier config, with no local override`
- A reformat that changes a word — refused before commit: every changed file's text, with whitespace, `>` blockquote markers and table padding stripped, matches `develop`'s. A one-time check of a one-time reformat, recorded in the PR, not a standing test.
- `action.yml` reformatted — must parse to the same YAML. Checked with `js-yaml` before and after; `scripts/ci/check-action.sh` and `__tests__/docs-parity.test.js` keep running on it.
- Files in `.prettierignore` (`package.json`, generated docs) — untouched by `--write`; `.prettierignore` unchanged.

## Surfaces touched

- `docs/testing.md` — checked: names `.prettierignore`'s carve-outs, which do not change; no line names `.prettierrc`.
- `CLAUDE.md` — already says Prettier reads `@chrisgriffinio/config`; no change.
- Published surface — none: `.prettierrc` was never in `files`.
