# Spec: ADR-001 D16 stops presenting two landed items as outstanding

## Overview

`CLAUDE.md` names [`docs/adr/ADR-001-modular-rewrite.md`](../../docs/adr/ADR-001-modular-rewrite.md)
as the authority on this engine's architecture and phase order. Its D16
section ("A UI framework is an adapter") ends with a paragraph headed
**"Deliberately NOT done yet"** listing two items, `#116` and `#117`. Both have
landed, and both numbers point at the retired predecessor repository rather
than at this one, so a reader following the paragraph either repeats finished
work or follows a reference that resolves to nothing here.

The decision itself is sound and stays: D16's reasoning — that the adapter
interface was written only after a real example, the failure mode D12 avoided —
is the record and is not what this changes. What changes is the status the
paragraph reports.

## Current state, as measured on `develop`

- `docs/adr/ADR-001-modular-rewrite.md:868` opens the paragraph with
  `**Deliberately NOT done yet**`.
- Line 872 lists `#116` — "document the census shapes as the adapter contract,
  including the rules that are not visible in the shape: `resolvable: false` is
  a first-class answer, `type: "unknown"` is not `slot`, and censuses are
  deterministic."
- Line 875 lists `#117`, already annotated "Done:" inline, which is the
  paragraph contradicting its own heading.
- `docs/framework-adapter-contract.md` (232 lines) covers every rule #116
  names: `resolvable: false` as a first-class answer (line 167),
  `type: "unknown"` declining rather than becoming a `slot` (lines 45-47), and
  determinism (line 215). The ADR cites that file nowhere.
- Neither `#116` nor `#117` resolves here: this repository's issue numbers
  have not reached them, and they are the predecessor repository's numbers.
  The file's six other predecessor-repo citations (`#88`, `#89`, `#103`,
  `#142`, `#297`, `#513`) are the same kind: four do not resolve here, and
  `#88` and `#89` now resolve to this repository's own, unrelated, issues.

## User scenarios

1. An agent or a person planning a second framework adapter reads D16 to learn
   what the boundary owes. Today the last thing they read is that the adapter
   contract is undocumented and that two issues track it. They either write a
   document that already exists or go looking for issues that do not.
2. A reader wanting the adapter contract has no pointer to it from the ADR,
   although the ADR is the document that decided the adapter boundary exists.

## Functional requirements

- FR-001: D16 reports both items as landed, not as outstanding. The paragraph
  heading no longer says work is deliberately not done when it is done.
- FR-002: The file cites neither of those two numbers, and no other issue
  number that does not resolve in `chrisgriffin/design-delta`. Where the
  record is worth keeping, the item is described by what it was, not by a
  number from another repository. That covers the file's six other
  predecessor-repo citations (`#88`, `#89`, `#103`, `#142`, `#297`, `#513`),
  each dropped with the prose beside it kept; `v1 lesson #1` and both
  `question #3` references point into the ADR's own numbered lists and stay.
  _Corrected in review: an earlier draft scoped this to D16's two citations
  only, which dropped a clause the issue's `Done means` carries._
- FR-003: D16 points at `docs/framework-adapter-contract.md` as where the
  adapter contract is written.
- FR-004: D16's reasoning is preserved — that both items were held back
  deliberately so the interface would not be designed against a single
  example, which is the same discipline D12 applied to the provider interface.
  This is an ADR: the history is the value, so the paragraph records that the
  items landed rather than deleting the decision behind them.
- FR-005: Nothing outside `docs/adr/ADR-001-modular-rewrite.md` changes,
  apart from this spec folder, and inside it nothing changes but D16's closing
  paragraph and the citations FR-002 drops. The paragraph
  after that list — the `slot` naming collision still to settle before web
  components land — is genuinely outstanding and stays as it is.

## Success criteria

- [ ] `docs/adr/ADR-001-modular-rewrite.md` presents neither of D16's two items
      as outstanding work.
- [ ] That file cites no `#116` or `#117`, and no other issue number that does
      not resolve in `chrisgriffin/design-delta`.
- [ ] That file names `docs/framework-adapter-contract.md` as where the adapter
      contract lives.
- [ ] D16 still records why both items were deliberately held back until a real
      example existed.
- [ ] The `slot` collision paragraph that follows D16's list is unchanged and
      still reads as outstanding.
- [ ] No file outside `docs/adr/ADR-001-modular-rewrite.md` is changed, apart
      from this issue's own spec folder.
- [ ] **Runnable:** `! grep -qE 'Deliberately NOT done yet|#11[67]' docs/adr/ADR-001-modular-rewrite.md && grep -q 'framework-adapter-contract.md' docs/adr/ADR-001-modular-rewrite.md`
      exits 0. On `develop` today it **exits 1** with no output, because the
      heading and both numbers are present and the contract document is cited
      nowhere.
