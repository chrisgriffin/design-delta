# CLI reference

Every subcommand of the single `design-delta` bin (ADR-001 D4/D8) — its
flags, its exit codes, and its `--json` payload shape.

One entry point, in-process subcommands, one flag parser. Hand-written, not
generated (unlike
[`docs/config-reference.md`](./config-reference.md) and
[`docs/rules.md`](./rules.md), which mirror a single machine-readable source
1:1) — verified against `src/cli/commands/*.mjs` directly rather than assumed.

## Global flags

Every subcommand accepts these, pulled out of `argv` before dispatch:

| Flag              | Meaning                                                      |
| ----------------- | ------------------------------------------------------------ |
| `--quiet`         | silence progress output (stderr only — never affects stdout) |
| `--config <path>` | path to the project config (default: `design-delta.json`)    |
| `--help`, `-h`    | show the grouped subcommand listing                          |
| `--version`, `-V` | print the installed package version                          |

Two stream invariants hold across every subcommand below (ADR-001 D8):
progress goes to **stderr** via the injected progress bus, never stdout; and
`--json` writes **one JSON document to stdout and nothing else**, so it can be
piped straight into `jq` regardless of how noisy the run was.

Every `paths.*` value, and every contract's `sources.*` path, resolves
against the folder the config file sits in, so `--config
packages/ui/design-delta.json` from the repository root reads the same
project as a run from `packages/ui`. With no config file, they resolve
against the working directory. A path typed on the command line (`--out`,
`--apply`, `--dir`, a raw file for `ingest`) resolves against the working
directory.

`design-delta` with no subcommand, or `--help`, prints the same grouped
listing (grouped by the ADR phase that implements each one) and exits `0`.
An unknown subcommand exits `1` and, for a close-enough typo, suggests the
nearest known name.

## `audit` — read-only census and diff (Phase 1/2)

```
design-delta audit [--components] [--tokens] [--styles] [--anatomy] [--code-only] [--staged] [--contract <id>] [--json] [--check]
```

Runs every implemented contract↔code surface. Four independent surfaces:
`--components` (prop/API parity), `--tokens` (token↔CSS-var parity),
`--styles` (contract style bindings vs the stylesheet), `--anatomy` (declared
element tree vs what a component actually renders). Passing none of the four
runs **all of them** — "everything implemented." Passing one or more selects
only those. `--code-only` skips the design side entirely (Phase 5.1) — no
provider load, no snapshot read, no `coverage/design-only`/`coverage/design-
missing`/`side: "design"` finding of any kind, even where one would otherwise
fire.

### The design side (Phase 5.1 coverage + Phase 5.2 prop parity, `--components`; Phase 5.3 value coverage, `--tokens`)

When `design.provider` is configured AND `design-components.json` (written by
`ingest`) exists and validates, the `--components` surface also resolves
every loaded contract's `sources.design` against it: `coverage/design-only`
(a real design-tool component no contract addresses) and `coverage/design-
missing` (a contract's `sources.design` doesn't resolve).

