# Rule reference

Generated from the rule registries in [`src/index.mjs`](../src/index.mjs) — **do not hand-edit this file**, it is overwritten by `node scripts/generate-rules-reference.mjs` (checked in CI via the same script's `--check` flag).

Every finding this engine emits carries the id of the rule that raised it. There are 71 rules across 6 surfaces.

A rule's severity is a default, not a verdict: `rules["<id>"]` in the project's config overrides it, and `"off"` disables the rule outright. Per-entity waivers go in `exemptions` — see the [config reference](./config-reference.md).

## Severities

| Severity | Meaning |
| --- | --- |
| `error` | A definite contradiction: both sides were read successfully and they disagree. By default the only severity that fails a gated command's exit code (`verify`, `audit --check`); `lint` reports and never gates. |
| `warn` | Real drift the engine is confident about, which is not on its own a defect — an undeclared prop, a hardcoded value, a custom property outside the token system. Reported; does not gate by default, but `verify --fail-on warn` (or `review`) makes it gate. |
| `review` | The engine could not reach a verdict, or the answer is a human's to give. Reported so an unanswered question is never mistaken for a clean result. Does not gate by default; `verify --fail-on review` makes it gate. |

## Rules by surface

- [`tokens`](#tokens)
- [`components`](#components)
- [`styles`](#styles)
- [`anatomy`](#anatomy)
- [`lint`](#lint)
- [`coverage`](#coverage)

### `tokens`

The token layer itself — which tokens a contract declares, which custom properties the code declares, and which of them the code actually references. Answers whether the token system and the stylesheets know about the same set of values.

| Rule | Default severity | What it reports |
| --- | --- | --- |
| `tokens/code-token-undesigned` | review | A code token no design variable maps to, under a top-level group the design side covers (at least one design variable maps to a token in it). The code-only half of token parity; `design.options.codeOnlyGroups` scopes out groups that are code-only by design. |
| `tokens/component-token-unreferenced` | error | No component references this component-tier token and no other token aliases it, whether or not its var is emitted. The component tier is the one named `component` or `components`, or the third of three `lint.tiers`; a token whose id or folder names it in either form belongs to it, whichever form the list holds. Scoped by `tokens/token-unreferenced`'s `ignorePrefixes` and `ignoreSources`; an `exemptions` entry under `tokens/token-unreferenced` or `tokens/token-unemitted` also covers it. |
| `tokens/design-mode-missing` | warn | A design variable and the code token it maps to both carry modes, but one side declares a mode the other has no counterpart for — a theme that exists in code with nothing in design, or the reverse. Modes read out of token ids need one mode name in common first; a token's own `$extensions.mode` does not. |
| `tokens/design-token-ambiguous` | review | A design variable's name matches more than one code token, so no identity was asserted and its value was not compared per-token — a coverage note; `design.options.tokenMap` resolves it for the project. |
| `tokens/design-token-map-unknown` | warn | A `design.options.tokenMap` entry names a code token id the code census does not have — a typo, or a token since renamed. The pairing is not made on that id: a single-id entry counts as design-only, and a per-mode entry compares only its known ids. A mode-scoped id is named with the collapsed id `tokenMap` takes, and a single-id entry lists the code tokens holding the variable's value in `data.sameValue`. |
| `tokens/design-token-mismatch` | error | A design variable maps to exactly one code token by name (design-delta's ADR-003 Amendment 4's candidate rule, or an explicit `design.options.tokenMap` entry), and their resolved values differ — per mode, naming the mode, when both sides carry modes (a code token by its id or in its own `$extensions.mode`) and share a mode name; otherwise on the one folded value. This specific token is wrong on one side. |
| `tokens/design-token-unmatched` | review | A design variable matches no code token by name, but its value appears in code under another token — `data.sameValue` lists those tokens. The design-only half of token parity; `design.options.tokenMap` pairs it when one of them is the counterpart. |
| `tokens/design-value-untracked` | review | A design variable's resolved value does not match any code token's resolved value, anywhere in the project — a coverage signal, not a per-token identity match (matching is by value, never by name). |
| `tokens/emitted-value-mismatch` | warn | A token's var is declared in a stylesheet under `paths.styleRoots` with a value that matches none of the token's values, in any mode — the build's output disagrees with tokens.json. Colors, `rem` and `var()` references are compared after canonicalization; a font stack may append fallbacks, and a gradient's stops may sit inside a `linear-gradient()`, `radial-gradient()` or `conic-gradient()`, after its angle or shape. Raised only when `paths.styleRoots` is configured and every root exists; silent when either side keeps an unresolvable `var()`. |
| `tokens/token-unemitted` | review | No component references this token, no other token aliases it, and its var is declared nowhere in the scanned code — the build never emitted it. Raised only when `paths.styleRoots` is configured and every root exists; scoped by `tokens/token-unreferenced`'s `ignorePrefixes` and `ignoreSources`; each of the two rules' `exemptions` entries also covers the other's finding of the same token. |
| `tokens/token-unreferenced` | review | No component references this token and no other token aliases it. A page saved by `design-delta observe` counts: a token its CSS uses is referenced. A component-tier token is reported by `tokens/component-token-unreferenced` instead. When `paths.styleRoots` is configured and the token's var is declared nowhere in the scanned code, `tokens/token-unemitted` reports it instead; each of the two rules' `exemptions` entries also covers the other's finding of the same token. |
| `tokens/token-untracked` | warn | A CSS custom property is declared in code with no token in the contract mapping to it — a hand-written value that escaped the token system. |
| `tokens/var-fallback-only` | warn | A component uses var(--x) only with a fallback, for a custom property with no declaration anywhere in the scanned code and no token in the contract accounting for it — the fallback is what always renders. Often a typo or a removed token; an override hook left undeclared on purpose can be exempted. |
| `tokens/var-unresolved` | error | A component uses var(--x), with no fallback, for a custom property with no declaration anywhere in the scanned code (a stylesheet declaration, an `@property` rule, a quoted style key or a `setProperty` call) and no token in the contract accounting for it — a typo, or a token that is gone, and a real bug. When the last `design-delta snapshot` recorded the token, the message names the one it was renamed to. |

### `components`

A component's public API: each prop's presence, type, enum values, default value, and required/optional status, compared between the contract and the code.

| Rule | Default severity | What it reports |
| --- | --- | --- |
| `components/binding-file-compare-unreliable` | review | The committed design-to-code binding file differs from what the contract renders as text, but the provider could not compare the two, so the difference is NOT reported as drift. The comparison parses both sides, and the parser is an optional peer dependency: without it installed there is nothing to compare with. `data.ceiling` names why, in the provider's words, and how to fix it; `data.expected` still carries what the contract says the file holds. A file identical to the render still reads as a match with no parser at all. |
| `components/binding-file-missing` | warn | The contract renders a design-to-code binding file and none is committed at the derived path — the mapping a design tool reads to show this component's real code does not exist yet. Applies only to a contract that declares a design source: with no design node there is nothing to bind to, so no binding file is expected. Applicable only when the project configures a binding-file convention; requires an active design provider. The finding carries the rendered content the contract says the file holds, in `data.expected`, so a consumer can write it without the engine ever writing anything; where nothing was rendered the field is `null` rather than absent. |
| `components/binding-file-stale` | warn | The committed design-to-code binding file differs from what the contract renders — the contract moved and the binding did not, so a design tool shows this component's code wrongly. Applies only to a contract that declares a design source, the same gate as `binding-file-missing`. The comparison is structural, not textual: both sides are parsed, so formatting, comments, semicolons, trailing commas and key quoting never count, imports an example body needs beyond the component's own are not drift, what an author put in a toggle's true/false branch is example content and not drift, and a hand-authored example body is neutralized before comparing and is never itself drift. The finding carries the rendered content the contract says the file holds, in `data.expected`, so a consumer can diff against what was actually compared; where nothing was rendered the field is `null` rather than absent. |
| `components/binding-left-over` | warn | A design-to-code binding file under `paths.componentsDir` connects a component the code does not have: its import leads to no file, or to a file that does not export it. It was left behind when the component was deleted, moved or renamed. Not reported when a contract expects the binding, since `coverage/contract-only` covers that component, or when the import leads outside the project. Applicable only when the project configures a binding-file convention; requires an active design provider. |
| `components/enum-values-mismatch` | error | A shared enum prop's values disagree between the contract and the compared side (code or design) — exact and case-sensitive (design-delta's ADR-001 D1). One boundary exception: when every contract value is a number, a design value that is its exact string form ("2" for 2) matches, because a design tool's variant options can only ever be strings. |
| `components/intent-stale` | review | The component's props have changed since `intent.verifiedAgainst` was recorded — the intent text may no longer describe what the component does; re-read it and update the hash. |
| `components/intent-unverified` | review | The contract carries `intent` text but no `intent.verifiedAgainst`, so nothing says which version of the code the text describes — the finding names the current code hash to record. |
| `components/prop-default-mismatch` | warn | A shared prop's default value disagrees between contract and code. |
| `components/prop-missing` | error | A contract declares a prop the compared side (code, or design once design-delta's ADR-003 Phase 5.2's parity runs) does not have. |
| `components/prop-optionality-mismatch` | error | A shared prop's required/optional status disagrees between contract and code. |
| `components/prop-type-mismatch` | error | A shared prop's type disagrees between the contract and the compared side (code or design). For a prop whose `design` marker declares a `mechanism`, the design side is compared against the type that mechanism implies instead, so the finding means the declared translation stopped being true. |
| `components/prop-type-unresolved` | review | A prop's type could not be resolved in code, so the contract's declared type was neither confirmed nor contradicted. Code-only: the design provider's own type vocabulary always resolves or is skipped, never "unknown". |
| `components/prop-unexpected` | warn | The compared side (code or design) has a prop the contract does not declare, or one the contract explicitly forbids via a `"none"` deviation marker. A prop named with a leading `_` is never reported as undeclared: in a contract that name is a comment. |
| `components/unused-component` | review | A contracted component's code file is never imported by any other file under `paths.componentsDir`: relatively, through a path alias, or by the package's own names (`imports` and `exports` in its `package.json`). |
| `components/variant-combinations-mismatch` | review | A contract declaring `invalidVariantCombinations` disagrees with the design component set about which variant COMBINATIONS exist — the design publishes one the contract forbids, or lacks one the contract implies (the product of its enum props' values, minus the forbidden ones). Requires a bindings gather (`gather --bindings` + `ingest --bindings`); a design entry without `variantCombinations` is skipped silently, never reported. |

### `styles`

Where a component's styles get their values — whether each element/property pair binds the token the contract declares, binds a different one, or hardcodes a literal instead.

| Rule | Default severity | What it reports |
| --- | --- | --- |
| `styles/binding-missing` | error | The contract declares a token binding for this element/property that the stylesheet does not have. |
| `styles/binding-unexpected` | warn | The stylesheet binds a token for a property the contract does not declare at all for this element. |
| `styles/declined-class-gone` | warn | A contract's `declinedClasses` names a class the stylesheet it names does not have, so the reason it gives for leaving the class out no longer describes anything. Remove the entry, or name the class the stylesheet now uses. Not reported beside a selector a preprocessor writes out (`.btn-#{$size}`), whose classes the text does not say. |
| `styles/design-binding-missing` | review | The contract declares a token binding, and no variable the design component binds anywhere in its tree maps to that token — component-level coverage: it says the design side never binds the token, not which element should. Element-level precision follows the design-side anatomy mapping. Requires a bindings gather (`gather --bindings` + `ingest --bindings`); a snapshot without `usedVars` is skipped silently, never reported. Three declared bindings are never reported, each stated on the run's `skipped` channel with its reason: one whose style property the active provider declares it cannot express as a node-level variable (see that provider's own `unbindableProperties`), one whose token resolves to zero (an unset value binds no variable), and one a `design.options.tokenMap` redirect sends to a different token than the contract names (out of reach by construction, whatever the design file does). When none of those three skips applies, a component that binds a primitive where the contract declares the semantic token aliasing it is reported, naming the token to bind: components bind semantic tokens (design-delta's ADR-005). |
| `styles/element-unmapped` | review | This anatomy element could not be confidently mapped to a stylesheet selector — a coverage note, never a style finding for its bindings. |
| `styles/raw-value` | warn | The contract declares a token binding for this element/property, but the stylesheet hardcodes a literal value instead. |
| `styles/rendered-raw-value` | warn | On the rendered page, a style the contract binds to a token is a hardcoded value: changing any of the page's custom properties, the token's included, does not move it. A style a breakpoint changes is judged by the page at a phone's width. Read at rest, and in dark mode when `rendered.dark` is set. Needs `rendered` in the config and a run of `design-delta observe`. |
| `styles/rendered-token-mismatch` | warn | On the rendered page, a style follows other custom properties than the token the contract declares for it. Read at rest, and in dark mode when `rendered.dark` is set. |
| `styles/rendered-unchecked` | review | A component or a declared style named in the config's `rendered` block was not judged, and the message says why: the page or the element could not be read, the code, a file it imports, a stylesheet or the config changed since the last `design-delta observe`, no element can be in the state the style is declared for, the page has no custom property for the token, or the config gives no selector for the element. |
| `styles/rendered-undeclared-value` | review | On the rendered page, an element sets a hardcoded value for a style its contract does not declare, such as a height of 37px, or shows one only on hover, on keyboard focus, while pressed, checked or disabled, or in dark mode. A value typed into a media query for a style the contract does declare is reported here too. Zero, `auto`, `none`, percentages, transparent colors, borders that are not drawn, and anything inherited or given by the browser are left out. The page gives lengths in pixels, so `100vh` reads as the pixels it came to. |
| `styles/selector-unread` | review | A rule in a stylesheet a contract names was not checked, because no contract can name it: a selector styling a state no contract state can be written as (`:focus-within`, `:invalid`; a contract state binds only `:hover`, `:active`, `:focus`, `:focus-visible`, `:disabled` and `:checked`), or a class that no contract naming the stylesheet maps to as its root, an anatomy element or a variant of one of its props. A class is reported once, with every selector it is in. A class only inside `:not()`, `:is()`, `:where()`, `:has()` or `:global()` is not read, one inside `:local()` is, and no class is reported while a contract's root cannot be located in the stylesheet. A class a contract sharing the stylesheet names in `declinedClasses` is not reported: the audit lists it under its decisions, with the contract's reason. A coverage note: a project can raise its severity in `rules`. |
| `styles/shadow-token-type` | error | A `box-shadow` names a color token, in the stylesheet or in the contract's `boxShadow` binding. A browser drops that declaration, so no shadow is drawn: a shadow binds a token holding a whole shadow (design-delta's ADR-007). Every rule of the stylesheet is read, whether or not it maps to an anatomy element; a stylesheet several contracts name is read once, each selector reported against the contract whose root selector it is under, else against the stylesheet. A color inside a longer shadow value (`0 1px 2px var(--c)`) is not reported. Needs the token census, so `audit --styles` on its own does not run it. |
| `styles/styling-unread` | review | The component's styling was not checked. Either its contract names no stylesheet in `sources.code.styles` while the code sets class names, inline styles or styles written in script, or imports a stylesheet; or the contract names a stylesheet and declares no `styles` to compare with it; or that stylesheet sets some of the declared styles through a variable or a mixin of its own language, or is written in an indented syntax, and its text does not say what they come to. A component whose page `design-delta observe` read is not reported. A component that sets no styling of its own, or only passes on what its caller gives it, is not reported. |
| `styles/token-gone` | warn | The contract binds a token that the last `design-delta snapshot` recorded and the tokens file no longer has. The message names the token it was renamed to, or says that no new token has its value. A token no snapshot ever recorded is not reported. Needs the token census, so `audit --styles` on its own does not run it. |
| `styles/token-mismatch` | error | Both sides bind a token for this element/property, but to different tokens. |
| `styles/variant-unmapped` | review | A declared style variant could not be confidently mapped to a stylesheet selector, so none of its bindings were checked — a coverage note, never a style finding. |

### `anatomy`

The structure a component renders — which nodes exist, at which positions, as which elements, with which content bound — compared against the anatomy the contract declares.

| Rule | Default severity | What it reports |
| --- | --- | --- |
| `anatomy/attribute-mismatch` | error | The contract declares a DOM attribute value for this node, and the code sets that attribute to a different literal. |
| `anatomy/attribute-missing` | error | The contract declares a DOM attribute for this node that the code does not set — and the adapter resolved the full attribute set, so nothing could be supplying it. |
| `anatomy/attribute-unresolved` | review | The contract declares a DOM attribute for this node, but its value in code is computed, or a spread makes the attribute set unknowable — neither confirmed nor contradicted. |
| `anatomy/content-unbound` | error | The contract binds this node's content to a literal or a prop the code does not render there. |
| `anatomy/coverage-declined` | review | This component's rendered markup could not be resolved to a single, unambiguous structure — no anatomy finding was attempted for it. |
| `anatomy/coverage-partial` | review | This component renders more than one tree; only the structure invariant across every branch was compared, and the positions where the branches disagreed were not checked. |
| `anatomy/element-mismatch` | error | The contract declares what this node is and the compared side has something else: code side, the DOM element the contract declares against the one the code renders; design side, the node type the contract declares against the design layer's own type, for every node below `root` (whose node is the component itself, never a layer). |
| `anatomy/node-missing` | error | The contract declares an anatomy node the compared side does not have: code side, nothing is rendered at the position the contract declares; design side, the design component carries no layer of that name under the parent's own layer — for a variant set, inside the variant it is compared through, the first by name. |
| `anatomy/node-unexpected` | warn | The compared side has a child the contract does not declare at all for this node: a structural (element or component) child code side, a layer design side. |
| `anatomy/variant-missing` | error | The contract declares an anatomy shape — the base tree, or one of its `$variants` — whose root element this component renders on no branch. |
| `anatomy/variant-unexpected` | error | The component renders a branch whose root element no declared anatomy shape claims: the contract does not describe that shape at all. |

### `lint`

Static best-practice checks that need no contract at all: token naming vocabularies, tier layering, ramp monotonicity, and a delegated token-lint rule set. Silent until a project configures it, except tier layering, which has default tiers.

| Rule | Default severity | What it reports |
| --- | --- | --- |
| `lint/contract-enum-invalid` | warn | An enum prop's values are not all in the closed set `lint.contracts.enumVocabularies` declares for that prop name — the contract-side twin of `lint/vocabulary-invalid`, so `size: sm\|md\|lg` in one contract and `small\|medium\|large` in another is a finding, not a silent fork. |
| `lint/contract-name-case` | warn | A contract's prop or anatomy element name does not follow the case `lint.contracts.nameCase` configures — the contract schema only bounds the character set; which case a project uses is its own convention. |
| `lint/design-name-invalid` | warn | A design-side variable or component name does not match the pattern `lint.designNames` configures for its kind — the naming-convention half of what `tokens/design-token-ambiguous` can only report after the fact. |
| `lint/ramp-not-monotonic` | warn | A configured color ramp's perceptual lightness does not move monotonically as its numeric step increases — a step reverses the trend the rest of the ramp establishes. |
| `lint/tier-alias-inverted` | warn | A token aliases one in a HIGHER tier — the layering runs backwards, so a primitive's value now depends on a token built on top of it. Tiers default to primitive, semantic, component; `lint.tiers` replaces them. A tier name also matches with or without one trailing `s` (`component` and `components` name the same tier, whichever the list holds); no other plural form matches, so `alias` does not name `aliases`; an exact name wins. |
| `lint/tier-alias-missing` | warn | A token in a tier above the first one holds a literal value rather than aliasing a lower tier — the inverse of `lint/tier-alias-inverted`. Opt-in: runs only when `rules` names it. |
| `lint/token-rule` | warn | A delegated token lint rule (@terrazzo/parser's `core/*` set) reported a violation. The specific rule id is in `data.rule`. |
| `lint/unknown-dollar-field` | warn | A token or group carries a `$`-prefixed key the DTCG format does not reserve there (`$tyep`, `$vaule`) — almost always a typo, which the parser otherwise drops silently. Opt-in: runs only when `rules` names it. |
| `lint/vocabulary-invalid` | warn | A token's leaf name is not in the closed set `lint.vocabularies` declares for its path — a canonical ordered scale (t-shirt sizes) and a closed state set (hover/active) are the same mechanism under different vocabularies. |

### `coverage`

What the run could NOT compare, and what it was told to skip: a component with no contract, a contract with no component, an exemption that no longer matches anything. A worklist rather than drift.

| Rule | Default severity | What it reports |
| --- | --- | --- |
| `coverage/contract-only` | warn | A contract declares a code source path where no component was found. |
| `coverage/design-missing` | warn | A contract declares `sources.design`, but it does not resolve against the design census (design-delta's ADR-003 Phase 5.1) — the design-side twin of `coverage/contract-only`. |
| `coverage/design-only` | warn | A design-tool component has no contract addressing it at all (design-delta's ADR-003 Phase 5.1) — the design-side twin of `coverage/uncontracted-component`. A component the provider marks private — one the design tool keeps out of its published library — is excluded, counted once in the run's diagnostics, and counted here only when `design.options.includePrivateComponents` is true. |
| `coverage/stale-exemption` | review | An entity is exempted from a rule, but that rule reported nothing matching it — the exemption is stale, or the entity no longer exists. Exemptions are claims to re-verify, not permanent silence (design-delta's ADR-001 D5). |
| `coverage/uncontracted-component` | warn | A component the code exports has no contract referencing it — doubles as the authoring worklist (design-delta's ADR-001 D1). One finding a file, naming every component in it with none. |
| `coverage/unfinished-contract` | warn | A contract still carries one or more `_scaffold` markers left by scaffold authoring — a draft, not a finished contract. |
