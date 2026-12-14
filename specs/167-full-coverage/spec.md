# Spec: Cover every statement, branch, function and line, and fail the suite below 100%

**Issue**: [#167](https://github.com/chrisgriffin/design-delta/issues/167)

## Overview

The suite is green but leaves about 1,000 branches and 430 lines of `src/` and `scripts/` unexercised, and nothing stops coverage from slipping further. This spec makes `npm test` collect coverage over every module, fail below 100% on any metric, and adds the tests (or deletes the unreachable code) that get it there.

## User scenarios

- A maintainer adds a branch with no test: `npm test` fails, naming the metric that dropped.
- A maintainer adds a module no test imports: it counts as 0%, so the run fails.

## Functional requirements

- FR-001: `npm test` collects coverage on every run, over `src/**/*.mjs` and `scripts/**/*.mjs`.
- FR-002: Jest's global threshold is 100% for statements, branches, functions and lines.
- FR-003: Every uncovered path gets a test that pins today's behavior, or, when no input can reach it, is deleted.
- FR-004: No `istanbul ignore` or `c8 ignore` comment, and no new `.skip(` or `.only(`.

## Success criteria

- [ ] `npm test` reports 100% statements, branches, functions and lines.
- [ ] Jest fails the run when any of the four drops below 100%.
- [ ] A module under `src/` or `scripts/` that no test imports counts toward coverage as 0%, not as absent.
- [ ] No `istanbul ignore` or `c8 ignore` comment exists in the repo; code no test can reach is deleted instead.
- [ ] **Runnable:** `npm test -- --coverage --coverageReporters=text-summary` prints `100%` on all four summary lines and exits 0 (prints 94.52 / 87.68 / 98.17 / 96.35 on `develop`).

## Out of scope

- Behavior changes for consumers; the conditional real-tokens suite in `sources-code.test.js`, which depends on a file outside the repo.