Once a contract's design address **resolves**, its props are compared the
same way the code side already is — the same rule ids
(`components/prop-missing`/`prop-unexpected`/`prop-type-mismatch`/`enum-
values-mismatch`), reported with `side: "design"` instead of `side: "code"`.
A prop's `design` deviation marker governs the comparison the same way `code`
does on the code side, plus one shape `code` has no equivalent for: `design:
{name, reason}` records a genuine rename, and the design-side lookup happens
under that name instead of the contract's own prop key. `components/prop-
default-mismatch` and `components/prop-optionality-mismatch` never fire
design-side — the active provider's normalized props carry neither a default
nor a required/optional fact, so there is nothing to compare.

Independently, when `design-tokens.json` (written by `ingest --tokens`)
exists and validates, the `--tokens` surface compares each design variable
against the code-side token census in two steps (ADR-003 Amendment 4). First
it derives the variable's **candidate** code tokens by name: split on `/`,
fold each segment, match every token whose trailing id segments equal it
(mode heads collapsed), drop any the value's shape rules out (`Font(…)` can
only be `typography`). A single-segment name matches only a token directly
under a root (`none` → `system.none`), never a nested one.
Exactly one candidate asserts identity — the two values are compared and a
difference is `tokens/design-token-mismatch` (`error`). A color agrees within
one step per channel, and a number (a length, a duration, each cubic-bezier
point) within half a step of the fourth decimal in the unit it was written
in, plus half a float32 step: the precision a design tool's float32 is stored
at.

When both sides are **mode-scoped** and share at least one mode name — code
declares `system/light.*` and `system/dark.*`, the variable carries a value
per mode in `values` — each shared mode is compared against its own code
token and the finding names the mode, instead of one folded value being
accepted whenever any mode agrees (which is how a dark-mode value drifting
alone stayed invisible). A mode present on only one side is
`tokens/design-mode-missing` (`warn`), in both directions. Mode names are
folded for case and separators, so `Light` meets `light` and `High Contrast`
meets `high-contrast`. Sharing a mode name is the gate: a snapshot with no
`values`, an unthemed code token, and a single-mode design collection named
`Mode 1` each share nothing, so the folded comparison runs unchanged and no
mode finding is raised.

A code token can also carry its modes **itself**, one value per mode in
`$extensions.mode`. They pair with the variable's modes by name and compare the
same way, with no `tokenMap` entry. A mode in the token's id or a per-mode
`tokenMap` entry wins over them. Three things differ:

- No shared name is needed. When the two sides have no mode name in common,
  every mode is reported as missing on the other side.
- A variable whose single mode the token does not carry counts as having none:
  its value is compared with the token's `$value`, and only the token's modes
  are reported.
- The token's `$value` is compared when the variable's default mode is one the
  token does not carry.

An alias is read in the mode it is resolved for, on both sides: it takes its
target's value in that same mode, through a chain of aliases, and the target's
base value (its `$value`, or the variable's default mode) when the target lacks
the mode. A bound opacity is read the same way. On the design side `ingest`
does this, matching a mode by name when the target is in another collection or
file. On the code side the two tokens must spell the mode the same, as the
token parser requires.

A text style against
a `typography` token is compared **field by field** on a canonical form
(family folded; weight as a number, `SemiBold` → 600; size in px; line
height as a ratio; letter spacing in em), and the finding names the field
that differs with both values; a field either side cannot express (a
`lineHeight: AUTO`) is left out, never assumed. More than one is
`tokens/design-token-ambiguous` (`review`), listing them, never guessing.
None is design-only: when the value shows up under another code token,
`tokens/design-token-unmatched` (`review`) names those tokens
(`data.sameValue`); when it shows up nowhere,
`tokens/design-value-untracked`. The other direction is
`tokens/code-token-undesigned` (`review`): a code token no variable maps to
(or might, for an ambiguous one), reported only under a top-level group at
least one variable maps into — a group design never gathered says nothing
about parity. `counts.tokenParity`
(`{ matched, mismatched, ambiguous, designOnly, codeOnly }`) totals the
outcomes; every compared variable lands in exactly one of the first four.
The counts describe the tokens, not the report: a rule turned `"off"` or an
exempted finding still counts toward its outcome. A variable mapped to `null`
in `tokenMap` is outside parity entirely. A `tokenMap` id the code census
lacks (a typo, a renamed token) is `tokens/design-token-map-unknown` (`warn`)
and pairs nothing: a single-id entry counts as design-only, and a per-mode
entry compares only its known ids. A mode-scoped id
(`system/dark.color.fg`) is named with the collapsed id `tokenMap` takes
(`system.color.fg`), and a single-id entry keeps the same-value hint in
`data.sameValue`.

Before the candidate step, top-level `tokenMapping` applies the
project's naming convention: `aliasFoldingRules` rewrite a variable's name
into a code path (`color/blue-vivid/50` → `color.vividBlue.50`), and a
`collections` entry whose `collection` matches the variable's census
collection names the code root it maps into (`prefix: "base"` tries the exact
token `base.color.vividBlue.50` first) — or, with `prefix: null`, takes that
collection out of the comparison and out of `counts.tokenParity` entirely.
When the exact token does not exist, the candidate step runs on the folded
name.

`design.options` shapes the candidate step per project, validated by the
provider's `configSchema`: `tokenMap` (`"<variable name>": "<token id>"`,
or `null` to declare a variable has no code token) is the answer when
present; `codeAuthoritativeGroups` (`["system.print"]`) drops candidates
under those prefixes — tokens the design tool has no counterpart for by
construction; `codeOnlyGroups` (`["system.layout"]`) keeps
`tokens/code-token-undesigned` quiet under those prefixes; `ignoreVariables` (substrings, or `/regex/`) skips foreign-
library noise entirely; `includePrivateComponents` (`true`) counts the
tool's private components — a name or path segment starting with `.` or
`_`, kept out of the published library by convention — under
`coverage/design-only`, which skips them by default and states how many in
one `design-private-components-excluded` diagnostic; `units` (`{ "letterSpacing": "%" }`, by name prefix,
longest match wins) declares the unit a bare-number variable is in — a
design tool's `FLOAT` carries none, and the engine never infers one, so
without a declaration such a variable against an `em` token, or against a
`number` token, is incomparable and stays under coverage; against a `number`
token, `"number"` reads it on the token's own scale (a z-index) and `"%"` as
hundredths of it (an opacity of `50` against `0.5`), while a `fontWeight`
token compares with no declaration; `"ms"`/`"s"` declare a bare number a duration, so
it compares against a `150ms` token instead of coinciding with a `150px` one
(a variable the tool itself types as a duration needs no declaration — the
provider renders it with its unit).
All six are optional and unset by default (`includePrivateComponents` reads
as `false`); nothing in the engine names a project's tokens.

Only ONE case is silent, not a diagnostic — `design.provider` genuinely unset
(nothing configured, the same "surface skips, it doesn't fail the run"
convention a missing `tokens.json` follows). Every other outcome is "looked
and it was broken," and gets a `design-*` reason on both `skipped` and
`diagnostics`: `design.provider` naming an unknown provider
(`design-provider-invalid`), `design-components.json` existing but failing
its own schema (`design-snapshot-invalid`, `skipped.design`), or `design-
tokens.json` existing but failing its own schema (`design-token-snapshot-
invalid`, `skipped.designTokens`) — the two snapshot files are validated,
and reported, independently of each other.

### `--contract <id>` — one component's findings

`--contract` takes a contract's `id` and scopes the **report** to that
component, in the human output and `--json` alike. `findings` and `decided`
keep an entry when its `entity` is the id, starts with the id followed by a
`.` (one of its elements, `<id>.root`), or is a file the contract's
`sources.code` names. A `tokens`-surface finding is never in the scoped
list: its entity is a token path or a custom-property name, so a token named
`<id>.something` belongs to the token system, not the component. Nothing the
audit computes changes: every surface runs
over the whole project, and `diagnostics`, `skipped`, `provenance` and the
census counts are what the unscoped run reports, so the scoped list is the
full run's answer for that component.

Under the flag, `counts.findings` and `counts.exempted` count the scoped
lists, and the payload gains `scope`, which carries the project-wide totals:

```json
"scope": { "contract": "badge", "findings": 12, "exempted": 1 }
```

The human output states both numbers on one line. `--check` with `--contract`
exits `1` only when an error-severity finding is in the scoped list: an exit
code that failed on findings the run does not show could not be acted on.
`verify` takes no such flag and stays the whole-project gate.

An id that is not a loaded contract exits `1` and names the loaded ids, and
so does a run whose surfaces load no contracts (`--tokens` alone, which
names none loaded). When a contract file that declares the id failed to
load, the message says so, names the file and prints its diagnostics, so an
invalid contract does not read as a missing one. None of these writes a
report: a typo must not read as a clean component. One id per run.

### Rendered styles (`--styles`)

When the config has a `rendered` block, the `--styles` surface also reads
`rendered-styles.json`, saved by
[`observe`](#observe--save-the-rendered-styles-of-each-configured-page), and
judges each declared binding by what the page showed. A page that was not read
is named under `skipped.rendered` and by `styles/rendered-unchecked`. One whose
code or stylesheets changed since it was saved is named under
`skipped.renderedOutOfDate` instead, and is not scored.

The `--tokens` surface reads the same file: a token the page's CSS uses counts
as referenced, which is how one used only through a utility class does.

### `--staged` — audit the change, not the codebase

`--staged` narrows the run to the files `git diff --staged --name-only`
reports, run in the project root (the config file's folder) like every other
project path here. It is
what makes `audit`/`verify` usable in a pre-commit hook on a large codebase.

Only the **code-side censuses** are scoped: the component files, their
stylesheets, and the CSS custom-property scan. Everything a changed file is **compared against** stays whole — the
token census, the component-usage census, and the contracts themselves. A
staged component is still checked against the full token file, so a `var(--x)`
backed by a token nobody restaged is still resolved rather than reported
missing.

Nine rules do not run at all, and say so on the `skipped` channel with the
reason `requires full-codebase visibility, incompatible with --staged`:

| Rule                                  | Why a partial scope cannot answer it                                                                                                                |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `coverage/uncontracted-component`     | an unstaged contract reads as a component nobody contracted                                                                                         |
| `coverage/contract-only`              | an unstaged component reads as a contract pointing at code that is gone                                                                             |
| `coverage/stale-exemption`            | a waiver whose finding is out of scope reads as a waiver matching nothing                                                                           |
| `tokens/token-unreferenced`           | "no component references this token" is a codebase-wide claim by construction — under a staged scope it fires for nearly every token in the project |
| `tokens/token-unemitted`              | same claim, other half — every unstaged declaration reads as never emitted                                                                          |
| `tokens/component-token-unreferenced` | same claim again, for a component-tier token                                                                                                        |
| `coverage/design-only`                | a git diff never touches Figma — `designCensus` is never staged-scoped, so an unstaged run would flag every unmatched design component              |
| `coverage/design-missing`             | same reasoning, the other direction — the contract list this compares against the census is never staged-scoped either                              |
| `tokens/design-value-untracked`       | same reasoning again — `designTokenCensus` is a project-wide value census, never staged-scoped                                                      |

`tokens/token-untracked`, `tokens/var-unresolved` and
`tokens/emitted-value-mismatch` are **not** skipped: each is a fact about an
occurrence in a file that was actually scanned, so scoping the scan scopes them
honestly. A `var()` an emitted value points into an unstaged file stays
unresolved, and the comparison stays silent rather than guess.

An empty staged diff is a legitimate, clean, empty scope — every code-side
count is `0`, no findings, exit `0`. A staged list that cannot be READ (not a
git repository, `git` not on `PATH`) is an error and exits `1`: "we could not
establish the scope" is not the same answer as "the scope is empty."

`--since <ref>` is deliberately not implemented, and `lint` deliberately has no
`--staged`: its single surface is the token file, and skipping the whole
command because that file was not in the staged diff would hide real
config-level findings.

### `isNew` — new since the last `snapshot`

If [`state.json`](./state-shape.md) exists at `paths.stateFile`, `audit`
reads it (read-only — see that file's own docs) and tags each finding whose
entity is a contracted component with `isNew: true`/`false`. No prior
snapshot, or a finding outside `state.json`'s scope (tokens, lint,
uncontracted entities), leaves `isNew` off the finding entirely. Full
semantics: [`docs/report-structure.md`](./report-structure.md#isnew--new-since-the-last-snapshot).

**Exit codes:** `0` unless `--check` is given AND an error-severity finding
exists across whichever surfaces ran. `audit` is a read-only report — a
contract that failed to load, or a tokens file that failed to parse, is
surfaced either way but never itself flips the exit code. `1` on a flag error,
an unreadable `--config` target, or an unknown rule id in `rules`/`exemptions`.

**`--json` payload:**

```
{
  command: "audit",
  componentsDir: string,
  tokensFile: string,
  provenance?: {              // present when design.provider is configured — ONE of:
    designComponents?: { gatheredAt?, planHash?, providerVersion?, engineVersion?, files?, normalizationStale? } | null,
    designTokens?:     { gatheredAt?, planHash?, providerVersion?, engineVersion?, files?, normalizationStale? } | null,
                              //   null: that snapshot is absent or invalid; {}: it predates provenance
                              //   normalizationStale: the snapshot was normalized by an engine older than the
                              //   provider's normalizationSince for it — the same text as the
                              //   design-[token-]snapshot-normalization-stale diagnostic; re-ingest to clear
    notConsulted?: string,    // the run never read the design side (--code-only, or a scope without components/tokens)
    unavailable?: string,     // the provider failed to load — the same text as the design-provider-invalid diagnostic
  },
  counts: {
    contracts?: number,       // present when components/styles/anatomy ran
    components?: number,      // present when --components ran — the ones read
    exportedComponents?: number, // present when --components ran — every
                              // component the scanned files export, read or not
    tokens?: number,          // present when --tokens ran
    cssVars?: number,         // present when --tokens ran
    styleFiles?: number,      // present when --styles ran
    styleDeclarations?: number, // present when --styles ran — total CSS
                               // declarations censused in contracted style
                               // files, the "style bindings" denominator the
                               // health score normalizes against
    styleBindings?: number,    // present when --styles ran — declared bindings
                               // compared with a stylesheet
    renderedComponents?: number, // present when saved pages were read —
                               // components whose page was read
    renderedBindings?: number, // present when saved pages were read —
                               // declared bindings the pages answered
    anatomyComponents?: number, // present when --anatomy ran
    tokenParity?: {           // present when the design token census ran
      matched: number, mismatched: number, ambiguous: number,
      designOnly: number, codeOnly: number,
    },
    findings: number,
    exempted: number,         // always present, even at 0
  },
  findings: Finding[],        // see docs/report-structure.md
  decided: DecidedFinding[],  // always present; every exempted finding, see
                              // docs/report-structure.md § `decided`
  evaluatedRules: string[],   // the rules this run evaluated: a rule absent
                              // here reported nothing because it never ran, or
                              // is a rendered rule and a page was not read
  diagnostics: Diagnostic[],  // deduplicated across surfaces
  skipped?: {                 // present only if something did not run
    components?: string,      // reason (e.g. no `typescript` install)
    tokens?: string,
    anatomy?: string,
    design?: string,          // the design-components.json side
    designTokens?: string,    // the design-tokens.json side
    designAnatomy?: string,   // anatomy's design half: no layer tree, or --staged
    rendered?: string,        // the config names pages, and some or all were not
                              // read; or --staged, which never reads them
    renderedOutOfDate?: string, // saved pages older than the code or the styles
                              // they show, by component, and what changed
    [ruleId: string]: string, // a rule that did not run, keyed by its id:
                              // skipped by --staged, or its parser is missing
  },
}
```

Each key in `counts` only appears when its surface actually ran, so a
`--tokens`-only run's JSON has no `components`/`styleFiles`/`anatomyComponents`
keys at all — their absence, not a zero, is what "did not run" looks like.

## `lint` — static best-practice checks over the token system (Phase 3)

```
design-delta lint [--json] [--rule <id>]
```

One surface: tokens. Silence is the default, with one exception — a project
with no `lint.rules`/`lint.vocabularies`/`lint.rampPaths` configured, and no
top-level `rules` entry naming an opt-in rule, gets no finding except
`lint/tier-alias-inverted`, which runs on the default tiers (primitive,
semantic, component; see `lint.tiers` in the
[config reference](./config-reference.md)) when the tokens file exists. Two rules have no `lint.*` block and turn on only when
`rules` names them at a severity other than `off`: `lint/unknown-dollar-field`
needs nothing else, and `lint/tier-alias-missing` reads the same tiers.
`--rule` takes **one** id (not repeatable) and filters by the _delegated_ rule
id a consumer sees in a report (e.g. `core/valid-color`), not the engine's own
`lint/token-rule`.

**Exit codes:** `0` normally — `lint` reports, it never gates (that is what
`verify` is for). `1` on a flag error or an unknown rule id in
`rules`/`exemptions`.

**`--json` payload:**

```
{
  findings: Finding[],
  decided: DecidedFinding[],  // every exempted finding with its decision
  counts: { error: number, warn: number, review: number, exempted: number },
  evaluatedRules: string[],   // the lint rules this run evaluated
  diagnostics: Diagnostic[],
}
```

## `verify` — the composed CI gate (Phase 2)

```
design-delta verify [--json] [--staged] [--allow-skipped] [--fail-on <error|warn|review|none>] [--fail-below <0-100>]
```

One pass/fail gate: every contract validates, AND every contract↔code surface
(reusing `audit` wholesale, so the gate and the report can never disagree
about what was checked) reports no finding at or above `--fail-on`'s
severity. Needs no design tool — no credentials, no network, no provider. An
invalid contract fails outright, since it is the fixed point every other
check compares against, regardless of `--fail-on`.

**A run that checked nothing fails.** `verify` fails, naming what was not
checked and why, when no contract loaded (a wrong `--config` folder or
`paths.contractsDir`, an empty checkout), or when a surface the project is
configured for was skipped: components or anatomy (no `typescript` the
engine can use, which includes a major outside the peer range), the
design side (a `design.provider` is set and its `design-components.json` or
`design-tokens.json` is missing or invalid), or the rendered pages (the config
has a `rendered` block and `rendered-styles.json` is missing, invalid, or says
a page could not be read; not under `--staged`). `--allow-skipped` reports those
as `SKIP` lines instead and lets the run pass on its findings. A saved page
older than the code or the styles it shows is named on an `OLD` line and left
out of the score; each component on it gets a `review`-severity
`styles/rendered-unchecked` finding, so it fails the run only under
`--fail-on review`. Every other
diagnostic (a missing tokens file, a stylesheet that would not parse) is
reported and does not fail the run.

`typescript` is resolved from the project first, then from the engine's own
install, so `npx` and global installs read types with the project's compiler.

`--fail-on` picks the threshold severity — that severity and everything worse
than it (worst-first: `error` > `warn` > `review`) fails the gate; anything
milder is reported only. `--fail-on none` relaxes the finding check entirely,
leaving only contract validity gating. Default `error`, matching the gate
before `--fail-on` existed.

`--staged` is handed straight to `audit`, so the gate scopes to the staged
change exactly the way the report does — same scoping, same skipped rules,
all documented under [`audit`](#--staged--audit-the-change-not-the-codebase)
above. Contract validation is deliberately **not** scoped: a contract that
does not validate is a defect in the fixed point every other check compares
against, staged or not. This is the flag a pre-commit hook wants.

`--fail-below <score>` gates on the run's [health
score](./report-structure.md#health-score) — an integer 0-100, digits only, so
`""` or `1e2` is an error rather than a gate — instead of
(or alongside) severity. It **composes with `--fail-on`, never replaces it**:
either gate can fail the run on its own, and both are always computed and
reported regardless of which one is configured. Omitted by default — a
project that never asks for a score gate never gets one, the same "editing a
config must never silently turn an informational run into a red pipeline"
rule `audit` itself follows. A run with [no
score](./report-structure.md#health-score), because no contract was loaded,
no style was compared or `styles/raw-value` is off, fails it at any number.

**Not available under `--staged`.** The score's Token Health denominator and
Consistency pillar are always project-wide, never staged-scoped, so a
staged-scoped score would not measure what `--fail-below` claims — `verify
--staged` reports `healthScore: null` and refuses `--fail-below` outright (an
error, not a silent skip) rather than gate on a number that reads clean
regardless of the actual drift. See
[report-structure.md](./report-structure.md#health-score).

**Exit codes:** `1` if any contract fails to validate, any finding is at or
above `--fail-on`'s severity, the health score is below `--fail-below` or
there is none to compare, OR
something was not checked (above) without `--allow-skipped`. `0` otherwise.

**`--json` payload:**

```
{
  ok: boolean,
  failOn: "error" | "warn" | "review" | "none",
  failBelow: number | null,   // null unless --fail-below was given
  allowSkipped: boolean,
  unchecked: { surface: string, reason: string }[],  // what was not checked; gates unless allowSkipped
  renderedOutOfDate: string | null,  // saved pages older than what they show; never gates
  contracts: { ok: boolean, checked: number, diagnostics: Diagnostic[] },
  findings: {
    counts: {error, warn, review, exempted},
    total: number,
    gating: { ruleId, severity, side, entity, message, data?: { advice } }[],  // the findings at or above failOn; data.advice is the end of message that can be reworded
  },
  healthScore: number | null,        // 0-100, or null when there is no score
  healthScorePillars: {
    valueDiscipline: number | null,   // 0-60, or null when it was not checked
    tokenHealth: number | null,       // 0-20, the same
    consistency: number | null,       // 0-10, the same
    criticalIssues: number | null,    // 0-10, the same
  } | null,                    // null under --staged
  healthScoreReason: string | null,  // why healthScore is null; null when it is not
  diagnostics: Diagnostic[],  // from the underlying audit — gating only through `unchecked`
}
```

## `report` — export findings as artifacts (Phase 3)

```
design-delta report [--format <name,...>] [--out <path>] [--components] [--tokens] [--styles] [--anatomy] [--code-only] [--no-timestamp]
```

Runs the same checks as `audit` (again reused wholesale, never re-composed)
and renders them as one or more artifacts instead of a single terminal report.
`--format` is a comma-separated list; default is `md,terminal`. The scope
flags (`--components`/`--tokens`/`--styles`/`--anatomy`/`--code-only`) pass
straight through to the underlying `audit`.

| Format       | Output                                                                                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `terminal`   | writes to **stdout** — the same human-readable summary `audit` renders (severity → rule → entity, worst first)                                                                                               |
| `md`         | writes `drift-report.md` under `paths.reportDir` (or `--out`) — see [`docs/report-structure.md`](./report-structure.md) for its structure                                                                    |
| `sarif`      | writes `drift-report.sarif` under `paths.reportDir` (or `--out`) — a SARIF 2.1.0 log for GitHub code-scanning ingestion, `lint`'s findings included, see [`docs/report-structure.md`](./report-structure.md) |
| `pr-comment` | writes `drift-report-pr-comment.md` under `paths.reportDir` (or `--out`) — a compact block sized for a single PR comment, see [`docs/report-structure.md`](./report-structure.md)                            |

`terminal`, `md`, and `pr-comment` each render a `Health score: N/100 (…)`
line ([health score](./report-structure.md#health-score)) — the same score
`verify --fail-below` gates on, computed once and shared by both commands.
`sarif` does not carry it (SARIF is finding-oriented; an aggregate score has
no field to render there). `report` has no `--json` flag of its own (below),
so this is where the score shows up for `report` — run `verify --json` for
the machine-readable number.

**Not rendered when a scope flag narrows the run** (`--components`/`--tokens`/
`--styles`/`--anatomy`) — the total would describe only the part that ran.
Only an unscoped `report` computes one; see
[report-structure.md](./report-structure.md#health-score).

`--no-timestamp` omits the "generated at" line, for byte-comparison in CI.
Which artifacts were written is reported on **stderr** (`wrote <path>`), never
stdout — stdout stays exactly the rendered `terminal` output for anything
piping it.

**Exit codes:** `0` normally. `1` on an unknown `--format` name, a flag error,
or a failure writing an artifact to disk.

No `--json` flag — `report`'s whole purpose is human/artifact output; run
`audit --json` directly for the machine-readable payload.

## `decide` — answer the findings code cannot clear (Phase 6)

```
design-delta decide [--port <n>] [--no-serve] [--out <path>] [--apply <file>] [--json] [--no-timestamp]
```

Most findings are not code's to clear: which side of a disagreement is wrong
is the owner's call. `decide` runs the same checks as `audit` and `lint`
(reused, never re-composed), sorts every finding into one pile by who can
clear it, and turns each group outside the code pile into one **decision**
for the owner to answer.

| Pile            | Who decides                                                      |
| --------------- | ---------------------------------------------------------------- |
| `code`          | nobody: code can clear it, and the resolve skill does            |
| `contract`      | the contract's owner                                             |
| `design`        | the design file's owner                                          |
| `tokens-config` | the token system's or the config's owner                         |
| `review`        | a person: the engine reached no verdict, or the answer is theirs |

Which rule goes in which pile is `src/core/piles.mjs`, the only place it is
written down. A rule it does not name falls through to its side: a
`side: "code"` finding at `error` or `warn` on the `components`, `styles` or
`anatomy` surface is `code`, a `design` one `design`, a `spec` one
`contract`, and anything else `review`. A code-side finding on a component
whose contract failed validation is `contract`, never `code`: it compares
against a contract that does not load.

A decision groups one rule's findings in one pile, lists the entities they
name, and offers the answers that can clear that rule. One is
**recommended**, with a one-sentence reason, from a fixed per-rule table
(`src/core/recommendations.mjs`), so the same audit always gets the same
recommendations. Its `id` is a hash of the rule, pile and entities, so the
same findings always give the same ids.

| Answer             | Written to                                                                  |
| ------------------ | --------------------------------------------------------------------------- |
| `accept`           | `exemptions`, as `{entity, subject, decision: "accepted", reason}`          |
| `waive`            | `exemptions`, as `{entity, subject, decision: "waived", reason}`            |
| `track`            | `exemptions`, as `{entity, subject, decision: "tracked", issue}`            |
| `remove-exemption` | `exemptions`: the stale entry a `coverage/stale-exemption` names is deleted |
| `fix-code`         | `paths.decisionsFile`, for the resolve skill to work                        |
| `change-contract`  | `paths.decisionsFile`, for the resolve skill to make                        |
| `change-design`    | `paths.decisionsFile`, for whoever edits the design file                    |

`subject` is the finding's own `data.subject` (the prop, element, property,
attribute or mode it is about), so the entry covers that finding and not the
next one of the same rule on the same entity; it is left out for a finding
that declares none. An entry already there that covers it is not written
again, unless its `expires` date has passed: the new entry replaces that one.

`accept` and `waive` need a reason and `track` an issue reference. An answer
can cover some of a decision's entities and leave the rest for later. A
change answer replaces an earlier one only for the entities it names; the
earlier answer keeps the rest. `coverage/stale-exemption` offers only
`remove-exemption`: an exemption under that rule could never take effect.

**Modes:**

- **Default:** serves the page on `127.0.0.1` (`--port`, default a free
  port) and prints its address. Saving on the page writes the answers and
  stops the command with exit `0`. Ctrl-C stops it with `130` and writes
  no answers. A save is refused when the config or the decisions file
  changed on disk since the command started, so an edit made while the page
  was open is never written over. The server accepts a save only with the per-run token embedded
  in the page it served and a `Host` naming the loopback address. A refused
  save keeps it running so the answer can be corrected.
- **`--no-serve`:** writes the page as one self-contained HTML file to
  `paths.reportDir/decisions.html` (or `--out`) and exits. Saving on it
  downloads an answers file (`schema/decide-answers.schema.json`).
- **`--apply <file>`:** writes an answers file, exactly as a served save
  would.
- **`--json`:** prints `{decisions, code, codeCount, done, snapshots}`
  and writes nothing. `code` is the code pile's findings, the resolve
  skill's work; the page shows only their count. Same inputs, same bytes.

**What it writes, and what it never does.** Only the config's `exemptions`
block (every other key, its order and `_` comments kept) and
`paths.decisionsFile` (`schema/decisions.schema.json`). Every answer is
checked first, and the new config is validated against the config schema:
one bad answer, or a config that would not validate, writes nothing. It
never edits a contract, token, component or design file, and never changes
a rule's severity. `audit`, `lint`, `report` and `verify` stay read-only.

**Answered decisions.** An `accept`/`waive`/`track` answer moves its
findings under `decided`, so the decision does not come back. A change
answer stays in the decisions file and shows on the page as answered until
its findings are gone; the next run whose audit or lint evaluated its rule
reports it `done`, and every run but `--json` removes it, whether or not a
decision is left. A rule that did not run (scoped out, turned `"off"`, or a
design-side rule whose snapshot is missing or invalid) reported nothing, so
its entries are never `done` on that silence. An answers file saved before the findings changed names ids the
current audit no longer produces, and is refused naming them.

The page fetches nothing (no external script, style, font or image), follows
the viewer's light or dark preference, and opens each decision on its
recommended answer, with "Decide later" to leave it out of the save. A
decision already answered with a change opens on "Decide later" and lists
every answer on file, so a save made for another decision leaves it as it
is. A
design-side decision shows when the design snapshot was gathered.

**Exit codes:** `0` on a written save, an applied file, a written page, or
`--json`. `1` on a flag error, an unreadable decisions or answers file, or
a refused answer. `130` on Ctrl-C.

## `contracts` — validate every contract (Phase 1)

```
design-delta contracts [--json] [--dir <path>]
```

Schema- and semantically-validates every contract under `paths.contractsDir`
(or `--dir`, which overrides only that one path for this run). Reads and
reports — never writes a contract, never reaches a design tool or the network.

**Exit codes:** `0` when every contract is valid, including the vacuous case
of none authored yet. `1` when any contract produced a diagnostic. Never `2` —
that code is reserved for "not implemented yet."

**`--json` payload:**

```
{
  command: "contracts",
  ok: boolean,
  contractsDir: string,
  counts: { files: number, valid: number, invalid: number, diagnostics: number },
  contracts: [{ id: string, file: string, valid: boolean }],
  diagnostics: Diagnostic[],
}
```

## `scaffold` — draft a contract from the props census (Phase 6)

```
design-delta scaffold <Component> [--json] [--config <path>]
design-delta scaffold --uncontracted [--json] [--config <path>]
```

Drafts a `*.contract.json` from a component's props census, rather than
requiring hand-authoring from scratch. `<Component>` is the PascalCase
exported name (`SampleButton`); it matches a `.tsx` file's basename
under the configured `componentsDir`, with case, hyphens and underscores
ignored (`SampleButton` → `sample-button.tsx` or `SampleButton.tsx`), or the
directory of an `index.tsx` (`sample-button/index.tsx`) when that directory
holds no file named for it (an `index.tsx` beside `sample-button.tsx` is its
barrel, not a second match). In that file the
component is the export named `<Component>`, never simply the first one, so a
file that exports `CardHeader` above `Card` drafts `Card`. A name no file is
called by is looked for among the exports, so `scaffold CardHeader` finds it in
`card.tsx`.

`--uncontracted` drafts a contract for **every** code component with no
contract in one pass, instead of hand-driving one invocation per component.
The worklist is the same census `coverage/uncontracted-component` uses: every
component every file exports, one contract each, minus those an already-loaded
contract's `sources.code.path` and `title` choose — so an existing contract is
never overwritten. A per-component refusal (props
unreadable, or an output path an existing file already occupies) skips only
that component, with its reason on stderr, and never aborts the pass; the
title used for a scaffolded component is the component's own real exported
name when the census could resolve one, falling back to a guess inferred from
its file's basename — the same way `<Component>` matching works in reverse —
only when it could not, so a filename that loses information (`APIButton`
from `apibutton.tsx`) still drafts the correct `"title": "APIButton"`.
`--uncontracted` and
`<Component>` are mutually exclusive: a positional name alongside the flag is
a flag error, not a filter.

Scope is **props, anatomy, and styles** — `id`, `title`, `sources.code.path`,
`props`, `anatomy` drafted from the same file's structural
census (`sources/react/jsx.mjs`), and `styles` drafted from the
component's own style census (`sources/styles.mjs`). `sources.design` and
`codegen` are omitted entirely, not placeholdered: `codegen`'s own
model-builder already substitutes a placeholder when `sources.design` is
absent.

Refuses (clear error, no partial file written) rather than emitting an empty
shell when: no file matches `<Component>`, more than one file matches
(ambiguous — never guesses which), the component's props could not be read
(no TypeScript install, or a confirmed component whose props extraction
failed), a contract already exists at the target path (never overwrites), a
contract anywhere under the contracts directory already declares the same
`id` or claims the same component (one that fails to load still counts), or the drafted contract fails the same checks `contracts` runs (a
title that is not PascalCase, say): scaffold validates it before writing and
names each failure instead.
Anatomy is never a refusal reason — a component whose render shape the
structural census declines to resolve (a `.map()`, a conditional root, a
fragment, …) still gets a props-only contract; `anatomy` is simply omitted
for it, the same "omit, don't guess" rule `sources.design`/`codegen` already
follow.

The one decline that still drafts an `anatomy` is **divergent roots** — a
component returning DIFFERENT root elements on different branches (`<a>` when
`href` is set, a `<button>` otherwise). No single tree describes it, but the
adapter carries every candidate tree (ADR-002 D5), so omitting would discard
what the census read rather than refuse to guess. The first branch becomes the
base `anatomy` and each further one a `$variants` entry (ADR-002 D1/D2)
holding **only the nodes that differ from the base** (D3, partial override) —
a node the base already describes identically is inherited, never repeated:

```json
"anatomy": {
  "root": { "type": "container", "element": "a", "content": { "$prop": "label" } },
  "$variants": {
    "asButton": {
      "when": "TODO: say when this branch renders",
      "_scaffold": { "todo": "`when` is documentation for a human reader, …" },
      "root": { "type": "container", "element": "button", "content": { "$prop": "label" } }
    }
  }
}
```

Each variant is named from its own root element (`asButton`, `asLink`). `when`
is drafted as a **placeholder, never an invented condition**: it is
documentation the engine cannot check (ADR-002 D4), so it carries the same
`_scaffold: {todo: "…"}` marker every other unresolved value gets. Two
variants declaring the same root element, or a variant declaring the base's,
are `ambiguous-variant-root` at load time, so a branch whose root the base or
another variant already claims is **reported in a `_scaffold` note rather
than drafted** — a scaffolded contract always loads.

When the census resolves only **partially** — the component renders more
than one branch sharing a root, and the branches disagree at some position —
the drafted `anatomy` still covers everything the branches agree on. Each
disagreeing position still gets a node (never silently dropped), with no
`element`/`content` guessed for it and a `_scaffold: {todo: "…"}` note
explaining why, so a human author can grep for `_scaffold` and know exactly
what still needs review. A nested custom component also carries this same
`_scaffold` marker, drafted as `type: "instance"` since scaffold cannot
confirm which contract it should point at.

`styles` drafts once `anatomy` exists — `styles` keys must name
a declared `anatomy` element (schema-enforced), so with no anatomy there is
nothing to key a `styles` block off. It reads the component's style file at
`<component-basename><conventions.stylesSuffix>` (the co-location convention
this repo's own fixtures use; with a list of suffixes, the first listed whose
file reads), maps each anatomy element to a selector with
the SAME rule `styles/element-unmapped` enforces (`modules/styles.mjs`'s
`locateElementSelector`/`locateVariantSelector`), and drafts each mapped
element's `base` and, per declared `enum` prop value, `variants`. An element
the census cannot confidently map to a selector is simply left out of `styles`
— never a `_scaffold` placeholder, matching the review-tier
`styles/element-unmapped` note the audit path itself would emit for it. A class
two props could own (`.sm`, for both `size: "sm"` and `gap: "sm"`) drafts no
variant, by the rule the audit reports as `styles/variant-unmapped`
(`isSharedSelector`); a child styled only under such a class drafts that rule
as its `base`, which is how the audit reads it. A plain CSS literal drafts as the schema's `raw(...)`
escape hatch. A `var(--x)`
reference resolves to a token binding (`{token: "<id>"}`) when its
name matches **exactly one** token in the project's own `tokens.json`
census — the same var-name hypothesis `tokens/token-untracked` already runs,
so a scaffolded binding can never disagree with that check. A var matching
**zero or 2+** tokens is left for a human via `_scaffold: {todo: "…"}`
instead, naming every match for the 2+ case rather than guessing among them
(several tokens can legitimately share one CSS var). Absent
`conventions.stylesSuffix`, no style file on disk, no `tokens.json`, or no
anatomy element mapping to a selector all mean `styles`/a token binding is
simply omitted, never a refusal reason — same as `anatomy`.

**Exit codes:** `0` on a successful scaffold — for `--uncontracted`, on a
completed pass, including one that drafted nothing because no component was
uncontracted. `1` on any refusal above, a flag/config error (a positional
`<Component>` alongside `--uncontracted` included), or a components census
that could not run at all (e.g. no TypeScript install).

**`--json` payload:** without `--uncontracted`, a single record; with it, an
array of the same per-component record (empty when nothing was uncontracted):

```
{
  command: "scaffold",
  id: string,
  title: string,
  file: string,
  output: string,
  propCount: number,
  anatomyNodeCount: number,
  anatomyVariantCount: number,
  anatomyPartial: boolean,
  stylesFile: string|undefined,
  styleElementCount: number,
  styleUnmappedCount: number,
  styleTokenBindingCount: number,
}
```

## `init` — interactive setup wizard (Phase 4)

```
design-delta init [--yes] [--draft]
```

Writes `design-delta.json`. Detects real values from the filesystem
(`paths.tokensFile`, `paths.componentsDir`, `paths.contractsDir`,
`conventions.cssVarPrefix`, `paths.styleRoots`) and prefills each in a prompt
the user can edit; the file gets exactly what the prompts showed, and nothing
they did not. `paths.tokensFile` may be a single DTCG
file or a directory of them; detection proposes a directory only when no
single-file candidate matches. `conventions.cssVarPrefix` is proposed only
when the stylesheets declare prefix + token path (the name an audit looks
for) for more than half of the tokens in that tokens file; with no tokens
file, or no prefix that covers most tokens, none is proposed. A prefix with
no namespace (`--color-bg`) is not proposed either: the engine default `--`
applies. `paths.styleRoots` is the directories besides `componentsDir` the
CSS-var census scans, comma-separated in its prompt. Also prompts for `design.provider`,
offering every provider `src/providers/index.mjs` can resolve plus an
explicit "None" choice; picking "None" writes no `design` block (and clears
an existing `design.provider` if the config already had one). `design.options`
is never prompted for or written — its shape is provider-specific and out of
scope here. `--yes` accepts every detected/existing value
without asking (CI scaffolding, not a way to skip the decisions silently); an
existing `design.provider` is kept as-is rather than being overwritten.
Re-running against an existing config reads it first and merges in only the
fields above — everything else a prior run or hand-edit added (e.g. `lint`,
`rules`, `report`) survives untouched, and a config with nothing to add keeps
its bytes. An existing config `init` cannot parse
(a trailing comma, a comment) is never replaced: `init` names it, leaves it
byte for byte, and exits 1. With no terminal (stdin or stdout not a TTY),
`init` without `--yes` exits 1 having written nothing. With `--config`, values
are detected in that file's own folder, the one every path in it is read from.

Then the contracts. `init` counts the components no contract covers and asks
whether to draft one for each from the code; nothing is written before that
answer, so cancelling there writes nothing either. `--draft` answers yes, with
or without a terminal. `--yes` alone drafts nothing and prints the two
`scaffold` commands that would. The drafting is `scaffold --uncontracted`'s
own pass (below): it never overwrites a contract, and each draft records what
the code does today, to be read and corrected. The report that follows says
how many files were read and contracts drafted, then what is missing: each
component that got no contract and why, each file with no component in it, and
each contract drafted without anatomy, without styles or with a `_scaffold`
note. Ten names are shown under each reason, then a count.

Also writes `.claude/skills/design-delta/SKILL.md` — a generated stub that
links to this package's canonical skill (`skills/design-delta/SKILL.md`,
read from the installed `node_modules/design-delta`) since
Claude Code never discovers a skill inside `node_modules` itself — and one
stub of the same kind for every procedure skill `dock` links (the build,
authoring, refresh, resolve, docs, token, adopt and design-build skills), so a project set up with `init`
alone can find each of them. These are `dock`'s own templates (below),
written through the same writer `dock` uses — one scaffold path, not two — so
they carry no engine prose of their own and are safe to regenerate on every
`init`/`dock` run. If a file already exists at one of those paths and was not
generated by design-delta, it is left untouched and reported as `skipped` —
see `dock` below. `init` writes no hook and no verify skill: those change how
an agent behaves and need wiring, which is `dock`'s to lay. The doctor skill
has no generated stub from either command: it is the maintainer's procedure
and takes a target project a generated file cannot know.

Interactive — no `--json`. **Exit codes:** `0` on success, `1` on an error
(an existing config that can't be parsed, no terminal without `--yes`, or a
write failure).

## `dock` — scaffold a Claude Code hook + skills (Phase 6)

```
design-delta dock [--dir <path>] [--check] [--json]
```

**A version bump is the whole skill update.** Every stub is a pointer into
the installed package, so upgrading `design-delta` updates every procedure
with no re-run. Only two things are copied into the project: each stub's
frontmatter description, which this package changes only on purpose (a test
pins each one), and the set of stubs. A skill added in a release is reached
through the `skills/design-delta/SKILL.md` stub every project has: its
description covers any design-delta request and the packaged router it links
sends the session to the procedure skill for the task. Re-running `dock` adds
that skill's own stub. `dock --check` (below) catches a project that needs
one.

Writes these generic templates under `--dir` (default `.claude`, resolved
against the current working directory): a `hooks/design-delta-verify.mjs`
PreToolUse and PostToolUse hook that shells out to `design-delta verify --json` and turns
drift new since its baseline into stderr feedback naming each finding's rule,
entity and message + exit 2 (run before the first edit with `--before-edit`, it records what already fails the gate
in `.design-delta/hook-baseline.json`, machine-local, so add it to
`.gitignore`, and never blocks that edit; run after an edit with no baseline, it
cannot tell the edit's drift from older drift, so it reports all of it once,
exits 2 and records it; the token to use now, which can end a message, is shown but
not compared, so an older finding whose advice changed blocks nothing; the baseline only shrinks as drift is fixed, never on a run that
checked less (a contract newly invalid, a surface newly unchecked), and
deleting it re-records; the hook also exits 2 when `verify` cannot run or
writes no usable JSON, or the baseline is unreadable, never passing
silently; it runs only a `design-delta` installed in the project or a folder
above it, as in an npm workspace, never one `npx` would download: with none
installed it starts nothing, and after an edit exits 2 saying the edit was not
checked and how to install one, and with no baseline yet marks it so the first
checked run reports all the drift once rather than recording it; it runs from the project root it was written into, whichever
subfolder the agent's shell is in, found from the path it was run by so a
symlinked folder keeps its place, except under a `--dir` absolute or outside
the project, where it runs from the shell's folder), a
`skills/design-delta-verify/SKILL.md` skill telling an agent to run
`verify`/`lint --json` and fix what they report before calling a change done,
a `skills/design-delta/SKILL.md` stub that links to this
package's own canonical skill instead of restating it, and one stub per
packaged procedure skill, each linking the same way to the file of the same
path in this package: `skills/design-delta-build/SKILL.md` (building a
component from its contract), `skills/design-delta-author/SKILL.md`
(writing a component's contract), `skills/design-delta-refresh/SKILL.md`
(refreshing the design snapshot), `skills/design-delta-resolve/SKILL.md`
(working a project's findings down), `skills/design-delta-docs/SKILL.md`
(writing a component's documentation page from its contract),
`skills/design-delta-token/SKILL.md` (adding, renaming, deprecating or
removing a token), `skills/design-delta-adopt/SKILL.md` (adopting
design-delta in a codebase that has never used it) and
`skills/design-delta-build-design/SKILL.md` (building a component in the
design tool from its contract). Each of those stubs reads its
frontmatter description from the packaged skill, so the two cannot
disagree. The generated hook is
not wired into `.claude/settings.json` automatically — its own top-of-file
comment documents the exact `PreToolUse` and `PostToolUse` entries to add, each
naming the hook through `$CLAUDE_PROJECT_DIR` (under a relative `--dir`) so it
starts whichever folder the agent's shell is in. `dock` reads, never
writes, that settings file: once a `PostToolUse` command there names the
hook's path, its human output stops saying how to wire it. `init` (above) writes
every linked stub too, through these same templates and this writer; the
hook and the verify skill are `dock`'s alone.

Recording the first run's drift suits a project adopting design-delta with
drift already there. A project that holds `verify` at zero gating findings
sets `"hook": { "missingBaseline": "empty" }` in `design-delta.json` instead
([config reference](config-reference.md#hook)): a missing baseline is then
an empty one, so drift made where the hook never runs, by a shell command or
before `npm install`, blocks the next edit until it is fixed, with no
baseline file to commit.

It also writes a design-delta section into the project's root `AGENTS.md`,
for agents that read that file rather than `.claude/`: the same `verify
--json` guidance the verify skill gives, and the path of every skill this
package ships under `node_modules/design-delta/skills/`. The section sits
between `<!-- design-delta:start -->` and `<!-- design-delta:end -->`;
`dock` creates `AGENTS.md` when it is missing, appends the section to one
that has none, and on a re-run replaces only what is between the markers,
leaving the rest of the file byte-for-byte as it was. It is written at the
project root whatever `--dir` names. A marker counts only on a line of its
own, so prose that quotes one mid-line stays the project's text. A file with
the start marker and no end marker after it is left untouched and reported
`broken` (`BROKE` in the human output), exit `1`; `--check` then says to fix
the markers, and tells you to re-run `dock` only when another file is stale
or missing.

Nothing in any template names a project, a path, or a convention outside
what `design-delta verify`/`lint` themselves already read from the consumer's
own config — the artifacts are generic by construction, not by omission.

Overwrites the hook and `skills/design-delta-verify/SKILL.md`: both are
generated templates at names this package chose for itself, with no user
content to preserve, so re-running `dock` after an engine upgrade picks up
template changes.

**The linked stubs, `skills/design-delta/SKILL.md`,
`skills/design-delta-build/SKILL.md`,
`skills/design-delta-author/SKILL.md`,
`skills/design-delta-refresh/SKILL.md`,
`skills/design-delta-resolve/SKILL.md`,
`skills/design-delta-docs/SKILL.md`,
`skills/design-delta-token/SKILL.md`,
`skills/design-delta-adopt/SKILL.md` and
`skills/design-delta-build-design/SKILL.md`, are the exception** — each is a name a
project may already use for its own hand-maintained skill, which this
package does not own. A generated stub carries the line ``Generated by
`design-delta init`/`dock` ``, and `dock`/`init` write one only when the
existing file carries that marker (or does not exist yet). Anything else is
left byte-for-byte untouched and reported with the action `skipped` — `SKIP`
in the human output. To hand a generated stub back to your own maintenance,
delete the marker line; to replace your own file with the generated stub,
move yours aside and re-run.

**Exit codes:** `0` unless a flag error, an unwritable `--dir` or a
`broken` `AGENTS.md` section occurs (`1`). Under `--check`, also `1` when a
generated file or the `AGENTS.md` section is `missing` or `stale` (below).

**`--check`** writes nothing. It compares each template with what is on disk
and exits `1` when a linked stub is `missing`, or any generated file is
`stale` (its content differs from what this version would write, such as an
old description; line endings alone do not count, since a checkout may
rewrite them). It exits `0` otherwise: a consumer-owned file is `skipped`,
and a hook or verify skill that was never written (`init` writes neither) is
`absent`, neither of them drift. The `AGENTS.md` section counts like a
linked stub: `missing` when the file or the section is not there, `stale`
when its text differs, `broken` when its end marker is gone, each exit `1`. Run it in CI, or set the GitHub
Action's `check-skills` input, with `dock-dir` set to any `--dir` the
project docked with ([`docs/github-action.md`](./github-action.md)),
so the pull request that bumps `design-delta` fails until someone runs
`dock` and commits the result. Its `--json` payload adds `check: true` and
`ok` to the one below, and each file's `action` is one of `"up-to-date"`,
`"stale"`, `"missing"`, `"skipped"` or `"absent"`.

**`--json` payload:**

```
{
  command: "dock",
  check?: true,              // --check only
  ok?: boolean,              // --check only: false when any file is "missing" or "stale", or agentsMd is "broken"
  dir: string,               // the --dir value (or default), as given
  files: [
    { path: string, action: "wrote" | "up-to-date" | "skipped" },
    // under --check: "up-to-date" | "stale" | "missing" | "skipped" | "absent"
    ...
  ],
  agentsMd: {
    path: "AGENTS.md",
    action: "wrote" | "up-to-date" | "broken",
    // under --check: "up-to-date" | "stale" | "missing" | "broken"
  },
}
```

`"skipped"` only ever appears for the linked stubs, and means a
consumer-owned file was found there and left alone (see above).

## `snapshot` — write state.json with per-entity code, spec and design hashes (Phase 6)

```
design-delta snapshot [--json]
```

Writes `state.json` at `paths.stateFile` (default
`.agents/design-delta/state.json`): one entity per contracted, readable
component, `component:<id>`, each carrying a deterministic `codeHash` (from
the live props census) and `specHash` (from the contract body), plus a
`designHash` (the design census's hash for the contract's design counterpart)
when a provider is configured, its snapshot reads and `sources.design`
resolves; otherwise `designHash` is omitted, never null. It also records every
token's id with a hash of its value, so that when one is renamed `audit` can
say what a leftover `var(--old)`, or a contract still binding the old path,
should be now (`tokens/var-unresolved`, `styles/token-gone`). See
[`docs/state-shape.md`](./state-shape.md) for the full schema.

The **only** command that writes state — `audit`/`verify` read it (never
write it) to tag findings `isNew`, see `audit`'s own section above and
[`docs/report-structure.md`](./report-structure.md#isnew--new-since-the-last-snapshot).
`lint` is unaffected by its existence either way. `movers` lists components
only.

An orphan contract (no `sources.code.path`) or an unreadable component is
skipped with a stated reason — the same "surface skips, it doesn't fail the
run" convention `audit` already follows.

**Exit codes:** `0` unless a flag or config error occurs (`1`).

**`--json` payload:**

```
{
  command: "snapshot",
  output: string,             // paths.stateFile, as written
  counts: { entities: number, skipped: number, tokens: number },
  skipped: [{ id: string, reason: string }],
}
```

## `movers` — entities changed since the last `snapshot` (Phase 6)

```
design-delta movers [--json]
```

A read-only derived query over `state.json` (ADR-001 D6): recomputes each
contracted component's live `codeHash`/`specHash`/`designHash` the same way
`snapshot` does and lists every entity where a recomputed hash disagrees with what the
prior `snapshot` run recorded. Never writes `state.json` — that stays
`snapshot`'s alone.

No `state.json` present (no prior `snapshot` run) is not an error: it prints
"no prior run recorded, nothing to compare" and exits `0`.

Scope matches `snapshot`: components only, compared against whatever a prior
run recorded there — an entity `snapshot` skipped or that didn't exist yet
isn't "changed," so it isn't listed. `designHash` is compared like the other
two: a design hash that appears, disappears or changes since the prior run is a
change, and the reason names it.

**Exit codes:** `0` unless a flag, config, or `state.json` parse error occurs
(`1`).

**`--json` payload:**

```
{
  command: "movers",
  moved: [{ kind: string, id: string, reason: string }],
  sinceRun: string | null,   // prior state.json's `lastRun`, null if none
}
```

## `impact` — blast-radius query (Phase 6)

```
design-delta impact <entity> [--json]
```

A read-only query — never writes anything — answering "what references this,
before I change it": every file that imports/uses a component (relatively,
through a `tsconfig.json` or `jsconfig.json` path alias, through the package's
own `imports` or name, or as the `.js` the build emits), or every place a token is referenced. Both branches reuse an existing census rather than
recomputing "what references this" a second way: the component branch is
`sources/code.mjs`'s `censusComponentUsage`; the token branch is
the token census plus the same candidate-custom-property-name hypothesis
`tokens/token-unreferenced` already computes (see
[`docs/rules.md`](./rules.md)).

`<entity>`'s KIND is decided by its shape, not a flag: a dotted id
(`color.bg.primary`) is a token; a bare PascalCase name with no dot
(`SampleButton`) is a component — the same `<Component>` convention
`scaffold` already established. An entity that is neither is a flag error,
not a guess.

For a component, `<Component>` resolves exactly like `scaffold <Component>`
does: the PascalCase name must match one `.tsx` file's basename (case,
hyphens and underscores ignored, an `index.tsx` by its directory unless a
file there is named for it) under the
configured `componentsDir`. No match, or more than one match
(ambiguous — never guesses which), is an error. Resolution needs no
contract — it reads the componentsDir file tree directly, the same scope
`censusComponentUsage` itself scans, so `impact` works even for a component
nobody has contracted yet.

For a token, `<token.id>` must be an id the token census actually has (a
DTCG dot path, e.g. `color.bg.primary`) — an id absent from
`paths.tokensFile` is an error. `usedBy` covers `var(--x)` REFERENCES only
(never declarations) across every custom-property name the token hypothesizes
— the same one-token-can-emit-many-vars handling a DTCG composite (`shadow`,
`typography`, …) needs, see [`docs/rules.md`](./rules.md)'s
`tokens/token-unreferenced` entry. A token with nothing referencing any of
its candidate vars reports an empty `usedBy`, not an error — the same
"observed absence, not asserted absence" caveat that rule's own severity
carries (the scan only covers `componentsDir`/`styleRoots`).

**Exit codes:** `0` unless a flag/config error, an entity matching neither
kind, no matching component file (or more than one), or no token with the
given id occurs (`1`).

**`--json` payload:**

```
{
  command: "impact",
  entity: string,
  kind: "component" | "token",
  file?: string,        // component only: the matched componentsDir-relative file
  vars?: string[],       // token only: the candidate var name(s) actually referenced
  usedBy: [{ file: string, line: number }],
}
```

## `map` — system-wide ownership overview (Phase 6)

```
design-delta map [--json]
```

A read-only query — never writes anything — reporting, across the whole
scanned tree, who owns what: how much of the codebase is contract-driven
(D1: a component IS owned iff it has a contract) versus unmanaged surface.
design-delta's framing is contract-driven rather than convention-based.

No new census and no new rule: `map` reuses `audit`'s own `--components
--tokens` surfaces wholesale (the same reason `verify`/`report` reuse `audit`
rather than re-composing its checks — a second assembly would drift from the
first the moment a rule changes). `components.contracted` is never counted
directly; it's every loaded contract minus the ones `coverage/contract-only`
already found homeless and minus the ones with no `sources.code.path` at all
(`components.draft`, below), so it can never disagree with that rule about
who counts as contract-only. `tokens.unreferenced` is the set of distinct token
ids named across every `tokens/token-unreferenced`, `tokens/token-unemitted` and
`tokens/component-token-unreferenced`
finding's `data.tokens` — each rule groups multiple token ids under one finding when they share a
candidate CSS var, so this counts ids, not findings.

**Neither count is a confirmed fact — read the caveats before trusting a
number:**

- **`components`/`tokens` are `null`, not a confidently-wrong count, when
  `audit` skipped that surface** (no `typescript` installed, an unparseable
  `tokens.json`) — the same "a skipped surface is not everything" rule
  [`report-structure.md`](./report-structure.md) already applies. Check
  `skipped` (below) before reading either as zero unmanaged surface.
- **`exempted`** is `audit`'s own `counts.exempted`, surfaced because an
  exempted `coverage/contract-only` finding, or one of those three token
  rules', is invisible to `map` entirely — `contracted`/`referenced` can silently
  include an exempted entity; `audit --json`'s `decided` names which
  ones. The same hazard applies if a project turns
  `coverage/contract-only` or any of those three token rules `"off"` entirely in `rules` — the finding never exists to begin with, and `contracted`/
  `referenced` read exactly like a genuinely clean project either way.
- **`tokens.referenced` means "not flagged unreferenced," not "confirmed
  referenced."** A token scoped out by `tokens/token-unreferenced`'s own
  `ignorePrefixes` or `ignoreSources` option (both scope
  `tokens/token-unemitted` and `tokens/component-token-unreferenced` too), or
  under a rule turned `"off"`, is never evaluated
  at all and reads as referenced here — `map` has no signal distinguishing
  "confirmed" from "never checked."
- **`components.draft`** lists every contract with no `sources.code.path` at
  all — an aspirational contract with nothing yet to compare against
  (`modules/components.mjs`'s own term). Neither
  `coverage/uncontracted-component` nor `coverage/contract-only` ever fires
  for one, so `map` loads contracts directly to give it its own bucket
  rather than silently folding it into `contracted`.

**Exit codes:** `0` unless a flag/config error occurs, or the inner audit
produces no readable result (`1`) — a skipped surface does not fail the
command, matching every other skip in this engine (diagnostics report, they
never gate).

**`--json` payload:**

```
{
  command: "map",
  components: {
    contracted: number,
    uncontracted: string[],   // same set coverage/uncontracted-component finds
    contractOnly: string[],   // same set coverage/contract-only finds
    draft: string[],          // contracts with no sources.code.path at all
  } | null,                   // null when audit skipped the components surface
  tokens: { total: number, referenced: number, unreferenced: number } | null,
                               // null when audit skipped the tokens surface
  exempted: number,           // audit's counts.exempted — see caveats above
  skipped?: { components?: string, tokens?: string },  // present only if non-empty
}
```

## `query` — read-only inventory questions (Phase 6)

```
design-delta query <subject> [--json]
```

A read-only query — never writes anything — answering a question ABOUT the
project rather than reporting drift IN it. It registers no rule, produces no
findings, reads no `rules`/`exemptions` severity, and nothing gates on it;
[`docs/rules.md`](./rules.md) is deliberately silent about it.

One subject today, `raw-values`. `query` is already the namespace a second
one would land in, but the general framing is not built ahead of a second
real caller.

### `query raw-values`

Lists every literal CSS declaration in the project's stylesheets, and says
for each whether any token carries that exact value.

Scans every file under the configured `paths.componentsDir` and
`paths.styleRoots` whose name ends in `conventions.stylesSuffix`, or in any
suffix when it is a list — the same
config-driven scan `censusCssVars` uses, and the same one the removed
`styles/raw-value-uncontracted` rule used to run. An unconfigured
`stylesSuffix` means nothing to scan, which is an empty listing, not an error.

A `var(--x)` reference is not a literal and never appears. `matchesToken` is
an EXACT match against the token's CSS-OUTPUT value (`cssValue`), never a
fuzzy or nearest-token distance: a token whose authored `$value` is
`#111111` may census as `#111`, and a composite type that expands to multiple
CSS properties (`typography`, occasionally `shadow`/`border`) has no single
`cssValue` at all and so can never match one declaration. Nor does a token
whose value the CSS transform cannot read — a duration in the legacy string
form (`"150ms"` rather than `{"value": 150, "unit": "ms"}`), or a composite
or alias built on one — which the token census reports as a
`token-value-unreadable` diagnostic instead.

