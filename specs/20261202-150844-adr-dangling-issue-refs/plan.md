# Plan: ADR-001 cites no issue number that does not resolve in this repository

## Technical context

- Repository: `chrisgriffin/design-delta`, **public**. Integration branch
  `develop`. Node ESM, TypeScript-free; Prettier owns formatting.
- Verify gate (`CLAUDE.md` § Verify gate): `npm run verify` — `npm run checks`
  then `npm test` — then `npx --yes knip@6.46.1`.
- **Documentation only**, one Markdown file. No dependency, no `src/`, no
  `schema/`, no workflow, no published surface.
- Neither generated doc (`docs/config-reference.md`, `docs/rules.md`) is
  touched, so no generator is re-run.

## Design decisions

1. **Drop the numbers, keep the sentences.** In all nine places the prose
   already names the item — "the gather-determinism spike", "contract
   authoring dry-run", "Phase 2b's addition of `styles`", "the 2026-09-16
   decision", "the 2026-08-22 amendment". So the edit is deleting a
   parenthetical or a bracketed link, not rewriting an argument. This is why
   the change is safe to make mechanically and why FR-002 is satisfiable
   without new wording nobody approved.

2. **`#297` loses its link, not just its number.** It is the only citation
   written as a Markdown link into this repository's issue tracker, so leaving
   the link text while changing the number would keep a live 404. The
   amendment keeps its date, which is what identifies it.

3. **Do not renumber to this repository's issues.** None of the nine items has
   an issue here, and inventing a mapping would be worse than dropping the
   numbers: it would assert a traceability that does not exist. If any of these
   items should be tracked here, that is a separate ticket and a decision for
   the maintainer.

4. **Leave the three non-issue `#` references alone.** `v1 lesson #1` and
   `question #3` point into the ADR's own numbered lists and resolve
   correctly. The runnable line is written as an explicit six-number list
   rather than a general `#[0-9]+` pattern precisely so it cannot push a
   builder into touching them.

5. **No new ADR, no supersession.** Every decision in the file stands. This
   corrects citations, not decisions.

## File structure

| File                                  | Change                                                                                                                                                          |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/adr/ADR-001-modular-rewrite.md` | Nine citations removed at lines 94, 156, 324, 531, 656, 710, 715, 768 and 808 on `develop`. Nothing else in the file changes, D16's closing paragraph included. |

## Surfaces touched

- `docs/adr/ADR-001-modular-rewrite.md` — the change itself; nine
  predecessor-repo issue citations removed.
- none — no other surface. Checked row by row against `.agents/build.md`
  § Fleet surfaces and this repo's `CLAUDE.md` § Architecture: no job id in
  `.github/workflows/ci.yml`, no registry URL, no `action.yml` input, no
  `src/core/state.mjs` or `schema/state.schema.json` change, so none of the
  four coupling rows fires. No Routine or cron, nothing installed on the Mac,
  no plugin, no reusable workflow, no required check name, no published
  surface, and no rule written in more than one place.
- `docs/architecture.md` — read and **not** changed: no doc is added, removed
  or renamed, so CI's `Check docs/` step has nothing to see.
- `docs/adr/README.md` — read and **not** changed: it indexes the ADRs by
  title and number, neither of which moves.
- This is a **public** repo, so no vault note and no vault path is named here.
  The change makes none stale: it removes stale citations inside one repo's own
  ADR and introduces no fleet-wide fact. **No ops after-merge issue is owed.**

## Checks before the PR

- `npm run verify` exits 0 (`npm run checks` includes `prettier --check .`, so
  run `npx prettier --write docs/adr/ADR-001-modular-rewrite.md` first).
- `npx --yes knip@6.46.1` exits 0.
- The spec's runnable line exits 0 after the change, 1 before it.
- `git diff --name-only origin/develop` names only the ADR,
  `docs/spikes/gather-determinism.md` and this spec folder's files, and
  `git diff origin/develop` shows no change inside D16's closing paragraph.
