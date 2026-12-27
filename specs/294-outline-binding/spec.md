# Spec: Let a contract bind an outline's color and width

Issue: chrisgriffin/design-delta#294 (part of #292). Branch: `294-outline-binding`.

## Problem

A contract has no field for an outline, so it cannot ask for a focus ring: deleting a
Button's `&:focus-visible { outline: … }` rule gives 0 findings from `design-delta audit --json`.

## User story (P1)

A design-system author binds the focus ring's color and width in the contract, on the
base or on the variant for the focus state, and the audit reports the ring when the
stylesheet loses it or binds another token.

## Success criteria (the issue's Done means, verbatim)

1. A contract can bind an outline's color and width to tokens, in the base styles and in any state or variant it can bind.
2. A bound outline that the stylesheet no longer declares is reported as a missing binding.
3. An outline that uses a different token than the contract binds is reported as a mismatch.
4. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/styles-outline-binding.test.js` exits 0 (exits 1 today: the work adds this test, and the contract has no outline field)

## Constraints

- A contract with no outline binding reads exactly as it does today: the new field is optional.
