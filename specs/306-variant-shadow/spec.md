# Spec: Let a style variant declare a shadow

**Issue**: [#306](https://github.com/chrisgriffin/design-delta/issues/306)

## Overview

A contract can bind `boxShadow` on an element's base styles but not on a variant: the schema rejects the key. A variant that changes or drops a shadow cannot be declared, and `scaffold` drafts a contract that does not load when a variant's rule sets one.

## User scenarios

- A panel has a shadow, and its `bleed` variant has none: the variant says `"boxShadow": "raw(none)"`, and neither check reports it.
- A `raised` variant binds a shadow token: another token, or a hardcoded shadow, is reported.

## Functional requirements

- FR-001: A style variant's `boxShadow` takes the value the base's does.
- FR-002: The source check and the rendered check read it as they read the base's.

## Success criteria

- [ ] A style variant takes the same `boxShadow` value as the base styles: a token, or `raw(none)` for no shadow.
- [ ] The source check and the rendered check both read a variant's shadow: a wrong token or a hardcoded shadow is reported, and a declared `raw(none)` is not.
- [ ] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/variant-box-shadow.test.js` exits 0 (exits 1 today: the work adds this test, and the schema rejects the key)

## Out of scope

- Comparing a `raw()` value with what the stylesheet says: no check does that for any property.
