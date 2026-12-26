# Tasks: Let a project tell the dock hook that a missing baseline means empty

- [x] T001 red: tests in `__tests__/adoption-path-dock.test.js` under "missing baseline means empty" (blocks until fixed; before-edit records nothing; `"record"` and absent keep 0.32.1)
- [x] T002 schema: `hook.missingBaseline` in `schema/config.schema.json`; regenerate `docs/config-reference.md`
- [x] T003 hook template in `src/cli/commands/dock.mjs` reads the setting; header names it
- [x] T004 `docs/cli.md` § dock says when to use it; CHANGELOG is generated at release
- [x] T005 gate: `npm run verify`, knip, runnable
