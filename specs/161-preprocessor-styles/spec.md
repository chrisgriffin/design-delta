# Spec: Say a Sass or Less variable was not checked, instead of calling it hardcoded

Issue: [chrisgriffin/design-delta#161](https://github.com/chrisgriffin/design-delta/issues/161)

## Overview

The page check answers for whatever compiled a stylesheet. The text check
reads the same file and does not work out a variable or a mixin, but reports as
if it had: a variable as a hardcoded value, a mixin's styles as missing.

## Functional requirements

- FR-1: the stylesheet census marks a value written with the language's own
  variable or interpolation as unresolved, and a selector that takes a mixin or
  extends another as taking styles the text does not show.
- FR-2: a declared style that is unresolved, or missing from a selector that
  takes a mixin, gives no `styles/raw-value` and no `styles/binding-missing`.
- FR-3: each component with one gets a single `styles/styling-unread` finding
  that names them, unless its page was read.
- FR-4: a stylesheet in an indented syntax is not read as text at all, and FR-3
  covers every style its contract declares.
- FR-5: the token scan reads every stylesheet language.

## Success criteria

- [ ] 1. A variable is never reported as hardcoded, nor a mixin's style as missing.
- [ ] 2. One finding per component names what was not checked; none when its page was read.
- [ ] 3. An indented stylesheet gets that same one finding.
- [ ] 4. A value typed in plainly is still reported.
- [ ] 5. A token used only in a `.sass`, `.less` or `.styl` file counts as used.
- [ ] 6. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/preprocessor-styles.test.js` exits 0. It exits 1 today; the work adds that file.
