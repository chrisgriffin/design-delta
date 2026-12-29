# Plan: 298-config-from-npm

## Design

No file is added or moved. The change renames one devDependency and its two import sites:

- `package.json` devDependencies: `@chrisgriffin/config` (git) → `@chrisgriffinio/config` `^1.3.0` (registry); `npm install` rewrites `package-lock.json`.
- `eslint.config.mjs`, `__tests__/cli-dock.test.js`: import `@chrisgriffinio/config/eslint` (the same `./eslint` export, published 1.3.0).
- `CLAUDE.md`, `docs/testing.md`: name the new package.

Reuse: the package is the same configs, already published; no code is written. Searches: `git grep '@chrisgriffin/config'` lists every site.

## Edge cases

| Case                                                         | Behavior                                                                                          | Test              |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- | ----------------- |
| A stale reference to the old name anywhere outside CHANGELOG | the Runnable line fails                                                                           | the Runnable line |
| The new package's eslint export differs from the old         | `npm run lint` and `__tests__/cli-dock.test.js` (which lints generated output with the base) fail | `npm run verify`  |
| npm 12 with no `allow-git`                                   | `npm ci` succeeds, no git dependency in the lock                                                  | `npx npm@12 ci`   |
