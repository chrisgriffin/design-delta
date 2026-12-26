# Spec: Have init offer to draft the contracts, and say what it could not read

Issue: [chrisgriffin/design-delta#261](https://github.com/chrisgriffin/design-delta/issues/261)

## Overview

`init` writes a config and stops. The project then has no contract, so the first audit has nothing to compare, and the next step (`scaffold`) is a command the reader has to find. When drafting does run, what it could not read goes by as separate lines on stderr, with no total.

`init` goes on: it counts the components with no contract, offers to draft one for each from the code, and ends with what it could and could not read. Drafting from a Storybook manifest or Code Connect files is [#146](https://github.com/chrisgriffin/design-delta/issues/146)'s question and is left out.

## Functional requirements

- FR-1: the drafting pass of `scaffold --uncontracted` is one function both commands call; `scaffold`'s own output does not change.
- FR-2: the question comes after the config questions and before the first write, and only when some component has no contract.
- FR-3: a config that fails validation, or a project with no TypeScript to read with, gets one line saying no component was read and why. The exit code stays 0: the config was written.
- FR-4: ten names are shown under each reason, then a count.
- FR-5: paths are detected in the folder of the config file, so a nested `--config` describes the project beside it.

## Success criteria

- [ ] In a terminal, `init` says how many components have no contract and asks whether to draft them. Nothing is written until that is answered, and cancelling there writes nothing.
- [ ] `--draft` answers yes, with or without a terminal. `--yes` alone writes no contract and names the commands that do, because it is also how a set-up project refreshes its skill files.
- [ ] After drafting, `init` says how many files it read and contracts it drafted, then each component that got none and why, each file with no component in it, and each contract drafted without anatomy, without styles or with a note to settle.
- [ ] It never overwrites a contract.
- [ ] With `--config`, `init` detects the project in the config's own folder, the one every other command reads its paths from.
- [ ] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/init-drafts.test.js 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. The work adds that file.
