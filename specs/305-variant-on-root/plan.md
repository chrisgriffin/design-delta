# Plan: Check a style variant written on the component's root or as a bare data attribute

## Technical context

- `locateVariantSelector` looks for candidates only among the selectors nested under the element (`byParent`), so a flat `.panel[data-bleed]` is never a candidate, and only for a root variant the stylesheet has a rule for.
- `buildFileIndex` gains the places a selector passes through (`.frame[data-tone="radar"]` for `.frame[data-tone="radar"] .title`), and the root's variant is looked for among those when it is a child's ancestor.

## Design

- `__tests__/styles-variant-selectors.test.js` — the variant selector forms, end to end from stylesheet text. Placed by: `CLAUDE.md`, tests live in `__tests__/`. Reuses: `censusStylesheetText`, `runStylesCheck`.

## Edge cases

- root variant with no rule of its own, and the contract binds the root too — the root's variant is unmapped, the child's is compared. Test: styles-variant-selectors › a root variant with no rule of its own
- two selectors for one child variant — unmapped. Test: styles-variant-selectors › is not guessed
- a bare attribute for an enum value — unmapped. Test: styles-variant-selectors › is not guessed
- a value two props share, where one prop's class styles only the root — unmapped, as #184 decided. Test: styles-variant-selectors › is not guessed
- a state class no variant names — still `styles/selector-unread`. Test: styles-variant-selectors › a state's class no variant names
- an element styled only in a variant — its base is not compared with that rule. Test: styles-variant-selectors › an element styled only in a variant
- `[data-tone='radar']` and `[data-tone=radar]` — read as `[data-tone="radar"]`. Test: styles-variant-selectors › is compared

## Surfaces touched

- `src/cli/commands/scaffold.mjs` — drafts no base from a variant's rule.
- `docs/contract-authoring-guide.md` — which selectors a variant is looked for as.
- `src/modules/styles.mjs` — the module docblock's variant rule.
