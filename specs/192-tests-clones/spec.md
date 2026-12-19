# Spec: Remove the copied code among the other tests

**Issue**: [#192](https://github.com/chrisgriffin/design-delta/issues/192)

## Overview

The tests outside `__tests__/cli-*` and `__tests__/modules-*` carry 63 copied blocks that jscpd 5.4.3 finds on `develop@6c706a9`: the same stream capture, project wrapper and runner in each `cov-cmd-*` suite, a project-local `typescript` stub, an MCP tool call, a scripts sandbox, and setup or assertions repeated within a suite. Each copy becomes one named piece that every place uses. Part of #187.

## User scenarios

- A maintainer changing how a test drives a subcommand, a temp root or an MCP call edits one helper, not every suite.
- A reader of a test sees what the case checks, with the setup it shares with its neighbours named once.

## Functional requirements

- FR-001: Code shared across suites lives in `__tests__/helpers/`, one module per job, never a catch-all; an existing helper is reused before a new one is added.
- FR-002: Code repeated within one suite becomes a named helper or fixture in that suite.
- FR-003: No test is deleted or loses an assertion; behaviour does not change.
- FR-004: No jscpd ignore marker and no `.jscpd.json`.

## Success criteria

- [x] No block of code among the tests outside `__tests__/cli-*` and `__tests__/modules-*` is a copy of another: the command below finds none.
- [x] Each copy becomes one shared piece that both places use, never a catch-all file.
- [x] No test is deleted or weakened to remove a copy.
- [x] **Runnable:** `npx --yes jscpd@5.4.3 --silent --threshold 0 $(git ls-files '__tests__/*.js' '__tests__/*.mjs' ':(exclude)__tests__/cli-*' ':(exclude)__tests__/modules-*' ':(exclude)**/fixtures/**' ':(exclude)**/__snapshots__/**')` exits 0.

## Out of scope

- A copy shared with a file in `__tests__/cli-*` or `__tests__/modules-*` (stays for #187); any `src/` change.
