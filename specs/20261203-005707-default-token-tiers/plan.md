# Plan: Token tiers have defaults, and an unused component token is an error

## Technical context

- New pure module `src/core/tiers.mjs`: `DEFAULT_TIERS`, `tierIndexOf(id, source, tiers, tokensFile)`, `componentTierIndex(tiers)`. `core/` because both `modules/lint.mjs` and `modules/tokens.mjs` need it. No dependency does this; it is a few lines (rung 5), so nothing is added.
- `resolveLint` (`src/core/config.mjs`) fills `tiers` with the defaults when the key is absent. A list shorter than two, which the schema rejects anyway, stays unconfigured.
- `runTierCheck` and `runTierAliasMissingCheck` pass each token's census `sources` entry. A census of a single file has no `sources`, so only ids count.
- `runTokensCheck` routes an unused group to the new rule when every token in it is in the component tier.
- `lint` runs the tier check by default only when the tokens file exists, so a project without tokens gets no new diagnostic.
- Id before folder keeps every existing `lint.tiers` project's result.

## Surfaces touched

- published surface: `src/core/config.mjs` and the rule registry — new rule id, two changed default severities, default `lint.tiers`; noted in the PR body (the CHANGELOG is written at release)
- migration — no config key, schema shape or report shape changes. A published consumer gains `error` findings for unused component tokens, `warn` instead of `review` for other unused tokens, and tier-direction warnings; each is reversible in that project's `rules`. A severity set for the two existing rules is kept, and does not set the new rule's.
- `schema/config.schema.json` — `lint.tiers` and `rules` descriptions; `docs/config-reference.md` regenerated
- `docs/rules.md` — regenerated
- `docs/cli.md`, `docs/report-structure.md`, `docs/deferred-rules.md` — tier defaults, the new rule
- `skills/design-delta-token/SKILL.md` — where tiers are read from
- `docs/adr/ADR-006-default-token-tiers.md` and the index — the decision
