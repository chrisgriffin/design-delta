# Tasks: 298-config-from-npm

- [ ] T001 Run the Runnable line on the base and see it exit 1 (red)
- [ ] T002 `package.json` and `package-lock.json`: replace `@chrisgriffin/config` with `@chrisgriffinio/config@^1.3.0` from the registry
- [ ] T003 `eslint.config.mjs` and `__tests__/cli-dock.test.js`: import the base from `@chrisgriffinio/config/eslint`
- [ ] T004 `CLAUDE.md` and `docs/testing.md`: name `@chrisgriffinio/config`
- [ ] T005 `npx npm@12 ci` passes with no `allow-git` setting
- [ ] T006 Runnable line exits 0; `npm run verify` and Knip green
