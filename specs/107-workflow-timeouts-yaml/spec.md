# Spec: The workflow-timeouts test checks every workflow file, .yaml included, and refuses a timeout that is not a positive whole number

**Issue**: [#107](https://github.com/chrisgriffin/design-delta/issues/107)

## Overview

`__tests__/workflow-timeouts.test.js` makes every job that is not a reusable-workflow call declare `timeout-minutes`. It reads only files ending `.yml`, accepts any integer (`0` and `-1` pass), and its `"uses" in job` check throws on a job with an empty body. GitHub reads `.yaml` workflows too, and a zero or negative cap is no cap, so the guard has three holes for the workflow added tomorrow.

## User scenarios

- A maintainer adds `.github/workflows/foo.yaml` with an uncapped job: the test fails naming `foo.yaml` and the job.
- A maintainer writes `timeout-minutes: 0`, `-1` or `1.5`: the test reports that job as missing its timeout.
- A workflow carries a job whose body is empty: the test names that job instead of throwing a `TypeError`.

## Functional requirements

- FR-001: The walk reads every file under `.github/workflows/` ending `.yml` or `.yaml`.
- FR-002: A job counts as capped only when its own `timeout-minutes` is a whole number greater than zero.
- FR-003: A job with an empty (null) body is not a reusable-workflow call and is reported by its id.
- FR-004: Each behaviour is pinned by a test case on inline fixtures, the `.yaml` one on a temporary workflows directory.

## Success criteria

- [ ] A workflow file ending `.yaml` with an uncapped job fails the test, naming the file and the job.
- [ ] A job whose `timeout-minutes` is `0`, negative or not a whole number is reported as missing its timeout.
- [ ] A job with an empty body is reported by its id rather than crashing the test.
- [ ] **Runnable:** `npm test -- __tests__/workflow-timeouts.test.js -t "yaml"` prints `Tests:` with at least `1 passed` (prints `Tests: 3 skipped, 3 total`, none passed, on `develop`).

Corrected 2026-12-04 (how the Runnable line is measured, no requirement changed): it read `npx jest …`, which cannot pass on any commit here. The suite is ESM and Jest needs `NODE_OPTIONS=--experimental-vm-modules`, which `npm test` sets (`package.json`); bare `npx jest` exits 1 with `SyntaxError: Cannot use import statement outside a module`, `Tests: 0 total`.

## Out of scope

- Any workflow file change: every workflow here is `.yml` and capped today.
- `timeout-minutes` given as a `${{ }}` expression: none exists here; it would be reported, and a workflow that needs one changes this test with it.
