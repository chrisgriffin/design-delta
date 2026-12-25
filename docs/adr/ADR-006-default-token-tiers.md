---
status: accepted
date: 2026-12-03
---

# ADR-006: Token tiers have defaults, and an unused component token is an error

## Context

Until now the engine named no tier. The tier rules ran only when a project
listed its tiers in `lint.tiers`, and read a token's tier only from the first
segment of its id. Two things followed:

- A project that keeps its tiers as folders (`primitives/`, `semantics/`,
  `components/`) with ids like `color.bg` got no tier check, and could not
  turn one on.
- The unused-token rules treated every token alike, at `review`. An unused
  primitive is often a deliberate step in a scale. An unused component token
  has no other purpose: it was made for one component, which does not use it.

The rule kept one project's vocabulary out of every other project's report.
Primitive, semantic and component are not one project's vocabulary: they are
the usual names for the three layers, and a project that uses others can say
so.

## Decision

1. `lint.tiers` defaults to `primitive`, `semantic`, `component`, lowest
   first. A list in config replaces the defaults.
2. A token's tier is the one its id's first segment names, then the one named
   by the outermost folder under `paths.tokensFile` that names one. A name
   matches with or without one trailing `s`, in both directions
   (`component` and `components`); no other plural form matches. A token in no tier is outside the model: no tier rule
   reports it.
3. `lint/tier-alias-inverted` runs on the defaults. `lint/tier-alias-missing`
   stays opt-in.
4. `tokens/component-token-unreferenced`, default `error`, reports an unused
   token in the component tier, emitted or not. The component tier is the one
   named `component` or `components`, or the third of three listed names.
5. `tokens/token-unreferenced` and `tokens/token-unemitted` stay at `review`:
   an unused primitive or semantic token is often kept on purpose, and only
   the project can say.

This is the only vocabulary the engine ships. Every other `lint` field stays
silent when absent.

## Consequences

- A project gains findings on upgrade: an error for each unused component
  token, and a warning for any alias that points upward. Each is set back in that project's `rules`. `rules` set for the two
  older rules keep their severity but do not set the new rule's.
- An exemption, `ignorePrefixes` or `ignoreSources` entry written for the two
  older rules still covers a component token.
- A folder called `components` under `paths.tokensFile` now means component
  tokens. A project where it means something else sets `lint.tiers`.
- Adding a fourth default name, or a default for another `lint` field, is a
  new decision, not an extension of this one.
