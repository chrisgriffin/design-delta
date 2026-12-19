# Spec: Remove the copied code among the modules tests

**Issue**: [#191](https://github.com/chrisgriffin/design-delta/issues/191)

## Overview

The modules tests (`__tests__/modules-*`) carry 53 copied blocks that jscpd 5.4.3 finds on `develop@6c706a9`: the same contract, census and run written out again in each case, and one determinism check copied between the anatomy and styles suites. Each copy becomes one named piece that every place uses. Part of #187.

## User scenarios

- A maintainer changing how a module check is driven in a suite edits one helper, not every case.
- A reader of a test sees what the case checks, with the setup it shares with its neighbours named once.

## Functional requirements

- FR-001: Code shared across modules suites lives in `__tests__/helpers/`, one module per job, never a catch-all.
- FR-002: Code repeated within one suite becomes a named helper or fixture in that suite.
- FR-003: No test is deleted or loses an assertion; behaviour does not change.
- FR-004: No jscpd ignore marker and no `.jscpd.json`.

## Success criteria

- [x] No block of code among the modules tests (`__tests__/modules-*`) is a copy of another: the command below finds none.
- [x] Each copy becomes one shared piece that both places use, never a catch-all file.
- [x] No test is deleted or weakened to remove a copy.
- [x] **Runnable:** `npx --yes jscpd@5.4.3 --silent --threshold 0 $(git ls-files '__tests__/modules-*.js' '__tests__/modules-*.mjs' ':(exclude)**/fixtures/**' ':(exclude)**/__snapshots__/**')` exits 0.

## Out of scope

- A copy shared with a file outside `__tests__/modules-*` (stays for #187); any `src/` change.
