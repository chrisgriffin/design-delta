# Spec: The health score covers only what was checked, and unread styling is reported

## Overview

The health score gives full marks for anything it did not check. A project with no contracts scores 100/100, and so does one whose components are styled in a way the engine cannot read, such as utility classes: a hardcoded color there passes with a perfect score. The score should cover only what was checked, and a component whose styling was not read should say so.

## User scenarios

1. A new project runs `init`, then `verify`, with no contract yet. It sees no score and the reason, never 100/100.
2. A project styled with utility classes has contracts. `verify` says no style declaration was read, gives no score, and lists each component whose styling was not checked.
3. A component has a stylesheet its contract does not name. The finding names the stylesheet the code imports.
4. A project whose contracts, styles and tokens are all read sees the score it saw before.

## Functional requirements

1. A pillar with nothing to grade is `null` in `healthScorePillars` and reads "not checked" in text.
2. The total is the graded pillars' points as a share of the points they could earn, out of 100.
3. There is no total when no declared style was compared with a stylesheet: Value Discipline is 60 of the 100 points. No contract is one case of it, with its own reason.
4. `healthScoreReason` in `verify --json` says why there is no score, and is `null` when there is one.
5. `--fail-below` fails a run with no score.
6. `styles/styling-unread` (`review`) reports a contract that names no stylesheet while its code file sets class names, inline styles or styles written in script, imports a stylesheet, or while the contract declares `styles`; and a contract that names a stylesheet and declares no `styles`.
7. A value the caller passes through (`className={className}`) is not the component's own styling.

## Success criteria

- [ ] A run with no contract has no score: `verify --json` gives `healthScore: null`, and the text output says there is no score and why.
- [ ] A part of the score that graded nothing is shown as not checked and earns no points, and a run that read no style declaration has no score.
- [ ] `verify --fail-below <n>` fails when there is no score to compare.
- [ ] A contracted component that sets styling while its contract names no stylesheet is reported by `styles/styling-unread`, at `review`; a component that sets none is not.
- [ ] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/unchecked-styling.test.js` exits 0 (the work adds this file; today it exits 1 with "No tests found").
