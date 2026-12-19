# Plan: Keep Node 24/26 running on the push to main once the shared CI skips it

## Technical context

- The input exists on chrisgriffin/workflows `develop`, which every job here calls (`@develop`), and on `v1` since v1.10.0; no gating on a release remains.
- Build rung 7: one input line per job in an existing `with:` block. No check name changes, so no ruleset or `required-checks.mjs` edit.
- The test extends the existing `PUSH_ONLY` loop in `__tests__/ci-workflow.test.js`, so a job added to that list later is held to the same opt-out.

## Surfaces touched

- `.github/workflows/ci.yml` — `skip_main_push: false` on `test_24` and `test_26`, with a comment saying why.
- `__tests__/ci-workflow.test.js` — one case per push-only job.
- `docs/ci.md` § Jobs — says why both jobs opt out.
- none other — no required check, published surface, Routine or cron changes.
