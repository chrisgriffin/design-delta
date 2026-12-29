# Spec: ADR-001 calls its scope rule a scope rule

## Overview

ADR-001 names its scope rule with a term that reads as a product vision. The section is a rule for what is in scope, so the ADR should say so. Wording only; no behavior changes.

## User scenarios

- A contributor weighing a new command opens ADR-001 and finds a section named for what it is: the scope rule and its test.

## Functional requirements

- FR1: The five uses of the old term in `docs/adr/ADR-001-modular-rewrite.md` read "scope rule", and each sentence keeps its meaning.
- FR2: Any link to the old heading's anchor points at the new one.
- FR3: `CHANGELOG.md` and generated release history are unchanged.

## Success criteria

- [ ] `docs/adr/ADR-001-modular-rewrite.md` says "scope rule" in the five places it said "North Star", and each sentence still says the same thing.
- [ ] No link in the repo points at the old heading's anchor.
- [ ] **Runnable:** `! git grep -niE 'north[ -]?star' -- . ':!CHANGELOG.md'` exits 0. It exits 1 on `develop` today.
