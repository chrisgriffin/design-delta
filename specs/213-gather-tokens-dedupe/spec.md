# Spec: The gather --tokens block runs each case once

Issue: [chrisgriffin/design-delta#213](https://github.com/chrisgriffin/design-delta/issues/213)

## Overview

`__tests__/cli-gather.test.js`'s `gather --tokens` describe block repeats two
cases: the unconfigured-provider refusal runs twice verbatim, and one copy of
the vacuous-plan test calls `gather` without `--tokens`, repeating the plain
`gather` block's test. PR #194 left this for a follow-up.

## Functional requirements

- FR-1: each case in the `gather --tokens` block appears once.
- FR-2: every case in that block passes `--tokens`.
- FR-3: the unconfigured-provider and vacuous-plan assertions for `--tokens`
  still run; no other block changes.

## Success criteria

- [x] Each case in the `gather --tokens` block appears once, and every case there passes `--tokens`.
- [x] The unconfigured-provider and vacuous-plan assertions for `--tokens` still run.
- [x] **Runnable:** `grep -c 'fails with a stated reason when design.provider is unconfigured' __tests__/cli-gather.test.js` prints `2`. Today it prints `3`.
