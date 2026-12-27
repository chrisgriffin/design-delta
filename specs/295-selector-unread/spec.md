# Spec: Report a stylesheet state or class no contract can name as unread

**Issue**: [#295](https://github.com/chrisgriffin/design-delta/issues/295)

## Overview

A rule in a contracted component's stylesheet that no contract can name is never read, and the audit says nothing: `&:focus-within { … }` on a Button, or a class no contract names (`.other { … }`), gives 0 findings. Silence there reads as a clean component, the gap `styles/styling-unread` (#216) closed for a whole stylesheet. Part of #292.

## User scenarios

- A Button stylesheet gains `&:focus-within { background: var(--other) }`: the audit reports the selector `.button:focus-within` as unread, since no contract state can bind `:focus-within`.
- The same stylesheet gains `.other { background: var(--other) }`: the audit reports the class `.other` as unread, since no element or variant of the contract maps to it.
- A project sets `"styles/selector-unread": "error"` under `rules` and the same finding fails the run.

## Functional requirements

- FR-001: A selector in a stylesheet a contract names that carries an interaction or form state pseudo-class outside the set a contract state can be written as (`:hover`, `:active`, `:focus`, `:focus-visible`, `:disabled`, `:checked`) is reported once, naming the selector.
- FR-002: A class in that stylesheet that no contract naming it maps to (its root's selector, an anatomy element's `codeClass`, name or kebab form, or a variant form of any of its props' values) is reported once, naming the class and the selectors it appears in. A class only inside `:not()`, `:is()`, `:where()`, `:has()` or `:global()` is not read.
- FR-003: The rule is `styles/selector-unread`, severity `review` by default, raisable in `design-delta.json`'s `rules`; it is in the review pile and has a recommendation.
- FR-004: A stylesheet whose root selector a contract cannot locate, or that is written in an indented syntax, reports no class (`styles/element-unmapped` or `styles/styling-unread` already says so).

## Success criteria

- [x] A state the contract cannot bind (such as `:focus-within`), styled in a contracted component's stylesheet, is reported as unread, naming its selector.
- [x] A class in that stylesheet that no contract element or variant maps to is reported as unread, naming the class.
- [x] The finding is a coverage note by default, and a project can raise its severity in `design-delta.json`.
- [x] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/styles-unread.test.js` exits 0.

## Out of scope

- Structural pseudo-classes (`:first-child`, `:empty`) and pseudo-elements (`::before`): they are not states.
- Attribute and tag selectors: a variant's `data-` form is already read, and a tag is not a class.
