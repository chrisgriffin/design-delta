# Spec: Code comments, test names and docs cite no issue number from the predecessor repository

**Issue**: [#97](https://github.com/chrisgriffin/design-delta/issues/97)

## Overview

Some code comments, test names and docs still cite issue numbers from the repository design-delta was split out of (`issue #117`, `#142`, ADR-003's `(issue #88)`), so a reader who follows one lands on an unrelated issue here or on nothing. Each citation is replaced by the reason it stood for, in words, keeping any date it carried.

## User scenarios

- A reader of a comment, test name or doc that explains a past decision reads what was decided and why, without a number that points at the wrong issue.

## Functional requirements

- FR-001: Every `issue #117` citation (the framework-adapter change) in `src/` and `__tests__/` names that change in words instead.
- FR-002: Every `#142` citation (the lint scope decision) in `src/`, `__tests__/` and `docs/` keeps its date and reason and drops the number.
- FR-003: ADR-003's `(issue #88)` on the gather-determinism spike is dropped; the spike's name already says what it is.

## Success criteria

- [ ] No comment, test name or doc cites #117, #142 or ADR-003's #88 as a predecessor-repo issue; each place still says what was decided and why.
- [ ] **Runnable:** `grep -rnE "issue #117|#142\b|\(issue #88\)" src __tests__ docs | wc -l` prints `0`.
- [ ] `npm run verify` passes.

## Out of scope

- Other issue numbers (`issue #275` in `src/core/config.mjs` and the like); no behaviour changes.
