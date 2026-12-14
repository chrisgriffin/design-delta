# Plan: The GitHub Action takes a working-directory, exposes counts and score, writes a job summary and pins its actions to a SHA

## Technical context

- `verify --json` already carries `findings.counts` and `healthScore` (`docs/cli.md` § verify): the outputs read it, nothing new is computed (build rung 2).
- The verify step runs `verify --json` into `$RUNNER_TEMP`, then `scripts/action/verify-summary.mjs` turns that payload into `$GITHUB_OUTPUT` lines, a `$GITHUB_STEP_SUMMARY` block and a short log, and exits with `verify`'s status. A script, not inline bash, because the summary is formatting that needs a test (build.md § Script the mechanical), and the repo holds `scripts/**` to 100% coverage.
- The script imports only `src/cli/flags.mjs` (Node builtins only), because it runs from `$GITHUB_ACTION_PATH`, the Action's checkout, where no `node_modules` is installed.
- `working-directory:` on each composite `run:` step. A `uses:` step takes none, so the report step publishes the SARIF file's absolute path as a step output and the upload reads that.
- `upload-sarif` pinned to `107d1bed955603d0450c957e04541fd3660ec063`, the commit `v3` and `v3.39.7` point at today.
- `scripts/ci/check-action.sh` exercises every flag `action.yml` passes, so its `VERIFY_CMD` gains `--json`, its assertions read the JSON, and it runs the summary script against the packed tarball's real output.

## Surfaces touched

- `action.yml` — the input, the outputs, the verify step, the report step's output, the pin.
- `scripts/action/verify-summary.mjs` — new.
- `scripts/ci/check-action.sh` — `--json` and the summary script exercised.
- `__tests__/action-outputs.test.js` — new.
- `docs/github-action.md` — the Inputs row, an Outputs section, the job summary, `sarif-path` relative to `working-directory`.
- Published surface: the Action's inputs and outputs (docs updated; CHANGELOG is written by `release-pr.yml`). No workflow, required check, Routine or cron.
