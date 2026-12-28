# Plan: Let a style variant declare a shadow

## Technical context

- `runStylesCheck` and `runRenderedCheck` read every property in `PROPERTY_DEFS` from a variant as from the base, `boxShadow` included, and `scaffold` drafts it. Only `styleVariant` in `schema/contract.schema.json` leaves it out.

## Design

- `__tests__/variant-box-shadow.test.js` — the variant's shadow through the loader, both checks and `scaffold`. Placed by: `CLAUDE.md`, tests live in `__tests__/`. Reuses: `runMain`, `makeTempRoot`, `SHADOW_LENGTHS`, as `box-shadow.test.js` does.

## Edge cases

- a variant bound to a token whose rule says `none` — `styles/raw-value`. Test: variant-box-shadow › no shadow, bound to a token
- a page that does not render the variant — held to the base. Test: variant-box-shadow › holds the page to the variant it renders
- a drafted variant with a shadow — the contract loads. Test: variant-box-shadow › is drafted by scaffold in a contract that loads

## Surfaces touched

- `docs/contract-authoring-guide.md` — how a variant says it has no shadow.
