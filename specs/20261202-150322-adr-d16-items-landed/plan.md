# Plan: ADR-001 D16 stops presenting two landed items as outstanding

## Technical context

- Repository: `chrisgriffin/design-delta`, **public**. Integration branch
  `develop`. Node ESM, TypeScript-free; Prettier owns formatting.
- Verify gate (`CLAUDE.md` § Verify gate): `npm run verify` — `npm run checks`
  then `npm test` — then `npx --yes knip@6.46.1`.
- This change is **documentation only**, inside one Markdown file. It adds no
  dependency, touches no `src/`, no `schema/`, no workflow and no published
  surface.
- `docs/config-reference.md` and `docs/rules.md` are the two generated docs
  (`CLAUDE.md` § Repo rules). This change touches neither, so no generator is
  re-run.

## Design decisions

1. **Rewrite the paragraph's status, keep its reasoning.** D16's
   "Deliberately NOT done yet" paragraph has two jobs: it says _why_ the two
   items were held back (so the interface would not be designed against a
   single example — the discipline D12 applied to the provider interface) and
   it says they are _outstanding_. Only the second is wrong. The rewrite keeps
   the first as the record an ADR exists to hold and restates the second in the
   past tense: both landed, and here is where the result lives.

2. **Describe each item, do not cite its number.** `#116` and `#117` are the
   retired predecessor repository's numbers and resolve to nothing in
   `chrisgriffin/design-delta`, whose issue numbers have not reached them. A public ADR that
   cites an unresolvable number is worse than one that describes the work, so
   each item is named by what it was: documenting the census shapes as the
   adapter contract, and making the framework a config value. `#117`'s inline
   "Done:" sentence about `core/config.mjs`'s permanent guard exemption is
   substantive and is kept, minus the number.

3. **Point at `docs/framework-adapter-contract.md`.** It is the artifact the
   first item produced and the ADR cites it nowhere today, which is the
   practical gap a reader hits. Relative link, as the ADR links its siblings.

4. **Leave the `slot` collision paragraph alone.** The paragraph immediately
   after D16's list — `slot` is both a contract prop type and a narrower
   web-components term — is genuinely unsettled and keeps its wording and its
   position. The spec's success criteria pin this, so the change cannot quietly
   widen into it.

5. **One file, no new file.** No ADR supersession and no new ADR: D16's
   decision is unchanged and still correct. Recording that its follow-on items
   landed is a status edit inside the same section, which is what an ADR's own
   history section is for.

## File structure

| File                                  | Change                                                                                                                                                                                                                                                                              |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/adr/ADR-001-modular-rewrite.md` | D16's closing paragraph (lines ~868-882 on `develop`): heading and two bullets rewritten to the landed state, each item named rather than numbered, `docs/framework-adapter-contract.md` cited; the six other predecessor-repo citations dropped. Nothing else in the file changes. |

## Surfaces touched

- `docs/adr/ADR-001-modular-rewrite.md` — the change itself; D16's closing
  paragraph reports the landed state and cites the adapter contract document.
- none — no other surface. Checked against `.agents/build.md` § Fleet surfaces
  and this repo's `CLAUDE.md` § Architecture, row by row: no job id in
  `.github/workflows/ci.yml`, no registry URL, no `action.yml` input, no
  `src/core/state.mjs` or `schema/state.schema.json` change, so none of the
  four coupling rows fires. No Routine or cron, nothing installed on the Mac,
  no plugin, no reusable workflow, no required check name, no published
  surface (`package.json`'s `files` and `bin` are untouched), and no rule
  written in more than one place — the adapter contract's rules live once, in
  `docs/framework-adapter-contract.md`, and this change points at them instead
  of restating them.
- `docs/architecture.md` — read and **not** changed: it indexes the docs and
  already lists both the ADR and the adapter contract; neither is added,
  removed or renamed, so CI's `Check docs/` step has nothing to see here.
- `README.md` — read and **not** changed: it does not describe D16 or the
  adapter contract's status.
- This is a **public** repo, so no vault note and no vault path is named here.
  The change makes none stale: it corrects the status of two items inside one
  repo's own ADR and introduces no fleet-wide fact. **No ops after-merge issue
  is owed.**

## Checks before the PR

- `npm run verify` exits 0 (`npm run checks` includes `prettier --check .`, so
  the rewritten paragraph must be Prettier-clean — run
  `npx prettier --write docs/adr/ADR-001-modular-rewrite.md` before committing).
- `npx --yes knip@6.46.1` exits 0.
- The spec's runnable line exits 0 after the change and exits 1 before it.
- `git diff --name-only origin/develop` names the ADR and nothing else outside
  this spec folder.
