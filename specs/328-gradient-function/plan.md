# Implementation Plan: 328-gradient-function

**Branch**: `328-gradient-function` | **Spec**: spec.md

## Summary

Read the stops out of an emitted gradient function on the actual side of `tokens/emitted-value-mismatch`, and let the census's opacity extension scale every stop of a gradient.

## Design

- `src/modules/tokens.mjs`: `gradientStopForms` splits one canonical `(repeating-)linear|radial|conic-gradient(…)` at top-level commas and returns the whole form, the arguments, and the arguments after a first one with no color (`CSS_COLOR`, already there). Applied to the actual forms only for a `gradient` token, beside the `fontWeight` mapping.
- `src/sources/code.mjs`: `withOpacity` scales each stop's color for a gradient and drops its partial alias links; `censusedStops` reads each aliased stop as the census reads it, so its own opacity survives. Reuses `readToken` / `censusedValue`.
- Docs: the rule's `description`, the schema's `opacityExtension` description, regenerated `docs/rules.md` and `docs/config-reference.md`.

## Surfaces touched

- Published surface: a rule's behavior and a config description → regenerated docs; CHANGELOG is the release's.

## Edge cases

| Case | Behavior | Test |
| --- | --- | --- |
| bare stops | match | gradient: `#f00 0%, #00f 100%` |
| angle / `to right` / shape / `from` | dropped, match | gradient: it.each |
| first argument is a color, a bare word included | kept as a stop | gradient: `#000 0%, …`, `currentcolor 0%, …` raise |
| gradient plus another layer | compared whole | gradient: `…, #fff` raises |
| opacity extension | every stop | gradient: opacity test |
| aliased translucent stop | alphas multiply | gradient: translucent test |
