# Plan: Remove the copied code among the CLI tests

## Technical context

- jscpd 5.4.3 at `--threshold 0` over the 29 `__tests__/cli-*` files: 101 clones, 1396 duplicated lines on `develop@6c706a9`.
- About a quarter are the same four helpers copied into each suite: `fakeStream`, `runCapture`, `withSyntheticProject` and a chdir-and-restore. They move to `__tests__/helpers/cli-capture.mjs`; each suite keeps a one-line wrapper where its argument order or default components differ.
- The rest repeat within a suite: the same argv run and parse, the same fixture, the same assertion group. Each becomes a named helper at the top of that suite.
- `cli-scaffold-degradation.test.js` mocks modules before loading the CLI, so it imports the helper after its mocks.
- Test-only: the gate is `npm run verify` plus Knip, and the test count stays the same.

## Surfaces touched

- `__tests__/cli-*.test.js`, and new `__tests__/helpers/cli-capture.mjs`, `temp-dir.mjs`, `button-component.mjs` (plus any helper the audit/staged pair shares).
- No published surface, schema, workflow, ruleset, Routine or cron.
