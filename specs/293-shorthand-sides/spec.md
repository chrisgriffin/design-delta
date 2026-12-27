# Spec: Compare a padding, margin or gap shorthand of var() tokens side by side

**Issue**: [#293](https://github.com/chrisgriffin/design-delta/issues/293)

## Overview

A `padding`, `margin` or `gap` shorthand with more than one part, every part a whole `var()`, is classified `compound` and the styles check stays silent on it. CSS fixes which part sets which side, so the check can compare each side with the contract. Part of #292.

## User scenarios

- A Button's `padding: var(--inset-sm) var(--inset-md)` changed to `padding: var(--inset-lg) var(--inset-xs)` reports a token mismatch for each side whose token moved.
- A shorthand with a literal, a `calc()` or a fallback in any part stays silent, as today.

## Functional requirements

- FR-001: A 2-4 part `padding` or `margin` shorthand of whole `var()`s without fallbacks gives each side its token by CSS's top, right, bottom, left order; a 2-part `gap` gives row, then column.
- FR-002: Each side is compared like its longhand: a match is silent, a moved token is `styles/token-mismatch`, a side the contract does not declare under a property it declares nothing for is `styles/binding-unexpected`, as a single-var shorthand already is.
- FR-003: Any other multi-part shorthand stays indeterminate and silent.

## Success criteria

- [x] A `padding`, `margin` or `gap` shorthand made only of `var()` tokens is compared side by side with the contract, each side against the token CSS puts on it.
- [x] The swap above reports a mismatch for each side whose token moved, and none for a side that kept its token.
- [x] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/styles-shorthand-sides.test.js` exits 0.

## Out of scope

- The axis shorthands (`padding-block`, `margin-inline`), `inset`, `border-width` and `border-radius`: the issue names only `padding`, `margin` and `gap`.
- `scaffold`, which reads the same resolution but is not the styles check.
