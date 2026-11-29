# Spec: Clear Knip findings and turn on the knip input

Issue: [#67](https://github.com/chrisgriffin/design-delta/issues/67)

## Problem

The shared Node CI has an opt-in `knip` input. Knip 6.46.1 on `develop` with no `knip.json` reports 54 unused files, 16 unused exports, 1 unused dependency and 4 unlisted dependencies; this repo owes the cleanup before it can turn the input on.

## Success criteria

1. Everything Knip reports that is truly unused is deleted.
2. Each real entry point Knip cannot see is declared in this repo's `knip.json`, the only config file this adds.
3. The repo's call of the shared Node CI passes `knip: true`.
4. **Runnable:** `npx --yes knip@6.46.1` exits `0` (it exits `1` on `develop`).
5. The repo's own verify gate is green.

## Out of scope

- Any published export or file: the 54 files are test fixtures read by path, and the `FLAG_SPEC` exports are read by a dynamic import in `__tests__/skills.test.js`.
