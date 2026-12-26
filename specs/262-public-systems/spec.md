# Spec: Measure how much of a real design system the engine reads

Issue: [chrisgriffin/design-delta#262](https://github.com/chrisgriffin/design-delta/issues/262)

## Overview

The test suite holds only the shapes somebody thought of, so it cannot say how much of a real library the engine reads. A change that reads less, or that finds more on one library and less on another, goes unnoticed until someone tries it.

One command runs the engine over a pinned set of public design systems, says what share of their components it read, and fails when that is worse than the numbers committed here. It is run by hand; no workflow changes.

## Functional requirements

- FR-1: each system is fetched at its commit, only the folders that are read, into the temp folder, and reused by later runs.
- FR-2: a component counts as read when `scaffold --uncontracted` drafts a contract for it. The other two numbers are the ones whose markup was read too, and the error findings an audit gives on contracts just drafted.
- FR-3: the count of what there is reads every exported value with a component's name that is not plainly data. It errs high, so the share is never better than it looks.
- FR-4: the share is counted file by file and never past what a file exports.
- FR-5: naming systems on the command line runs only those.

## Success criteria

- [ ] `npm run public-systems` runs on at least three public design systems, each pinned to one commit, and prints how many of their components were read, for each and overall.
- [ ] How many there were to read is counted without the engine's own finder.
- [ ] The numbers are compared with a committed baseline. A worse one exits 1, and `--update` writes the new ones.
- [ ] Nothing from the systems is installed or executed, and none of their code is committed here.
- [ ] The testing docs say when to run it. No workflow is added or changed.
- [ ] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/read-share.test.js 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. The work adds that file.
