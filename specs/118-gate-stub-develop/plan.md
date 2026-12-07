# Plan

- Every `uses:` of a chrisgriffin/workflows body moves from `@v1` to `@develop`.
- `evaluator-gate.yml` is rendered from the generic stub of [workflows#124](https://github.com/chrisgriffin/workflows/issues/124): its CI workflow names and its `TARGET_TOKEN` line are this repo's own. It adds `workflow_dispatch` (input `pr`), `workflow_run` on this repo's CI, `push` to `develop`, `edited` on `pull_request`, and `actions: write` for the body's fan-out; `issue_comment` keeps only `created` (the owner's `/autofix`).
- `release-pr.yml` passes `RELEASE_PR_TOKEN` (and `NODE_AUTH_TOKEN` where it did) only: the body at `develop` declares neither `OPS_GH_TOKEN` nor `TARGET_TOKEN`, and a name a body does not declare fails the run at startup.

## Surfaces touched

- migration — merges in the same window as the operator's PR reconciler, which reads the PRs the body hands it and has Routines answer with a `workflow_dispatch`: until it lands, a dispatch, a finished run or a push gates no PR (the script reads none from those events), and a Routine's answer by loop-comment edit starts no gate run here. [workflows#124](https://github.com/chrisgriffin/workflows/issues/124), the generic stub and the template, merges before this; [workflows#122](https://github.com/chrisgriffin/workflows/issues/122) drops the `v1` paths after it, and merged before this it would fail this repo's `v1` Release PR and CI runs.
- cost — one short gate run per finished CI run on a PR, per PR body edit, and per open PR on each push to `develop`; seconds of `ubuntu-latest` each, and a skipped event bills nothing.
