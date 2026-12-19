# Plan: Remove the copied code among the other tests

## Technical context

- jscpd 5.4.3 at `--threshold 0` over the tracked tests outside `cli-*` and `modules-*`: 63 clones, 713 duplicated lines on `develop@6c706a9`.
- Copies across suites move to `__tests__/helpers/`: the `cov-cmd-*` capture, runner and project wrapper onto `cli-capture.mjs`'s `captureIo`, `runCommand`, `runMain`, `inProject` and `withSyntheticProject`; new `project-typescript.mjs`, `mcp-call.mjs`, `script-sandbox.mjs`, `walk-files.mjs`, `typescript-missing.mjs`, `apply-answer.mjs`, `srgb-colors.mjs`; `temp-dir.mjs` grows `makeTempRoot`, `useTempRoot` and `writeJsonUnder`; `cov-scripts-run-as-main.mjs` grows `expectCheckPasses`.
- Copies within a suite become a named helper or fixture at the top of that suite or its `describe`; a shared object fixture is wrapped in `deepFreeze`.
- Test-only: the gate is `npm run verify` plus Knip, and the test count matches `develop`.

## Surfaces touched

- Test files under `__tests__/` outside `cli-*` and `modules-*`, the helpers above, and `docs/testing.md` § Adding a test.
- No published surface, schema, workflow, ruleset, Routine or cron.