**This is an inventory, not a check.** "Use tokens, not literals" belongs in
the project's own stylelint config, where it fires at edit time — an
uncontracted literal is a fact about a stylesheet, not a disagreement between
a contract and one of its sides, which is why the rule form of this scan was
removed. Use this when you want to ask what is there.

A style file the scan finds but the census cannot read (missing, unreadable)
is reported as a `diagnostic` beside the listing, never dropped silently — it
is already absent from `files`, so staying quiet would put an undercount
forward as a complete answer. It does not change the exit code: the answer
still stands for every other file.

**Exit codes:** `0` for an answer, however many literals it contains — an
inventory has no failing size, and a diagnostic about one unreadable file is
still an answer. `1` only when the command cannot answer at all: a flag
error, an unknown or missing subject, an unreadable config, or a failed token
census (reporting every literal as unmatched because the tokens never loaded
would be a dishonest answer, not an empty one).

**`--json` payload:**

```
{
  command: "query",
  subject: "raw-values",
  files: number,            // style files actually censused
  literals: [{
    file: string,           // project-relative, POSIX separators
    selector: string,
    property: string,
    value: string,
    matchesToken: boolean,  // exact match against some token's cssValue
  }],
  diagnostics?: [{ code: string, file: string, message: string }],
                            // omitted entirely when there are none
}
```

