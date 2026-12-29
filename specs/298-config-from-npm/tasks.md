# Tasks: 298-config-from-npm

- [x] T001 Run the Runnable line on the base and see it exit 1 (red)
- [x] T002 `package.json` and `package-lock.json`: replace `@chrisgriffin/config` with `@chrisgriffinio/config@^1.3.0` from the registry
- [x] T003 `eslint.config.mjs` and `__tests__/cli-dock.test.js`: import the base from `@chrisgriffinio/config/eslint`
- [x] T004 `CLAUDE.md` and `docs/testing.md`: name `@chrisgriffinio/config`
- [x] T005 `npx npm@12 ci` passes with no `allow-git` setting
- [x] T006 Runnable line exits 0; `npm run verify` and Knip green
