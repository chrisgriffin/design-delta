# Spec: Check a style variant written on the component's root or as a bare data attribute

**Issue**: [#305](https://github.com/chrisgriffin/design-delta/issues/305)

## Overview

A style variant is compared only when its rule is nested under the element's own selector, or when the root's variant has a nested rule of its own. Plain CSS that writes a child's variant on the root (`.frame[data-tone="radar"] .title`), or a boolean variant as a bare attribute (`.panel[data-bleed]`), or a design-only state as a class (`.hasError .control`), gets `styles/variant-unmapped`, so none of its bindings are checked.

## User scenarios

- A contract binds `title`'s color when `tone` is `radar`, and the stylesheet says it at `.frame[data-tone="radar"] .title`: the binding is compared, and a wrong token is a mismatch.
- A contract binds the panel's background when `bleed` is `true`, and the stylesheet says it at `.panel[data-bleed]`: the same.

## Functional requirements

- FR-001: A variant's selector is found whether its rule is nested or written flat.
- FR-002: A child's variant is found under the root's variant when the root's variant has no rule of its own, with a descendant or a child combinator, or at the child's own path under the root.
- FR-003: A boolean variant that is `true` is also `[data-<prop>]` and `[data-<prop>="true"]`.
- FR-004: A design-only state CSS has no pseudo-class for is `.has<State>`, `.is<State>`, a class naming the prop and the value, or `[data-<prop>="<value>"]`. `.has<State>` is not taken where another prop has the same value, and a bare `.<state>` never is.
- FR-005: An element whose only rule is a variant's is compared with that variant, never with its base.
- FR-006: Two selectors that could each be the variant are unmapped. A bare attribute is never one value of an enum prop.

## Success criteria

- [x] A variant on a child element, written on the component's root (`.frame[data-tone="radar"] .title`), is compared with the contract: a right token gives no finding, a wrong one is reported.
- [x] A boolean variant written as a data attribute (`.panel[data-bleed]`) is compared the same way.
- [x] A variant for a design-only state with no pseudo-class, written as a class on the root (`.hasError .control` for `when: { state: "error" }`), is compared where the class can only be that state.
- [x] A variant that more than one selector could be still gets `styles/variant-unmapped`, never a guess.
- [x] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/styles-variant-selectors.test.js` exits 0 (exits 1 today: the work adds this test, and the behavior is absent)
