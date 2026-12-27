# Plan: outline binding (#294)

## Approach

`outline` is the same shape as `border`: an object with `width`, `color` and `style`
(`style` a plain string, never compared). The contract schema gains it on `styleProps`
and `styleVariant`; `modules/styles.mjs` gains two `PROPERTY_DEFS` rows, `outline.width`
(`outline-width`) and `outline.color` (`outline-color`), whose shared shorthand is
`outline`, so `outline: 2px solid var(--c)` is indeterminate exactly as `border:` is.
`modules/rendered.mjs` reads the two longhands off the page; the probe reads
`outline-width` beside the `outline-color` it already reads.

## Design

- `schema/contract.schema.json`: `outline` on both property sets, reusing `$defs/border`.
- `src/modules/styles.mjs` `PROPERTY_DEFS`: two rows beside `border.*`, flagged
  `declaredOnly` so an element whose contract names no outline is never swept for
  `binding-unexpected` (the constraint). Reuses `compareProperty`/`resolveCssFinest`.
- `src/modules/rendered.mjs` `LONGHANDS`: the two rows; kept out of `REPORTED` so the
  undeclared report stays `outlineColor` as today; "no outline is drawn" when the page
  drew none.
- `src/sources/rendered/probe.mjs`: `outline-width` in the read list.
- Searched: `outline` in `src/` (only the probe's `outline-color` and rendered's
  `UNDECLARABLE.outlineColor`); no other outline handling exists.

## Surfaces touched

- Published surface: the contract schema (`schema/contract.schema.json`) and
  `docs/contract-authoring-guide.md` § Style properties. No rule added or reworded, so
  `docs/rules.md` is not regenerated. CHANGELOG is written by the release.
- `scaffold` drafts from `PROPERTY_DEFS`; it skips the declared-only outline defs, so it drafts as before.

## Edge cases

| Input                                                                                                            | Behavior                                   | Test                   |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------- |
| contract binds `outline.color` on the focus variant, stylesheet `:focus-visible { outline-color: var(--right) }` | no finding                                 | styles-outline-binding |
| same, focus rule deleted                                                                                         | variant unmapped (review), as any variant  | styles-outline-binding |
| same, rule kept with no outline                                                                                  | `styles/binding-missing`                   | styles-outline-binding |
| base binds `outline.width`/`color`, stylesheet another token                                                     | `styles/token-mismatch`                    | styles-outline-binding |
| `outline: 2px solid var(--c)`                                                                                    | indeterminate, no finding (as `border:`)   | styles-outline-binding |
| no outline in contract, stylesheet `outline-color: var(--x)`                                                     | no finding, as today                       | styles-outline-binding |
| schema: `outline` in base and in a variant validates; unknown key under it fails                                 |                                            | styles-outline-binding |
| rendered: declared ring on focus, page follows another var / none drawn                                          | mismatch / unchecked "no outline is drawn" | styles-outline-binding |
