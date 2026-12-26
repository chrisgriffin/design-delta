# Spec: Read a native Figma EASING variable as the cubic bezier it holds

Issue: [chrisgriffin/design-delta#278](https://github.com/chrisgriffin/design-delta/issues/278)

## Overview

`ingest --tokens` drops every native `EASING` variable, so `audit` never
compares an easing token in code against the design file.

## Functional requirements

- FR-1: a `CUSTOM_CUBIC_BEZIER` mode value is stored as
  `cubic-bezier(x1, y1, x2, y2)`, each number rounded as other numbers are.
- FR-2: an alias of one resolves to the same string, in the mode it is read in.
- FR-3: an easing of any other type is not stored, and `ingest` names the
  variable with that type as the reason, instead of folding it into the count.

## Success criteria

- [x] 1. A `CUSTOM_CUBIC_BEZIER` value is stored as `cubic-bezier(x1, y1, x2, y2)`, rounded as other numbers are, for a literal and for an alias of one.
- [x] 2. In the case above, `audit --tokens` reports one `tokens/design-token-mismatch` for `easing/out`. With the code value set to `[0.215, 0.61, 0.355, 1]` it reports none.
- [x] 3. An easing that is not a cubic bezier is skipped by name, with its type as the reason.
- [x] 4. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/providers-figma-normalize.test.js -t "a native easing variable" 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. It exits 1 today: the work adds that test.
