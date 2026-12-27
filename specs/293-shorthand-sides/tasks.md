# Tasks

## Phase 1: Red

- [x] T001 Write `__tests__/styles-shorthand-sides.test.js`: the issue's swap, each part count, gap, the silent cases (literal, `calc()`, fallback), and the unexpected direction; prove it red.

## Phase 2: Build

- [x] T002 Add `parts` to the census's compound of whole `var()`s, `sides` to the `padding`, `margin` and `gap` defs, and read a side from them in `resolveCssFinest` when `compareProperty` asks.
- [x] T003 Fix every comment and doc line that says such a shorthand is never compared.

## Phase 3: Green

- [x] T004 The runnable line exits 0; `npm run verify` and Knip pass.
