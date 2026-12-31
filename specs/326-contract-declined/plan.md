# Implementation Plan: 326-contract-declined

**Branch**: `326-contract-declined` | **Spec**: spec.md

## Summary

Widen `presentIf` to a `{ prop, values }` form, add a top-level `declinedClasses` map, teach the loader, the style check and the audit to read them, and add one rule for a declined class the stylesheet no longer has.

## Design

- `schema/contract.schema.json`: `presentIf` becomes `oneOf` string | `{prop, values}`; `declinedClasses` is an object of class name → non-empty string. The schema is the config surface for contracts (`CLAUDE.md` § Repo rules).
- `src/spec/contracts.mjs` `checkAnatomyNodes`: the existing `unknown-present-if-prop` check reads the prop of either form; a new `invalid-present-if-value` mirrors `invalid-variant-value` beside it. Reuses `prop.values`.
- `src/modules/styles.mjs`: `runUnreadSelectors` already groups contracts by stylesheet and collects stray classes; it skips a declined class and hands its finding to a new `onDeclined` hook beside `onCompared`, and emits `styles/declined-class-gone`. Element location reuses `locateVariantSelector` for the root's modifier.
- `src/modules/anatomy.mjs`: `presentIf` is read by truthiness at its three sites, which already covers the object form; no code change, its docblock names the form.
- `src/cli/commands/audit.mjs`: collects `onDeclined` findings into `decided`, with `decision: {kind: "waived", reason, exemption: "declinedClasses"}`, so the Decisions section shows them. Reuses `renderDecisionsHuman`.
- Docs: `docs/contract-authoring-guide.md`, regenerated `docs/rules.md`, `skills/design-delta-build`/`-docs`/`-author` tables where they describe `presentIf`.

## Surfaces touched

- Published surface: the contract schema and a rule (`.agents/build.md` § Fleet surfaces) → README if it lists rules, `docs/`, CHANGELOG is the release's.
- `docs/rules.md` regenerated (`CLAUDE.md` § Repo rules).
- `core/piles.mjs` / `core/recommendations.mjs` map rules to piles: the new rule gets an entry where `selector-unread` has one.

## Edge cases

| Case | Behavior | Test |
| --- | --- | --- |
| neither declared | same findings | contract-declined: baseline |
| shared stylesheet, one sharer declines | not reported | contract-declined |
| root not located | no class read; gone still checked | contract-declined |
| interpolated selector present | gone check quiet | contract-declined |
| empty reason | load fails | contract-declined |
| value not in prop | `invalid-present-if-value` | contract-declined |
| presentIf object on a string prop | `invalid-present-if-value` | contract-declined |
| gated node under root modifier | mapped | contract-declined |
