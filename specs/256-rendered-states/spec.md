# Spec: Check hover, focus, dark mode and shadows on the rendered page

Issue: [chrisgriffin/design-delta#256](https://github.com/chrisgriffin/design-delta/issues/256)

## Overview

The rendered-page check reads each page at rest, in light mode. A color typed in for hover, a focus ring or a dark theme is not seen, and those are where hardcoded values collect. A contract can declare hover and focus styles, and on a page nothing checks them. Shadows are not read at all, and a contract has no way to name a shadow token.

`observe` also reads each page on hover, on keyboard focus and in dark mode, and reads shadows. The method does not change, so ADR-007 is extended.

## Functional requirements

- FR-1: states are forced through the browser's developer protocol on the elements the config names; no pointer moves and no handler runs.
- FR-2: hover skips an element with `pointer-events: none`, and focus applies only to one that can take it, with `:focus-within` on those around it.
- FR-3: `rendered.dark` holds the attributes to set on `<html>`, `{}` for a page that only asks `prefers-color-scheme`. A changed `rendered.dark` puts a saved page out of date.
- FR-4: the snapshot keeps only what differs in each state. One saved by an earlier version still works, with a diagnostic that says to observe again.
- FR-5: a finding carries its state, so an exemption for hover leaves the others.
- FR-6: shadow layers that draw nothing are left out of the value.
- FR-7: custom properties are tested 32 at a time, and one by one only in a group that moves something.

## Success criteria

- [ ] `observe` reads each page at rest, on hover and on keyboard focus, and all three again in dark mode when `rendered.dark` says how the page turns it on.
- [ ] A style a contract declares for hover or focus (`when: { "state": "hover" }`) is checked on the page in that state. Any other style that changes there is reported only when it changes to a hardcoded value.
- [ ] What a contract declares is checked in dark mode as it is at rest, and a difference already reported at rest is not repeated.
- [ ] A contract can bind `boxShadow` to a token. It is checked in the stylesheet and on the page, and a hardcoded shadow is reported.
- [ ] A state that could not be read, and a declared state on a page with nothing to hover or focus, is reported as not checked.
- [ ] ADR-007 says how states are read and what is still not covered.
- [ ] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/rendered-states.test.js 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. The work adds that file.
