# Spec: SARIF results carry the file and line a finding came from, with rule descriptions and lint findings

**Issue**: [#153](https://github.com/chrisgriffin/design-delta/issues/153)

## Overview

`report --format sarif` gives a contract or token finding its entity id as the uri (`"uri": "badge"`), so GitHub code scanning cannot place it on a PR diff. The rule descriptors carry only an id, and `report` never includes lint findings, the ones that carry a file and line.

## User scenarios

- A PR author running the Action with `sarif: "true"` sees a contract finding annotated on the component's code file and a token finding on the tokens file.
- A reviewer opening a rule in GitHub's code-scanning view reads what the rule means.
- A token lint violation lands on the line in the tokens file it sits on.

## Functional requirements

- FR-001: A component, anatomy or styles finding's uri is its contract's `sources.code.path`, or the contract file when it declares none; an `<id>.<element>` entity resolves to the longest matching contract id.
- FR-002: A tokens finding's uri is the file its token is authored in (a `paths.tokensFile` directory, the token looked up by `data.token`, `data.tokens`, then `entity`), else the tokens file; a directory is never a uri.
- FR-003: `data.file` with `data.line`, where a finding carries them, still win, the line as `region.startLine`; no line is invented.
- FR-004: Each `tool.driver.rules` entry carries the rule's registry `description` as `fullDescription` and its first sentence as `shortDescription`.
- FR-005: `report --format sarif` includes `lint`'s findings, run through the `lint` command itself; a scope flag keeps each lint finding only when it covers the surface that finding reads (token lint `--tokens`, contract lint `--components`, design-name lint by kind), and `--code-only` drops design-name lint.

## Success criteria

- [ ] Every SARIF result's uri is the contract's code path or the token file, with a line wherever the census has one.
- [ ] Each SARIF rule descriptor carries the rule's description.
- [ ] `report` includes lint findings in its SARIF output.
- [ ] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/sarif-locations.test.js` passes (the work adds this file).

## Out of scope

- The GitHub Action itself (#141); the `md`, `terminal` and `pr-comment` formats; a line for a contract or token, which no census records today.