## `gather` — print the plan an agent needs to census the design side (Phase 5.1 components + Phase 5.3 tokens)

```
design-delta gather [--tokens] [--bindings] [--config <path>]
```

The engine is a deterministic Node CLI with no agent inside it, so `gather`
never calls a design tool itself — it decides WHAT to gather and prints that
as one JSON document: which MCP tool to run, with which arguments, for which
targets, and where to write each raw response (relative to the working
directory, under the config folder's `paths.snapshotDir`). An agent reads the plan, runs
it, and writes each raw response verbatim as the `payload` of the envelope
`ingest` reads (`{provider, planHash, fileKey, gatheredAt, payload}`, plus
the target's `tool` for a token target); `ingest` is what turns those raw
files into the normalized snapshot `audit`/`verify` read. The packaged skill
[`skills/design-delta-refresh/SKILL.md`](../skills/design-delta-refresh/SKILL.md)
is the whole procedure.

No `--tokens`: the COMPONENT plan — one target per addressed contract's FILE
KEY, since the component-listing tool has a bulk per-file form. `--tokens`:
the TOKEN plan instead — TWO targets per addressed file key, both Desktop
Bridge tools that read the file the agent has open: `figma_get_variables`
(every local variable, with its type, typed value per mode, alias target and
collection) and `figma_get_text_styles` (every local text style, with
unit-bearing line height and letter spacing). Structured, file-level, any
plan tier. The variables tool pages a large file, so each variables target
asks for one page (`page`, `pageSize`). The first plan names page 1 alone;
once that page is saved at its `outputPath`, `gather --tokens` reads how many
pages the file has and names one target per page (`<fileKey>-variables-page-
<n>.json` from page 2). `ingest --tokens` joins a file's pages into one
census, and names any page not given as a skip. The two plans are separate (different tools,
different output files), run as two separate agent passes, matching how
`ingest`/`ingest --tokens` write to two distinct snapshot files.

Scope is the union of every loaded contract's `sources.design`, so an address
a contract references is never missed, plus every file listed in
`design.files`, which joins the component and token plans (never the
`--bindings` plan) so a file no contract references yet still gathers. A contract with no `sources.design`, or one whose
shape the active provider doesn't recognize, contributes nothing to either
plan.

**Exit codes:** `0` once a plan is printed — including the vacuous
`targets: []` plan when no contract resolves an address, a legitimate
project state, not a failure; `1` when `design.provider` is unset or names an
unknown provider.

**stdout payload** (always JSON — there is no human-formatted variant, since
the plan's one consumer is an agent):

```
// no --tokens
{
  provider: string,
  tool: string,               // the MCP tool the agent should call
  targets: [{
    fileKey: string,
    args: object,             // arguments to pass the tool, per target
    outputPath: string,       // where the agent should write the raw response
  }],
  planHash: string,
}

// --tokens
{
  provider: string,
  tool: string,               // the variables tool; each target names its own
  targets: [{
    fileKey: string,
    tool: string,             // figma_get_variables | figma_get_text_styles
    args: object,
    outputPath: string,
  }],
  planHash: string,
}
```

`--bindings` prints a third plan: **one
target per addressed FILE**, each naming the provider's in-plugin execution
tool and carrying that file's node ids. `ingest --bindings` merges each node's
result onto the matching `design-components.json` entry as `usedVars`, which
is what `styles/design-binding-missing` compares against. A `COMPONENT_SET`'s
result also carries its variant children, so the merge adds
`variantCombinations` — which combinations the set actually publishes, what
`components/variant-combinations-mismatch` compares against.
Like the other plans, `gather` only prints it; an agent executes.

**What the agent does, per target:** open the target's `fileUrl`, run the
named tool once with the target's `args` (the script as `code`, the file as
`fileKey`, and a `timeout` long enough for a whole file's walk), and write the
answer verbatim to `outputPath`. One call per file, not per node. The tool's
own answer, `{success, result, ...}`, ingests as returned; a failed run is
skipped with the tool's error.

**What the script returns** — an object keyed by node id, each value
`{name, type, nodes, layers, usedVars, unresolved}`, plus `variantChildren`
for a `COMPONENT_SET`:

- `usedVars` — the variable names the node's tree binds, resolved **inside**
  the design tool, one lookup per bound id.
- `unresolved` — the bound ids that would not resolve. Reported rather than
  passed off as names, so an unresolvable gather is visibly empty instead of
  quietly wrong: `ingest` names each node's unresolved ids in `skipped`, and
  rejects an opaque id reaching `usedVars` anyway.
- `nodes` — how many nodes the walk visited, the walk's own sanity check.
- `layers` — the SHAPE of that same walk: each node's `name`,
  `type` and `children`. `ingest --bindings` merges it as the entry's
  `layers`, which the design side of the anatomy surface
  compares a contract's declared anatomy against. An **instance's** children
  are not returned — its subtree is another component's contract to answer
  for, and the census records it as `childrenResolved: false` — though the
  walk still descends into one for `usedVars`, since what a component binds
  includes what its instances bind. A result from a gather that predates
  `layers` carries none, and the entry keeps whatever an earlier gather recorded rather
  than reading as "carries no layers".
- A node the script cannot find carries `{error}` instead, and `ingest` skips
  it with that reason rather than merging an empty answer.

**Hidden nodes are walked on purpose.** A hidden node is a prop-toggled
(`presentIf`) part of the component, and its bindings are real; a census that
skipped them would under-report. Measured live 2026-09-08: two of one
component's nine bindings sit on hidden nodes.

**Why in-plugin resolution**: the deep-component tool this plan
named first returns `boundVariables` as opaque ids whenever the bound
variables are **library** imports — every real consumer's shape. Measured
live twice, it resolved zero names on both sampled components, where the
in-plugin walk resolved 9/9 and 13/13 with nothing unresolved. Envelopes from
the old per-node tool still ingest: `ingest --bindings` tells the two apart by
whether the envelope addresses a single node or a whole file.

## `ingest <raw-file...>` — normalize an agent's raw gather output (Phase 5.1 components + Phase 5.3 tokens)

```
design-delta ingest <raw-file...> [--tokens] [--bindings] [--config <path>] [--json]
```

Validates, normalizes, and hashes an agent's raw gather output, then writes a
design-side snapshot `audit`/`verify` read. This is the ONE place hashing
happens for the design side (ADR-001 D6) — the agent that ran `gather`'s plan
wrote each raw response verbatim and computed nothing, so the normalizer here
is the sole source of every hash.

Each `<raw-file>` is one envelope a `gather` plan named as an output path,
read relative to the working directory (a token envelope carries the `tool`
that produced it — `figma_get_variables` or `figma_get_text_styles` — or,
from an older gather, a `nodeId` and a flat `get_variable_defs`
map, which still ingests). A raw file that
doesn't parse as JSON, or doesn't match the expected envelope shape, is
SKIPPED with a stated reason — one bad file never blocks ingesting the rest.

No `--tokens`: every surviving file's components are combined, sorted by
file key then node ID (so the same set of raw files always writes the same
bytes regardless of argument order), and written to `design-components.json`.
`--tokens`: handed to the token census instead, DEDUPLICATED by name (raw
file paths are sorted before processing, so which file "wins" a name
collision is independent of argument order), sorted by name, and written to
`design-tokens.json` — a separate file, since D7 fixes two independent
design-side snapshots. Both snapshots carry `provenance` —
the newest `gatheredAt` across the ingested envelopes, and `planHash` /
`providerVersion` when every envelope agrees — taken from the envelopes,
never from the clock, so `report` can state the design side's basis. Since
0.19.0 it also carries `engineVersion`, this package's own version:
normalization happens here, at ingest, so a committed snapshot's
values are only as current as the engine that wrote them. When a provider's
normalization changes what a stored value looks like (0.18.1 began
rendering a duration variable as `<n>s`), `audit` compares the two and
reports a `design-token-snapshot-normalization-stale` (or
`design-snapshot-normalization-stale`) diagnostic naming both versions —
the fix is always the same: re-run `gather` and `ingest` for that pass. A
snapshot with no `engineVersion` (nothing before 0.19.0 stamped one) is
judged by its stored values through the provider's own `staleShape`, and a
provider that cannot tell stays silent rather than call a fresh census stale.
Every record keeps a comparable string `value`; a
structured gather adds `kind` (`variable` | `textStyle`), `resolvedType`,
typed `values` per mode name, `defaultMode`, `collection`, `aliasOf`, and for a text style
`style` with its unit-bearing fields — additive, so a snapshot written before
these fields existed still reads. Either way the snapshot is schema-validated
as the text it is about to write, read back, before a single byte is written,
so a value with no JSON spelling (a non-finite number becomes `null`) fails
here rather than at `audit`. A value the tool gives no finite number for, such
as a text style's `lineHeight: {unit: "AUTO"}`, is omitted; a malformed raw
entry (`null` in a list) is skipped with its reason, and the rest ingests.
An easing variable holding a cubic bezier is stored as
`cubic-bezier(x1, y1, x2, y2)`, the spelling a code `cubicBezier` token
renders as, and both sides' points are compared to within half a step of the
fourth decimal, so a stored `0.6812` still matches a code `0.68125`; any
other easing type (a spring, a named preset) is skipped by name, with its
type as the reason.

### A partial gather never drops another pass's fields

`gather` has three passes and they share one pair of snapshots, so running
only some of them — the normal case when a session can reach some of the
provider's tools but not all of them — must not silently take the missing
passes' fields with it. `usedVars` and `variantCombinations` are the only
fields owned by a pass other than the one that assembles the file they live
in: `ingest --bindings` writes both, and both live on a
`design-components.json` entry. Raw envelopes are
gitignored, so a field dropped this way is unrecoverable from the repo.

| Partial gather      | What `ingest` does                                                                                                                                                                                                                        |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **components** only | CARRIES the bindings pass's fields forward from the previous `design-components.json`, matched by the same `fileKey`/`nodeId` address the bindings merge used — never overwrites them with nothing. Reported as `bindingsCarriedForward`. |
| **bindings** only   | Merges as always when a census exists. With no `design-components.json` to merge onto, FAILS (`1`) naming the components pass, and writes nothing — the run stops rather than half-producing a census.                                    |
| **tokens** only     | Nothing to preserve: `design-tokens.json` shares no field with either other pass, and `design-components.json` is left untouched.                                                                                                         |

A previous bindings-pass record whose address is **not** in the new census is
counted as `bindingsDropped` and named in `skipped` — that component is gone
from the census, so there is nothing to carry it onto. This reports rather
than fails on purpose: a component legitimately deleted from the design file
would otherwise wedge every later `ingest` behind an error no re-gather could
clear. Re-run `gather --bindings` + `ingest --bindings` if those components
do still exist.

**Exit codes:** `0` once the snapshot is written, one from a design file that
holds nothing included; `1` when no raw file was given, or none given to a
components or `--tokens` ingest could be read, when `design.provider` is unset
or unknown, when `--bindings` has no `design-components.json` to merge onto,
or when the assembled snapshot fails its own schema. Every `1` leaves the
snapshot already on disk as it was, and `audit` reads a snapshot an older
version wrote from no raw file as not gathered.

**`--json` payload** (`snapshotPath` is `null` when no raw file could be read):

```
// no --tokens / --bindings
{
  command: "ingest",
  snapshotPath: string,          // design-components.json
  counts: {
    components: number,
    filesIngested: number,
    bindingsCarriedForward: number,  // bindings fields kept from the previous census
    bindingsDropped: number,         // previous bindings records matching no entry
    skipped: number,
  },
  skipped: [{ file: string, reason: string }],
}

// --tokens
{
  command: "ingest",
  snapshotPath: string,          // design-tokens.json
  counts: { tokens: number, filesIngested: number, skipped: number },
  skipped: [{ file: string, reason: string }],
}

// --bindings (no bindings* counts — this IS the pass that owns those fields)
{
  command: "ingest",
  snapshotPath: string,          // design-components.json
  counts: { components: number, filesIngested: number, skipped: number },
  skipped: [{ file: string, reason: string }],
}
```

## `observe` — save the rendered styles of each configured page

```
design-delta observe [--base-url <url>] [--config <path>] [--json]
```

Opens each page the config's `rendered` block names in a headless browser and
finds which CSS custom properties move which of the component's styles, and
which the page's CSS uses at all ([ADR-007](./adr/ADR-007-rendered-styles.md)). It saves that as
`rendered-styles.json` under `paths.snapshotDir`, and `audit`, `verify` and
`report` compare the file with the contracts. They never open a browser. This
is how utility classes, CSS-in-JS and preprocessor output are checked.

```json
"rendered": {
  "baseUrl": "http://localhost:3000",
  "dark": { "class": "dark" },
  "components": {
    "button": {
      "url": "/examples/button",
      "elements": { "root": "[data-slot=button]" },
      "props": { "variant": "outline" }
    }
  }
}
```

- **The key** is a contract's id. `elements` gives a CSS selector per anatomy
  element, and the first match is read; `root` is required.
- **`props`** are the ones the page renders where they differ from the
  contract's defaults. They pick which `styles` variants apply.
- **`dark`** reads every page in dark mode too, with these attributes set on its
  `<html>`: `{ "class": "dark" }`, or `{ "data-theme": "dark" }`. The browser
  also says the reader prefers dark, so `{}` is enough for a page that only asks
  that. Without `dark`, dark mode is not read.
- **`--base-url`** replaces `rendered.baseUrl` for one run, such as a preview
  deployment.
- **It starts nothing.** The pages have to be up already.
- **It needs `playwright-core`** (or `playwright`), an optional peer resolved
  from the project first. It opens Playwright's own Chromium, or the Chrome on
  the machine when there is none. No window is shown.

Each token has to reach the page as a custom property. A page without the
declared token's property reads as `styles/rendered-unchecked`, never as a
hardcoded value. A page whose own stylesheet does not load counts as not read,
since it would show the component unstyled.

**Pages are read at 1280 by 800, and once at rest at 390 wide.** A contract
states the value a stylesheet starts from, so a declared style that a breakpoint
moves to another token on the wide page is no finding when the narrow one
follows the declared token. A value typed into a media query still is.

**Each page is read at rest, on hover, on keyboard focus, pressed, checked and
disabled.** Each state is judged against the variants a contract declares for it
([Styling a state](./contract-authoring-guide.md#styling-a-state-when--state-hover-)).
Any other style that changes there is reported only when it changes to a
hardcoded value. Only an element in `elements` is put in a state, and only when
it can be in it, so name the control itself, or the `<label>` around it. No
pointer moves, nothing is clicked and no script runs, so a style set by a
`mouseenter` handler, or by a class a script adds, is not seen.

**A saved page goes out of date** when the component's code file, its
stylesheet, its URL, its selectors or `rendered.dark` change, and when any file the pages share
does: a stylesheet under `paths.componentsDir` or `paths.styleRoots`, or the
tokens. So does a project file the component's code imports, directly or through
another, such as a shared list of utility classes; an import of types alone does
not count. `audit` and `verify` name the file that changed and score nothing from
that page until the next `observe`. A stylesheet that one component with a page
names as its own (`sources.code.styles`) puts only that component out of date. A stylesheet
outside those folders is noticed only by a component whose code imports it, so
list its folder in `paths.styleRoots`.

**Exit codes:** `0` when every named component was read. `1` when any was not:
the file is still written, with the reason in place of its styles. Also `1` on a
flag error, an unreadable config, a config with no `rendered` block, or no
browser or driver to open pages with, which leave the last file as it was.

**`--json` payload:**

```
{
  command: "observe",
  snapshotPath: string,
  counts: { components: number, read: number },
  failures: [{ id: string, reason: string }],
}
```

## `mcp` — serve contracts and tokens to a coding agent (Phase 7)

```
design-delta mcp [--config <path>]
```

A read-only [MCP](https://modelcontextprotocol.io) server over stdio: an
agent that connects gets the project's contracts and tokens in a form it can
reason over, from the same loaders `audit` and `contracts` use. A subcommand,
not a second bin — D8 collapsed eleven bins into one on purpose. Local and
development use only, by decision: no auth, no network, no hosting story.

Point an agent's MCP config at the project root:

```json
{
  "mcpServers": {
    "design-delta": { "command": "npx", "args": ["design-delta", "mcp"] }
  }
}
```

The server is described for the [MCP registry](https://registry.modelcontextprotocol.io)
by the repo's `server.json`, which runs the published package the same way
(`npx design-delta mcp`, over stdio).

**Read-only by construction.** Eleven tools, none of which writes; the module
imports nothing that can. Every call re-reads the project from disk, the
config included, so there is no snapshot to go stale, an edited
`design-delta.json` reaches every tool at once, and nothing the server says
can drift from what `audit` would report. With no config file, every tool call
is an error result naming the file it looked for; the server still starts, so
the agent hears why.

**Paged.** Every tool but `get_contract` (one contract) pages the list it
answers with: it takes `limit` (1–1000, default 100) and `cursor`, and says
`total`, `limit`, and `nextCursor` while more remain; pass `nextCursor` back
as `cursor` for the next page. `get_impact` pages `usedBy`, `get_movers`
`moved`. `get_findings` pages
`findings` and `decided` with one cursor (`count` and `decidedTotal` are the
totals).

| tool               | input                                       | returns                                                                                                                                                                                                                                   |
| ------------------ | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_components`  | —                                           | every contracted component: id, title, description, status, `intent`, prop names; every contract that fails to load under `invalidContracts`, with its `file`, `id` and `diagnostics`                                                     |
| `get_contract`     | `{ id }`                                    | the full contract; for an invalid one (a duplicate id included), an error with its `file` and `diagnostics`; else `nothingFits: true` with the known ids — never a near match                                                             |
| `find_component`   | `{ description }`                           | components ranked by deterministic word overlap over id/title/description/intent; `nothingFits: true` with a reason                                                                                                                       |
| `list_tokens`      | `{ prefix? }`                               | tokens under an id prefix: id, `$type`, resolved CSS value, alias target                                                                                                                                                                  |
| `find_token`       | `{ use }`                                   | tokens ranked by word overlap over their ids; `nothingFits: true` with a reason                                                                                                                                                           |
| `get_coverage`     | `{ missing? }`                              | coverage counts plus one row per component — contract, draft, design source, binding file (`present`/`missing`/`stale`/`compare-unreliable`/`not-applicable`); `missing` is `contract`, `binding-file` or `design-source`                 |
| `get_findings`     | `{ entity?, ruleId?, severity?, surface? }` | the findings `audit --json` and `lint --json` report, filtered by exact match, plus matching exempted findings under `decided`; an unknown rule id, severity or surface is an error (with `knownRuleIds` for a rule), never an empty list |
| `get_impact`       | `{ entity }`                                | `impact --json`: every file and line referencing a component (PascalCase) or token (dotted id)                                                                                                                                            |
| `get_movers`       | —                                           | `movers --json`: contracted components whose hashes changed since the last `snapshot`                                                                                                                                                     |
| `query_raw_values` | —                                           | `query raw-values --json`: every literal CSS declaration, and whether a token carries that exact value                                                                                                                                    |
| `list_rules`       | `{ surface? }`                              | every rule: id, surface, description, default severity, and the severity this project's config resolves                                                                                                                                   |

**Coverage is `map`'s answer, not a second one.** `get_coverage` runs the
same `audit` `map` runs and reads its findings (`coverage/*`,
`components/binding-file-*`), so its counts cannot disagree with `map --json`
or `audit --json`. A count whose check did not run is `null`, never `0`:
binding-file counts need a design provider that knows binding files and a
configured `conventions.codeConnectSuffix`, and the
design counts also need `design-components.json` (`provenance.designComponents`
says when it was absent or invalid). A binding file is only expected for a
contract that declares a design source, so every other row is
`not-applicable`, not `missing`. An exempted finding is invisible here, as it
is to `map` — `exempted` says how many there were, and `get_findings`
returns them under `decided`. A config `audit` refuses
(an unknown rule id, say) is an error naming why, never an empty answer.

**The command's answer, not a second one.** `get_findings`, `get_impact`,
`get_movers` and `query_raw_values` run the matching command in-process with
`--json` and return what it prints (minus its `command`/`subject` echo), so a
tool and its command cannot disagree. A command that cannot answer — it exits
non-zero — is an error carrying its stderr; stderr from a run that did answer
(say, `movers` not comparing design hashes) comes back as `notes`.

**One version, stated.** Every result carries `version: { package,
contractSchema }`. A call whose arguments name a different `version` fails
with a JSON-RPC error saying which version this server reflects — it never
answers quietly from the one it has.

**Search is deterministic, not clever.** Ranking is the count of the query's
words (folded, three or more letters, stopwords dropped) that appear in the
candidate's text, ties broken by id. Two agents asking the same question get
the same answer, and "nothing fits" is a real answer: the two search tools
return `matches: []` with `nothingFits: true` and the words that matched
nothing, rather than the closest thing.

stdout carries only JSON-RPC response lines (the D8 stream invariant — a
stray line would corrupt the transport); progress and errors go to stderr.
A batch, a non-object, or a request with no `method` gets `-32600` (invalid
request). Exits `0` when stdin closes, `1` on a flag error or when stdout
closes under it (EPIPE), which ends the session.
