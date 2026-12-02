# Tasks: ADR-001 D16 stops presenting two landed items as outstanding

## Phase 1 — Setup

- [x] T001 Read `CLAUDE.md`, `.agents/build.md` and `docs/adr/ADR-001-modular-rewrite.md` § D16 in full before editing; confirm the paragraph is still at `docs/adr/ADR-001-modular-rewrite.md` lines ~868-882 and that `develop` has not moved it
- [x] T002 Confirm the runnable line is red on the branch point: `! grep -qE 'Deliberately NOT done yet|#11[67]' docs/adr/ADR-001-modular-rewrite.md && grep -q 'framework-adapter-contract.md' docs/adr/ADR-001-modular-rewrite.md` exits 1

## Phase 2 — Foundational

- [x] T003 Re-verify the premise rather than trusting this spec: `docs/framework-adapter-contract.md` states all three rules the first item asked for — `resolvable: false` as a first-class answer, `type: "unknown"` declining rather than becoming a `slot`, and determinism. If any one is missing, stop and say so on the issue: the item did not land and this spec is wrong
- [x] T004 Re-verify that neither number resolves in this repository, so describing each item rather than citing it is the correct fix and not a loss of a working link. The file's six other predecessor-repo citations (`#88`, `#89`, `#103`, `#142`, `#297`, `#513`) are dropped too, each sentence keeping the prose that names its item; `v1 lesson #1` and both `question #3` references stay

## Phase 3 — The change

- [x] T005 In `docs/adr/ADR-001-modular-rewrite.md`, rewrite D16's closing paragraph heading so it reports the landed state instead of `**Deliberately NOT done yet**`, keeping the sentence that says both were held back so the interface would not be designed against a single example, the discipline D12 applied to the provider interface
- [x] T006 Rewrite the first bullet: name it as documenting the census shapes as the adapter contract — including that `resolvable: false` is a first-class answer, `type: "unknown"` is not `slot`, and censuses are deterministic — record that it landed, and link `docs/framework-adapter-contract.md` relatively, as the ADR links its siblings. Remove the `#116` citation
- [x] T007 Rewrite the second bullet: name it as making the framework a config value (`code.framework`) with file conventions supplied by the adapter, record that it landed, and keep the substantive sentence about `core/config.mjs` staying permanently exempt from the guard for `DEFAULT_CODE = { framework: "react" }` and the comment beside it. Remove the `#117` citation
- [x] T008 Leave the paragraph that follows — the `slot` collision still to settle before web components land — byte-for-byte unchanged, in place, and still reading as outstanding

## Phase 4 — Polish and the gate

- [x] T009 `npx prettier --write docs/adr/ADR-001-modular-rewrite.md`, then confirm `npx prettier --check .` is clean
- [x] T010 `npm run verify` exits 0, then `npx --yes knip@6.46.1` exits 0
- [x] T011 The runnable line now exits 0; `git diff --name-only origin/develop` names `docs/adr/ADR-001-modular-rewrite.md` and nothing else outside this spec folder; and `git diff origin/develop -- docs/adr/ADR-001-modular-rewrite.md` touches only D16's closing paragraph and the dropped citations

## Phase 5 — Surfaces

- [x] T012 `docs/adr/ADR-001-modular-rewrite.md` — D16's closing paragraph reports the landed state and cites the adapter contract document (this is the change itself; ticked by T005-T008)
- [x] T013 No other surface — confirm against `.agents/build.md` § Fleet surfaces and `CLAUDE.md` § Architecture that none of the four coupling rows fires, and that no Routine, cron, Mac install, plugin, reusable workflow, required check name or published surface is reached
- [x] T014 `docs/architecture.md` — read and confirmed unchanged: no doc is added, removed or renamed, so CI's `Check docs/` step has nothing to see
- [x] T015 `README.md` — read and confirmed unchanged: it describes neither D16 nor the adapter contract's status
- [x] T016 Public repo — confirm the PR body, this spec and the plan name no vault note and no vault path, and that no ops after-merge issue is owed because the change introduces no fleet-wide fact
