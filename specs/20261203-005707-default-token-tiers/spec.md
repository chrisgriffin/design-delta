# Spec: Token tiers have defaults, and an unused component token is an error

## Overview

The engine checks token tiers only when a project lists them, and recognizes one only by the first part of a token's id. A project that keeps its tiers as folders gets no tier checks, and an unused component token is reported like any other unused token. The engine will know three tiers by default (primitive, semantic, component), recognize them by folder as well as by id, report an unused component token as an error, and keep any other unused token at review.

## User scenarios

- A project whose tokens sit in `primitives/`, `semantics/` and `components/` folders gets the tier checks with no `lint.tiers` key.
- A project adds a component token and no component uses it: `audit --check` and `verify` fail, naming the token.
- A project with its own tier names sets `lint.tiers`, and those names replace the defaults.

## Functional requirements

- FR-001: With no `lint.tiers`, the tiers are `primitive`, `semantic`, `component`, lowest first. A `lint.tiers` list replaces them.
- FR-002: A token's tier is read from the first part of its id (before any mode suffix), then from the outermost folder under `paths.tokensFile` whose name is a tier. A tier name also matches its plural. Folders above `paths.tokensFile` never count. A token matching neither has no tier.
- FR-003: The component tier is the tier named `component`/`components`; in a three-tier list that names none, it is the third; otherwise there is none.
- FR-004: `tokens/component-token-unreferenced` (default `error`) reports a component-tier token that no component references and no other token aliases, emitted or not. It replaces, never joins, the other two rules' finding for that token.
- FR-005: The new rule honors `tokens/token-unreferenced`'s `ignorePrefixes` and `ignoreSources`, and an exemption written under either existing rule still covers the token.
- FR-006: `tokens/token-unreferenced` and `tokens/token-unemitted` keep their `review` default.
- FR-007: The tier-direction checks use FR-001 and FR-002. `lint/tier-alias-missing` stays opt-in. A project with no tokens file and no lint config hears nothing new from `lint`.
- FR-008: Everything that handles the two existing rules handles the new one: staged runs, health score, piles, recommendations, `map`.

## Success criteria

- [ ] With no `rules` or `lint` config, an unused token in a `components/` folder or with a `component.` id is an `error` that fails `audit --check`, and an unused primitive, semantic or untiered token is a `review`. **Runnable:** `npm test -- __tests__/token-tiers.test.js -t "an unused component token fails audit --check" 2>&1 | grep -qw "1 passed"` exits 0 (exits 1 on `develop`, where `__tests__/token-tiers.test.js` does not exist yet; the work adds it).
- [ ] With no `lint` config, a primitive that aliases a semantic or component token is reported by `lint`, whether its tier comes from its folder or its id, and `lint.tiers` still replaces the default names.
- [ ] An exemption, `ignorePrefixes` or `ignoreSources` entry written for the existing unused-token rules still covers a component token.
- [ ] A staged run skips the new rule, and the health score, piles, recommendations and `map` count it with the existing two.
- [ ] No doc, schema description or comment still says the engine has no default tiers, and a decision record states the change.

## Out of scope

- A component token that aliases a primitive directly.
- Whether a component token is used only by the component it is named for.
