# Spec: Remove the copied code among the CLI tests

**Issue**: [#190](https://github.com/chrisgriffin/design-delta/issues/190)

## Overview

The CLI tests (`__tests__/cli-*`) carry 101 copied blocks that jscpd 5.4.3 finds on `develop@6c706a9`: the same capture, project and assertion code written out again in each suite and in each case. Each copy becomes one named piece that every place uses, so a change to how the CLI is driven is one edit. Part of #187.

## User scenarios

- A maintainer changing how a subcommand takes its streams, its config or its working directory edits one helper, not 17 files.
- A reader of a test sees what the case checks, with the setup it shares with its neighbours named once.

## Functional requirements

- FR-001: Code shared across CLI suites lives in `__tests__/helpers/`, one module per job, never a catch-all.
- FR-002: Code repeated within one suite becomes a named helper or fixture in that suite.
- FR-003: No test is deleted or loses an assertion; behaviour does not change.
- FR-004: No jscpd ignore marker and no `.jscpd.json`.

## Success criteria

- [ ] No block of code among the CLI tests (`__tests__/cli-*`) is a copy of another: the command below finds none.
- [ ] Each copy becomes one shared piece that both places use, never a catch-all file.
- [ ] No test is deleted or weakened to remove a copy.
- [ ] **Runnable:** `npx --yes jscpd@5.4.3 --silent --threshold 0 $(git ls-files '__tests__/cli-*.js' '__tests__/cli-*.mjs' ':(exclude)**/fixtures/**' ':(exclude)**/__snapshots__/**')` exits 0.

## Out of scope

- A copy shared with a file outside `__tests__/cli-*` (stays for #187); any `src/` change.
