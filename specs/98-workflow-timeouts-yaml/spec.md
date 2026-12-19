# Spec: The workflow-timeouts test states only reasons that are true now that the repo ships js-yaml

**Issue**: [#98](https://github.com/chrisgriffin/design-delta/issues/98)

## Overview

`__tests__/workflow-timeouts.test.js` says it reads the workflow files with a regex because "this repo ships no YAML parser". `js-yaml` is a dev dependency and three other tests import it, so the comment's main reason is false. The issue lets the builder either parse with `js-yaml` or keep the text walk with a true reason; this spec parses, which retires the indentation regexes the false reason was holding up.

## User scenarios

- A maintainer reading the test before touching it gets reasons that are true of the repo today.
- A workflow job with no job-level `timeout-minutes` still fails the test, whatever the file's indentation.

## Functional requirements

- FR-001: The test reads each workflow with `js-yaml` and its comment says so, giving no reason that is false of the repo.
- FR-002: A job without `uses:` that lacks a job-level `timeout-minutes` is reported missing.
- FR-003: A step-level `timeout-minutes` does not count as the job's.
- FR-004: A test case pins FR-002 and FR-003 on inline workflow text, so the guard is proven against a failing job, not only against today's files.

## Success criteria

- [ ] The test's comment gives only reasons that are true of the repo today.
- [ ] A job without `timeout-minutes` still fails the test, and a step-level `timeout-minutes` still does not count as the job's.
- [ ] **Runnable:** `grep -c "ships no YAML parser" __tests__/workflow-timeouts.test.js` prints `0` (prints `1` on `develop`).

## Out of scope

- `workflow-stubs.test.js`'s text assertions; no workflow file changes.
