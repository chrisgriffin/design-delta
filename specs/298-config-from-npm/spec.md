# Spec: Install the shared configs from npm as @chrisgriffinio/config

Issue: https://github.com/chrisgriffin/design-delta/issues/298

## Problem

The repo installs its shared lint configs from git (`github:chrisgriffin/config#v1`). npm 12 refuses a git dependency unless the project allows it. The same configs are on npm as `@chrisgriffinio/config` from 1.3.0.

## Success criteria (Done means, verbatim)

1. `package.json` takes `@chrisgriffinio/config` from the npm registry at 1.3.0 or later, and `@chrisgriffin/config` is gone from it and from `package-lock.json`.
2. `eslint.config.mjs` and `__tests__/cli-dock.test.js` import their base from `@chrisgriffinio/config`.
3. `CLAUDE.md` and `docs/testing.md` say the lint rules come from `@chrisgriffinio/config`.
4. `npm ci` passes on npm 12 with no `allow-git` setting.
5. **Runnable:** `grep -q '"@chrisgriffinio/config"' package.json && ! git grep -q '@chrisgriffin/config' -- ':!CHANGELOG.md'` exits 0.

## Out of scope

- Any formatting, lint or type rule change.
- `.prettierrc` (#111).
