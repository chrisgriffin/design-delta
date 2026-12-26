# Spec: Read pressed, checked and disabled, and notice an edited import

Issue: [chrisgriffin/design-delta#274](https://github.com/chrisgriffin/design-delta/issues/274)

## Overview

Two things the rendered-page check does not see: three of the states a
component's styles are declared for, and an edit to a code file that several
components take their styles from.

## Functional requirements

- FR-1: `pressed` is forced through the developer protocol, `:hover` with
  `:active`, on the elements a pointer can reach.
- FR-2: `checked` and `disabled` are set on the element itself, in the same
  synchronous step that reads it, and undone before that step ends: the
  property a native control has, and the attributes libraries mark the state
  with. A label stands for its control. Nothing is clicked.
- FR-3: a style declared for one of these states is judged in it. An element on
  which nothing changes when it is checked or disabled is `rendered-unchecked`:
  a script may draw that state, and the page cannot say.
- FR-4: a declared state no named element can be in is `rendered-unchecked`.
- FR-5: a hardcoded value already reported on hover is not reported again while
  pressed, nor is one the contract declares for hover.
- FR-6: `observe` saves, for each component, the project files its code imports,
  through any number of others, and each one's hash. Packages, imports of types
  alone, images and the files `stylesheets` already holds are left out.
- FR-7: an edited, moved or deleted one puts the components that import it out
  of date, and is named. What any page's CSS reads (`used`) is then dropped too.
- FR-8: an earlier snapshot is still read. A diagnostic says that it knows no
  imports, and one that it was not read in these states.

## Success criteria

- [ ] 1. `observe` also reads each page with its elements pressed, checked and disabled, in light and in dark mode, for the elements that can be in that state. Nothing on the page is clicked.
- [ ] 2. A style a contract declares for one of those states (`when: { "state": "disabled" }`, on a prop with `code: "none"`) is checked there. Any other style that changes there is reported only when it changes to a hardcoded value.
- [ ] 3. A declared state no element on the page can be in is reported as not checked.
- [ ] 4. When a project file that a component's code imports changed since `observe`, directly or through another file, `audit` and `verify` name the file and the components it puts out of date, and judge nothing on their pages. An import of types alone does not count.
- [ ] 5. A snapshot an earlier version saved is still read, and `audit` says what it cannot tell.
- [ ] 6. ADR-007 says how both work and what is still not covered.
- [ ] 7. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/rendered-pressed-checked-disabled.test.js __tests__/rendered-imported-files.test.js 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. It exits 1 today; the work adds both files.
