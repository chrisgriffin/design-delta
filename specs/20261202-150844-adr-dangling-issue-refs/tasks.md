# Tasks: ADR-001 cites no issue number that does not resolve in this repository

## Phase 1 — Setup

- [x] T001 Read `CLAUDE.md`, `.agents/build.md` and `docs/adr/ADR-001-modular-rewrite.md` before editing. Re-locate all nine citations rather than trusting the spec's line numbers: `grep -nE '#(88|89|103|142|297|513)' docs/adr/ADR-001-modular-rewrite.md`
- [x] T002 Confirm the runnable line is red on the branch point: `! grep -qE '#(88|89|103|142|297|513)' docs/adr/ADR-001-modular-rewrite.md` exits 1

## Phase 2 — Foundational

- [x] T003 Confirm the premise rather than trusting it: none of the six numbers describes anything in this repository, and `#88` now resolves here to an unrelated issue. If any one of them turns out to name a real item in `chrisgriffin/design-delta`, stop and say so on the issue — that citation is correct and must stay
- [x] T004 Record which three `#`-numbers are NOT in scope and must survive untouched: `v1 lesson #1`, and the two `question #3` references

## Phase 3 — The change

- [x] T005 Remove the `#513` citation from the adjacent-commands row, keeping "decided 2026-09-16" as what identifies the decision
- [x] T006 Remove the `#297` citation from the 2026-08-22 amendment **including its Markdown link** into this repository's issue tracker, keeping the date
- [x] T007 Remove the `#103` citation from the sentence about Phase 2b's addition of `styles`, keeping the phrase that names it
- [x] T008 Remove all four `#88` citations beside "the gather-determinism spike" / "gather determinism", keeping the names
- [x] T009 Remove the `#89` citation beside "contract authoring dry-run", keeping the name
- [x] T010 Remove the `#142` citation beside the general-code-hygiene sentence, keeping the sentence
- [x] T011 Leave D16's closing paragraph untouched — it is a separate ticket — and leave the three non-issue `#` references from T004 byte-for-byte unchanged

## Phase 4 — Polish and the gate

- [x] T012 `npx prettier --write docs/adr/ADR-001-modular-rewrite.md`, then confirm `npx prettier --check .` is clean
- [x] T013 `npm run verify` exits 0, then `npx --yes knip@6.46.1` exits 0
- [x] T014 The runnable line now exits 0; `git diff --name-only origin/develop` names only `docs/adr/ADR-001-modular-rewrite.md`, `docs/spikes/gather-determinism.md` (its quote of ADR-001 Phase 5 updated to the new wording, its `#88` citations dropped) and this spec folder's files; and the diff shows no change inside D16's closing paragraph
- [x] T015 Re-read each of the nine edited sentences in full: every one still names what its dropped citation referred to

## Phase 5 — Surfaces

- [x] T016 `docs/adr/ADR-001-modular-rewrite.md` — nine predecessor-repo issue citations removed (this is the change itself; ticked by T005-T011)
- [x] T017 No other surface — confirm against `.agents/build.md` § Fleet surfaces and `CLAUDE.md` § Architecture that none of the four coupling rows fires, and that no Routine, cron, Mac install, plugin, reusable workflow, required check name or published surface is reached
- [x] T018 `docs/architecture.md` — read and confirmed unchanged: no doc added, removed or renamed
- [x] T019 `docs/adr/README.md` — read and confirmed unchanged: it indexes ADRs by title and number, neither of which moves
- [x] T020 Public repo — confirm the PR body, this spec and the plan name no vault note and no vault path, and that no ops after-merge issue is owed
