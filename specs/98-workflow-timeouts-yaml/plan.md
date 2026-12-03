# Plan: The workflow-timeouts test states only reasons that are true now that the repo ships js-yaml

## Technical context

- `js-yaml` is already a dev dependency (`package.json`), imported by `__tests__/action.test.js`, `cli-dock.test.js` and `skills.test.js`: no new dependency (build rung 5).
- Parse over keeping the text walk: the regex existed only because no parser shipped, and a parse makes "job-level" mean the job's own key rather than an indent count. It also retires the comment's `ponytail:` line, which named exactly this swap.
- `missingTimeouts(text)` takes one file's text and returns the ids of non-call jobs without an integer `timeout-minutes`; the directory walk and a new inline-fixture case both use it.
- The existing floors (files, call jobs, non-call jobs) stay as they are.

## Surfaces touched

- `__tests__/workflow-timeouts.test.js` — the comment, the parse, and one new case.
- `__tests__/ci-workflow.test.js`, `registry-url.test.js` and `docs-parity.test.js` — each comment cited "no YAML parser in this repo's dependency tree" through this test's reasoning (grep `__tests__/` for `YAML parser`); each now gives a reason true today.
- none other — a test-only change: no published surface, workflow, required check, Routine or cron; no doc under `docs/` describes how this test reads the files (grep for `workflow-timeouts`).
