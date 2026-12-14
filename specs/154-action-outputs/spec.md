# Spec: The GitHub Action takes a working-directory, exposes counts and score, writes a job summary and pins its actions to a SHA

**Issue**: [#154](https://github.com/chrisgriffin/design-delta/issues/154)

## Overview

`action.yml` always runs at the repository root, exposes no outputs and writes no job summary, so a monorepo cannot point it at a package and a later step cannot read the result. It also pins `github/codeql-action/upload-sarif` to the moving tag `v3`. The SARIF locations are #141's, not this spec's.

## User scenarios

- A monorepo sets `working-directory: packages/ui` and every command the Action runs, and the SARIF upload, reads that package.
- A later step in the consumer's job reads `steps.<id>.outputs.error-count` or `health-score` and acts on it.
- A reviewer opens the run's summary page and sees the verdict, the counts, the score and the findings that failed the gate, without opening the log.
- A consumer pinning this Action by tag gets the exact `upload-sarif` commit it was released with.

## Functional requirements

- FR-001: `action.yml` declares a `working-directory` input, default `.`, and every `run:` step runs in it; the SARIF upload reads the SARIF file from inside it.
- FR-002: The Action declares outputs `error-count`, `warn-count`, `review-count`, `exempted-count`, `finding-count` and `health-score`, each read from the verify step; `health-score` is empty when `verify` reports none.
- FR-003: The verify step writes a job summary: the verdict, the counts, the health score, every contract diagnostic and unchecked surface, and the gating findings.
- FR-004: The verify step still exits with `verify`'s own status, and fails when `verify` printed no readable result, so the gate is unchanged.
- FR-005: Every `uses:` in `action.yml` is pinned to a full 40-character commit SHA with its version in a trailing comment.
- FR-006: `docs/github-action.md` documents the new input, the outputs and the job summary.

## Success criteria

- [ ] `action.yml` takes a `working-directory` input that every step runs in.
- [ ] The Action exposes the finding counts and the health score as outputs.
- [ ] The Action writes a job summary.
- [ ] Every third-party action `action.yml` uses is pinned to a full commit SHA.
- [ ] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/action-outputs.test.js` passes (the work adds this file).

## Out of scope

- The SARIF result locations (#141).
- Moving `upload-sarif` from v3 to another major: the pin keeps the major it had.
