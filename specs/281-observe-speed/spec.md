# Spec: Observe a heavy page in seconds, not two minutes

Issue: [chrisgriffin/design-delta#281](https://github.com/chrisgriffin/design-delta/issues/281)

## Overview

The probe changes each custom property above the component and reads the
component's styles again. A custom property is inherited, so the browser
restyles the whole page each time. Measured on a page of 1,573 elements and 366
custom properties, one reading at rest takes 49.7 seconds.

## Functional requirements

- FR-1: while properties are changed, everything that is neither around the
  component nor one of its named elements is not displayed, so it is not styled.
- FR-2: if hiding it changes any style that is read, the page is put back whole
  before anything is asked.
- FR-3: every inline style is put back, and an element that had no `style`
  attribute has none after.

## Success criteria

- [x] 1. The same page is observed in a fraction of the time, with the before and after in the pull request.
- [x] 2. The readings are identical to today's on every page tried: three real projects and public design systems, at rest and in every state.
- [x] 3. A component whose styles depend on the size of its container is read as it is on the page.
- [x] 4. The page is left as it was found, with no empty `style` attribute behind.
- [x] 5. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/rendered-speed.test.js` exits 0. It exits 1 today; the work adds that file.
