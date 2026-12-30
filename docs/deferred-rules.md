# Deferred rules

What the rule engine deliberately does not check, and why — so "we skipped that on purpose" is written down rather than remembered.

For what it _does_ check, see the generated [rule reference](./rules.md).

**Impact** = how much real drift the gap would catch. **Complexity** = how hard to implement _and keep honest_ — the second half is what actually costs, since every one of these can be built quickly and wrongly.

| # | gap | impact | complexity | call |
| --- | --- | --- | --- | --- |
| 1 | **Token value comparison** — contract value vs the emitted CSS value | High | High | **Shipped.** The "config path for built CSS" it waited on was already `paths.styleRoots`, which names where the generated token stylesheets live. `tokens/emitted-value-mismatch` compares each emitted declaration a token maps to against the token's value, after canonicalizing colors, `rem` and `var()` on both sides. Agreement with any mode is silence: the engine cannot map a selector to a mode. |
| 2 | **Split `token-unreferenced`** back into unemitted vs unused | Medium | Low | **Shipped.** `paths.styleRoots` already modelled where token declarations live; with it configured and every root on disk, a token whose var is declared nowhere is `tokens/token-unemitted`, and `tokens/token-unreferenced` keeps the emitted-but-unused half. Without it the engine cannot see the token stylesheet and keeps one rule. A component-tier token is `tokens/component-token-unreferenced` either way ([ADR-006](./adr/ADR-006-default-token-tiers.md)). |
| 3 | **Anatomy on dynamic components** — components that decline entirely | High | Very high → partially resolved | Null-guard branches and common-root cases are collapsed; Divergent roots shipped under ADR-002: a contract describes each root with `anatomy.$variants`, matched to the rendered branches structurally. What's still genuinely unresolvable: `.map()` and conditional-render regions — real symbolic execution, not attempted, likely permanent. |
| 4 | **Style parity on unmapped elements** | Medium | High | **Defer in the stylesheet.** Blocked by CSS-module hashing and computed class names. From the stylesheet alone it is surfaced as `element-unmapped`, so the gap is visible rather than silent. **Answered on a rendered page** ([ADR-007](./adr/ADR-007-rendered-styles.md)): `observe` finds the element by selector, whatever its class is called. One page per component is read, in the states ADR-007 lists. |
| 5 | **`invalidVariantCombinations`** — schema accepts it, nothing reads it | Low–Medium | Low | **Shipped design-side, still deferred code-side.** `components/variant-combinations-mismatch` compares the field against the combinations a design component set publishes, at `review` until adjudicated against a real project. The CODE side stays permanently deferred for the original reason: a component's code-side props are a type, never an enumeration of rendered combinations — not observable in code even via a discriminated union, since the extractor classifies each prop independently. |
| 6 | **Subcomponents** — the contract supports them, zero checkers handle them | Low | Medium | **Defer.** Exactly 1 of 41 real specs used a subcomponent. Recorded so the schema's promise isn't mistaken for behavior. |
| 7 | **Design-side rules (spec↔design)** | High | High | **Shipped.** Component/prop parity landed (ADR-003 Phase 5.2); token name/alias parity (Phase 5.3) shipped as per-token design identity by name candidate; design-side token _value_ parity, per mode, followed. Token value parity against the _emitted CSS_ (row 1 above) is a different comparison and shipped separately. |
| 8 | Lint rules | Medium | Medium | **Shipped, scope-bounded.** 9 rules live (`lint/token-rule`, `tier-alias-inverted`, `tier-alias-missing`, `vocabulary-invalid`, `ramp-not-monotonic`, `unknown-dollar-field`, `contract-name-case`, `contract-enum-invalid`, `design-name-invalid`) — see [rule reference](./rules.md). `tier-alias-inverted` runs on the default tiers when `lint.tiers` is absent. `tier-alias-missing` and `unknown-dollar-field` are opt-in: they run only when `rules` names them. `tier-alias-missing` judges a token by its default `$value` alone, so a literal default is reported even when a `$extensions.mode` value aliases. `component/file-bundle`, `component/line-budget`, and the once-shipped `lint/component-dir-case` are deliberately **out of scope**: general directory/file hygiene has no relationship to tokens, contracts, or the design tool, and mature tooling (ESLint, scaffolding generators) already owns it. Not a deferral — a mission-scope boundary. |

## The recurring failure mode, recorded

Four rules shipped or nearly shipped **broken in the same way**: a fixture written to match its own assumption proved the check worked, while the real codebase used a different convention.

| assumed | actually |
| --- | --- |
| variants are `&[data-size="lg"]` | `&.lg` — 0 vs 86 occurrences |
| `border: 1px solid var(--x)` binds no token | it binds one — 14% of var-using declarations |
| a token with no CSS var was never emitted | the token stylesheet lives outside the scanned tree |
| components are `export function X` | 0 of 100; 55 are `const X = …; export default X` |

Each passed its tests, and twice passed review. **Adjudicate every new rule against a real codebase before opening the PR** — a fixture cannot catch this class of bug by construction.
