# Plan: Report a stylesheet state or class no contract can name as unread

## Technical context

- `src/modules/styles.mjs`'s `runStylesCheck` reads each contract's elements and variants against `buildFileIndex(file)`. A selector none of them lands on is never visited, so nothing reports it.
- A pass at the end of `runStylesCheck` groups contracts by stylesheet, as `runShadowTokenTypeCheck` does, and walks every censused selector: its classes and pseudo-classes outside parentheses.
- A class is nameable when it is a class of a sharer's resolved root selector, or a class form `locateElementSelector` or `variantCandidateTiers` would look for (`codeClass`, element name and kebab, each prop's value forms). A state is bindable when `STATE_PSEUDO_CLASSES` lists it.
- Entity: the one contract naming the stylesheet, else `selectorOwner`, else the stylesheet.

## Surfaces touched

- `src/modules/styles.mjs` — the rule and the pass.
- `src/core/piles.mjs`, `src/core/recommendations.mjs` — the rule's pile and answer.
- `docs/rules.md` (generated), `docs/contract-authoring-guide.md`, `CHANGELOG` by release — a new published rule id.
- `__tests__/styles-unread.test.js` — new, the runnable line.
