# Spec: ADR-001 cites no issue number that does not resolve in this repository

## Overview

`CLAUDE.md` names [`docs/adr/ADR-001-modular-rewrite.md`](../../docs/adr/ADR-001-modular-rewrite.md)
as the authority on this engine's architecture and phase order. It cites nine
issue numbers inherited from the retired predecessor repository. None of them
describes anything in this repository, and one of them — `#88`, cited four
times as "the gather-determinism spike" — now resolves here to a completely
unrelated issue, so a reader following it is not merely sent nowhere but sent
somewhere wrong. One citation is a clickable link into this repository's issue
tracker for an issue that does not exist.

Each citation stands next to a sentence that already says what the item was
("the gather-determinism spike", "contract authoring dry-run", "Phase 2b's
addition"), so the numbers can be dropped without losing the record.

## Current state, as measured on `develop`

Nine issue citations, none resolving in `chrisgriffin/design-delta`:

| line | citation                                                          | what the sentence calls it                                                           |
| ---- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 94   | `#513`                                                            | the 2026-09-16 decision about what adjacent commands may grow into                   |
| 156  | `[#297](https://github.com/chrisgriffin/design-delta/issues/297)` | the 2026-08-22 amendment — **a clickable link to an issue that does not exist here** |
| 324  | `#103`                                                            | Phase 2b's addition of `styles`                                                      |
| 531  | `#88`                                                             | the gather-determinism spike                                                         |
| 656  | `#88`                                                             | the gather-determinism spike                                                         |
| 710  | `#89`                                                             | contract authoring dry-run                                                           |
| 715  | `#88`                                                             | gather determinism                                                                   |
| 768  | `#142`                                                            | general code hygiene, out of scope                                                   |
| 808  | `#88`                                                             | the gather-determinism spike                                                         |

Three `#`-numbers in the file are **not** issue citations and are out of scope:
`v1 lesson #1` (line 372) and `open question #3` / `question #3` (lines 414 and 468) are references into the ADR's own numbered lists.

D16's own two citations (`#116`, `#117`) are handled separately and are not
this change's to touch.

## User scenarios

1. A reader hits `#88` beside "the gather-determinism spike", follows it, and
   lands on an unrelated issue in this repository. They now believe the spike
   is tracked by that issue.
2. A reader clicks the `#297` link in the 2026-08-22 amendment and gets a 404
   from this repository's issue tracker, with no way to tell whether the
   amendment is real.

## Functional requirements

- FR-001: `docs/adr/ADR-001-modular-rewrite.md` cites none of `#513`, `#297`,
  `#103`, `#88`, `#89` or `#142`.
- FR-002: No sentence loses meaning. Where a citation is dropped, the sentence
  still names the thing it referred to — the ADR already does this in every one
  of the nine places, so the fix is a removal, not a rewrite.
- FR-003: The `#297` citation's clickable link into this repository's issue
  tracker is gone, not merely renumbered.
- FR-004: `v1 lesson #1` and the two `question #3` references are unchanged:
  they point into the ADR's own numbered lists and resolve correctly.
- FR-005: D16's closing paragraph is not touched by this change; it is the
  subject of its own ticket. Nothing outside
  `docs/adr/ADR-001-modular-rewrite.md` changes, other than this spec folder,
  which ships with the change, and `docs/spikes/gather-determinism.md`, which
  quotes word for word a Phase 5 sentence this change edits and carries the
  same predecessor-repo `#88` citations.
  _Corrected in review: the earlier "nothing outside the ADR" wording was
  measured by `git diff --name-only origin/develop`, which also names this spec
  folder, and it forbade updating a doc that quotes an ADR sentence this change
  rewrites, leaving that quote wrong._

## Success criteria

- [ ] `docs/adr/ADR-001-modular-rewrite.md` contains none of the six numbers
      `#513`, `#297`, `#103`, `#88`, `#89`, `#142`.
- [ ] No link to `github.com/chrisgriffin/design-delta/issues/` for an issue
      that does not exist remains in the file.
- [ ] Every sentence that carried a dropped citation still names what it
      referred to.
- [ ] `v1 lesson #1`, and both `question #3` references, are byte-for-byte
      unchanged.
- [ ] No file outside `docs/adr/ADR-001-modular-rewrite.md` is changed, other
      than this spec folder and `docs/spikes/gather-determinism.md` (its quote
      of ADR-001 Phase 5 and its `#88` citations).
- [ ] **Runnable:** `! grep -qE '#(88|89|103|142|297|513)' docs/adr/ADR-001-modular-rewrite.md`
      exits 0. On `develop` today it **exits 1** with no output, because all
      six numbers are present.
