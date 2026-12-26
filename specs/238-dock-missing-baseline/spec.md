# Spec: Let a project tell the dock hook that a missing baseline means empty

Issue: [chrisgriffin/design-delta#238](https://github.com/chrisgriffin/design-delta/issues/238)

## Overview

The hook `design-delta dock` writes records whatever `verify` finds on its
first run as its baseline, so drift made before that run (a shell edit, an
edit before `npm install`) is taken for old drift. A project that holds
`verify` at zero gating findings needs one committed setting saying a missing
baseline means an empty one.

## Functional requirements

- FR-1: `design-delta.json` takes `hook.missingBaseline`, `"record"` (the
  default) or `"empty"`, validated by `schema/config.schema.json`.
- FR-2: with `"empty"` and no baseline file, the hook before an edit records
  nothing, and after an edit blocks on every gating finding, naming each,
  on every run until it is fixed.
- FR-3: with the setting absent or `"record"`, the hook behaves as in 0.32.1.
- FR-4: `docs/cli.md` and the hook's header say when to use it.

## Success criteria

- [x] 1. A project can say, in one committed setting, that a missing baseline means an empty one.
- [x] 2. With it set and no baseline file, the case above exits 2 on the edit and names the finding, and keeps doing so until it is fixed.
- [x] 3. Without it, the hook behaves as it does in 0.32.1.
- [x] 4. `docs/cli.md` and the hook's header say when to use it.
- [x] 5. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/adoption-path-dock.test.js -t "missing baseline means empty" 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. It exits 1 today: the work adds that test.
