# Claude Instructions — design-delta

`design-delta` is a **deterministic, config-driven design-delta engine**: a
per-component **contract** is the source of truth, and the engine reports
where the code and the design tool disagree with it.
How it works, for a person: [`docs/architecture.md`](docs/architecture.md).

The fleet rules (spec, branch, commit, PR, and how a CI stub on [chrisgriffin/workflows](https://github.com/chrisgriffin/workflows) couples to check names and rulesets) are the fleet's shared `build.md` and `_conventions.md`, laid as `.agents/` where the build loop runs; this file never restates them.

## Verify gate

**`npm run verify`** (`npm run checks`, then `npm test`), then
`npx --yes knip@6.46.1`; run both before opening a PR. In CI:

- `checks` — `npm run checks`, the chain `package.json` holds once, plus the
  `CLAUDE.md` budget and Knip (`knip: true`)
- `test_22` — `npm test` on Node 22 (`test_24` and `test_26` run it again on a
  push to `main` or a manual run, never on a PR)

Job layout, the billed-minute reasoning behind it, and the history of the
required-check names: [`docs/ci.md`](docs/ci.md).

## Integration branch

`develop`. `main` is the release branch: each push to `develop` refreshes the
rolling `release/next` PR, and merging it cuts the release; never hand-bump
`version`. How: [`docs/releasing.md`](docs/releasing.md).

- **Never write a `BREAKING CHANGE:` footer or a `feat!:`/`fix!:` subject**
  (decided 2026-08-03). This package stays `0.x` until it is stable, `0.x`
  promises no compatibility anyway, and 1.0.0 is the maintainer's call, never a
  marker's. A genuinely breaking change still ships — describe it in the
  commit body and the PR, without the marker.

## Repo rules

[`docs/adr/ADR-001-modular-rewrite.md`](./docs/adr/ADR-001-modular-rewrite.md)
is the authority on the architecture and the phase order. Three rules it makes
non-negotiable, because each was violated in the old engine and cost real
rework:

- **Nothing consumer-specific, anywhere.** Not in defaults, not in tests, not in
  comments. If a change only makes sense for one project, it belongs in that
  project's `design-delta.json`.
- **Nothing vendor-specific outside its provider.** A design tool is a provider
  (D12); `src/providers/<name>/` is the only place that may name one.
- **Nothing framework-specific outside its adapter.** A UI framework is an
  adapter (D16); `src/sources/<framework>/` is the only place that may name
  one. `core/` and `modules/` compare normalized censuses and must not say
  "JSX"/"React" — in identifiers _or_ in finding messages, which consumers read
  in reports. Enforced by `__tests__/layering.test.js`.

Stack and standards:

- **Node ESM** (`.mjs`, `"type": "module"`), TypeScript-free, five runtime deps
  (`@terrazzo/parser`, `@terrazzo/token-tools`, `@clack/prompts`, `ajv`,
  `ajv-formats`; `typescript` is an optional peer). **Prettier owns
  formatting** and **ESLint lints**, from the shared `@chrisgriffin/config`
  base plus `eslint.config.mjs`'s commented overrides.
- **Deterministic + honest output.** The audit path never edits Figma or tokens
  and never files/triages issues — it emits a report. Don't add side effects to it.
- New behavior ships with a test in `__tests__/` (Jest, `npm test`) and, if it
  changes the config surface, a `schema/` update. Never `.skip(`/`.only(` to
  get past a failure.
- **Two docs are generated, never hand-edited**: `docs/config-reference.md`
  (from `schema/config.schema.json`) and `docs/rules.md` (from the rule
  registries). Add a rule, or reword its `description`, and re-run
  `node scripts/generate-rules-reference.mjs` — the `checks` CI job fails on a
  stale copy.
- `.prettierignore` carves out only what `docs/testing.md` lists — never a
  source file.
- **CI must need no registry auth.** Every dependency is public, which is what
  keeps a fork PR working. Never add one that needs a token to install.
- `design-delta.json` throughout `src/` and `docs/` is _this tool's own_
  config file in the projects it audits.

## Architecture — the couplings no check catches

Five layers, one direction of flow: `src/sources/` turns a framework's code
into a normalized census; `src/spec/` turns a project's contracts into the
same shape; `src/modules/` compares the two through `src/core/`'s pure
findings/rules/config; `src/providers/` bring in a design tool's own census
the same way; `src/cli/` is the one place any of this is invoked from.
`schema/` and `docs/` are reference alongside the flow, not a layer in it;
`__tests__/layering.test.js` enforces the direction.

Touch the left, do the right in the same change:

| If you touch                                                                                                                                                                  | Then                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| a job id in `.github/workflows/ci.yml`                                                                                                                                        | `scripts/ci/required-checks.mjs`, which `__tests__/ci-workflow.test.js` pins; `node scripts/ci/check-ruleset.mjs` compares it with the live ruleset                                                                                        |
| the registry URL in `package.json`'s `publishConfig`, `.github/workflows/create-github-release.yml`'s `npm_registry_url`, or `.github/workflows/publish.yml`'s `registry-url` | the other two — `__tests__/registry-url.test.js` compares all three to each other and fails naming the file that disagrees (#506); moving all three together stays green                                                                   |
| `action.yml`'s `inputs:`                                                                                                                                                      | `docs/github-action.md`'s Inputs table — `__tests__/docs-parity.test.js` compares the two as sets and per-default, and fails naming the side that disagrees (#519); an empty `default:` and the table's `_(unset)_` read as the same thing |
| `src/core/state.mjs` or `schema/state.schema.json`                                                                                                                            | `docs/state-shape.md` — `__tests__/docs-parity.test.js` compares its code blocks against the schema's properties and `required`, in both directions, and fails naming the field that disagrees (#520)                                      |

## Published package

`check-package.sh` (in `npm run checks`) catches what `npm test` structurally
cannot: a dropped `files` entry or a renamed `bin` leaves the suite green and
breaks consumers on their next `npm ci`. The single `design-delta` bin lives in
`src/cli/`.
