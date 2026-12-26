# Spec: Count a token the rendered page uses as used

Issue: [chrisgriffin/design-delta#245](https://github.com/chrisgriffin/design-delta/issues/245)

## Overview

The token checks look for `var(--name)` in source text. A utility class such as
`bg-primary` never writes it, so its token reads as unreferenced. The page
`observe` opens loads the CSS that class became, which does.

## Functional requirements

- FR-1: `observe` saves, per component, the custom properties the page's CSS
  uses: one a rule or a `style` attribute reads for a real property, and one
  that reaches such a rule through other custom properties.
- FR-2: one that is only declared, or passed only to a custom property nothing
  uses, is not saved as used.
- FR-3: `audit` counts a token as referenced when any custom property it can
  emit is saved as used, or moves an observed style. All three
  unreferenced-token rules and the health score follow.
- FR-4: an observation that is out of date or was not read counts for nothing.
- FR-5: a snapshot an earlier version saved still reads.

## Success criteria

- [ ] 1. A token that moves a style on an observed page, or that the page's CSS uses in a rule, is not reported by `tokens/token-unreferenced`, `tokens/token-unemitted` or `tokens/component-token-unreferenced`, and counts as used in the health score.
- [ ] 2. A token the page only declares, or only passes to another custom property nothing uses, is still reported.
- [ ] 3. An observation that is out of date, or a page that was not read, proves nothing.
- [ ] 4. `docs/` names the styling technologies the engine reads, and how each is read.
- [ ] 5. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/rendered-token-use.test.js 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. The work adds that file.
