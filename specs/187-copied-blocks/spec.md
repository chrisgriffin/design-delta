# Spec: Remove every copied block of code jscpd finds

Issue: [chrisgriffin/design-delta#187](https://github.com/chrisgriffin/design-delta/issues/187)

## Overview

Nine blocks of code are written twice, every one of them in a test file.

## Functional requirements

- FR-1: each block has one home, named for what it holds, that both places
  import. A helper that exists takes only what belongs in it.
- FR-2: every test that ran before still runs and asserts the same thing.
- FR-3: nothing in `src/` changes.

## Success criteria

- [x] 1. No block of code in the repo is a copy of another.
- [x] 2. Each copy is one shared piece, never a catch-all file.
- [x] 3. No test is deleted or weakened.
