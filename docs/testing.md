# Testing

The suite proves the engine is deterministic and honest: the same inputs give
the same findings, every layer stays inside its boundary, and a doc that
mirrors code says what the code says.

## The gate

- CI runs this repo's gate on every PR, as the jobs in
  `.github/workflows/ci.yml`; [`docs/ci.md`](ci.md) says what each runs and
  which checks a merge requires (`build / ci` and `Evaluator`; a red
  `test_22` shows on the PR but does not block a merge on its own).
- Run the same commands locally before pushing. A failing test is fixed in
  the code, never by weakening the assertion.
- A behavior change starts with a test that fails without it.

## Running tests

- `npm run verify` — the whole local gate, one command: `npm run checks`,
  then `npm test`. Run it before pushing.
- `npm run checks` — the fast checks chain. Its steps are listed once, in
  `package.json`'s `checks` script, run cheapest-first so the first failure
  stops it; CI's `build` job runs this script, so a step added there is a
  step CI runs. That job also runs the `CLAUDE.md` byte budget and Knip,
  which this script does not ([`docs/ci.md`](ci.md) § Jobs).
- `npm test` — the whole Jest suite. The script sets
  `NODE_OPTIONS=--experimental-vm-modules`, which is what lets Jest's VM load
  this native-ESM source with no transform step, so run the script and never
  bare `jest`. CI runs it as the `test_22` job on Node 22, and again on Node
  24 and 26 on a push to `main`.
- One test file — `npm test -- __tests__/<file>.test.js`. Anything after
  `--` goes to Jest: a path pattern, `-t <name>`, `--onlyChanged` and the
  other filters each run part of the suite.
- Coverage — the full `npm test` collects it over all of `src/` and
  `scripts/` and fails below 100% statements, branches, functions or lines
  (`jest.config.mjs`). A partial run (a path pattern or a filter flag) checks
  no coverage, since it never loads the modules the rest of the suite
  reaches; its exit code is its tests'. A module no test imports counts as 0%. Code no input
  can reach is deleted, never hidden with an `istanbul ignore` or `c8 ignore`
  comment. Per-file numbers land in the gitignored
  `coverage/coverage-summary.json`.

What each step of the chain checks:

- Prettier — formatting. `.prettierignore` carves out only generated files,
  `package.json`/`package-lock.json`, build/scratch output (`coverage/`,
  `tmp-*/`), and the laid `.agents/` and `.specify/` trees.
- `npm run lint` — ESLint, from the shared `@chrisgriffin/config` base plus
  the overrides in `eslint.config.mjs`, each with its reason.
- `check-action.sh` — `action.yml` is a valid composite action.
- `check-package.sh` — the published surface: `files`, `bin`, `exports` and
  the `npm pack` contents.
- `check-schemas.mjs` — every JSON Schema under `schema/` compiles.
- The two reference generators with `--check` — the generated docs match
  their sources; re-run either without `--check` to regenerate.

Nothing needs a build or a registry token first. One suite,
`rendered-styles.test.js`, opens a headless Chrome: the one already installed,
as on a CI runner, or Playwright's own (`npx playwright install chromium`).

## What is tested

- **Unit, per layer** — `__tests__/core-*`, `modules-*`, `sources-*`,
  `spec-*` and `providers-*` cover one `src/` layer each with injected data,
  which is what the layering in ADR-001 D4 exists to make possible.
- **Subcommands** — `__tests__/cli-*` run each `design-delta` subcommand
  in-process and assert its findings, its exit code and its `--json` payload.
- **Boundaries** — `__tests__/layering.test.js` enforces the import graph
  plus the vendor (D12) and framework (D16) vocabulary guards, each with a
  negative control so a guard that matches nothing fails.
- **Docs against code** — `__tests__/docs-parity.test.js`,
  `cli-subcommand-docs.test.js`, `rules-reference.test.js` and
  `coupled-files.test.js` compare a doc's tables and paths against the schema,
  registry, `action.yml` or CLAUDE.md section they mirror.
- **Packaged skills** — `__tests__/skills.test.js` holds every
  `skills/*/SKILL.md` to frontmatter naming its own directory, and to naming
  in code only subcommands, flags, rule ids and config keys the engine has,
  each read from the engine's own registry. `check-package.sh` resolves every
  stub `dock` writes against the installed tarball.
- **Consumer-read strings** — `__tests__/adr-citations.test.js` holds every
  ADR a rule description, a drafted `_scaffold` note, a shipped JSON schema
  or a shipped skill cites to the form `design-delta's ADR-NNN`, since all
  are read in a consumer's own repo: the notes a scaffold run drafts, every
  string and template literal in `src/spec/scaffold.mjs` (so a note no
  fixture reaches is held too), every string at any depth in `schema/*.json`,
  and every line of every file under `skills/`, whatever its extension. The
  same schema strings are held to cite no tracker issue by number
  (an issue number reads as the consumer's own issue), through the tracker scan
  `rules-reference.test.js` applies to `docs/rules.md`, as is the generated
  `docs/config-reference.md`, which also renders each provider's config.
  Its scan lives once in `helpers/adr-citations.mjs`; `helpers/rule-arrays.mjs`
  finds every exported rule registry by shape, shared with
  `rules-reference.test.js` and `cli-rule-registry.test.js`.
- **Repo invariants** — `__tests__/ci-workflow.test.js`,
  `workflow-stubs.test.js`, `workflow-timeouts.test.js` and
  `registry-url.test.js` pin the job-to-check mapping, the reusable-workflow
  stubs, every `timeout-minutes`, and the two places the registry URL is
  written. `codeowners.test.js` fails unless in `.github/CODEOWNERS` the first rule is `* @chrisgriffin`, the unowned rules are exactly `*.md`, `/docs/`, `/specs/`, `package.json` and `package-lock.json`, and every other rule is `@chrisgriffin`'s, comes after them and names a path that exists; those rules are exactly `/skills/` and an unanchored `CLAUDE.md`, which hands back every `CLAUDE.md` at any depth. `action.test.js` plays `action.yml`'s step conditions over
  simulated step outcomes, so a failed `dock --check` still runs `verify`.
- **Rendered styles** — `__tests__/rendered-styles.test.js` serves small pages
  from a local server and reads them in a real browser. The probe runs there as
  text, out of coverage's sight, so its branches are also run against
  `helpers/fake-dom.mjs`; what a browser really does is only ever asserted in
  the browser.
- **End to end** — `__tests__/synthetic-project.test.js` materializes a whole
  synthetic project on disk and runs config resolution against it.

What the suite cannot reach: no test calls a design tool or a remote host — the
provider tests read recorded raw envelopes — and no test runs against a real
consumer's design system. That half is adjudication by a person against
a consumer project, per ADR-001's working method, and a green suite has
repeatedly not been sufficient on its own.

## How much of a real library is read

`npm run public-systems` runs the engine over five public design systems and
says what share of their components it read. The suite cannot say that: its
fixtures hold only the shapes somebody thought of.

- `scripts/public-systems/systems.json` pins each to one commit, so a number
  that moves moved because the engine did. The first run fetches only the
  folders it reads, into this repo's `tmp-public-systems/`, which git
  ignores. Nothing in them is installed
  or executed.
- What there was to read is counted without the engine
  (`count-exports.mjs`), and errs high.
- It exits 1 when a system has fewer components read, fewer with their markup
  read, or more error findings on contracts just drafted than
  `scripts/public-systems/baseline.json` records.
- Name systems to run only those: `npm run public-systems -- mantine`. When a
  change reads more, commit the new numbers with it:
  `npm run public-systems -- --update`.

Run it by hand after a change to how components are found or read. It needs the
network, so it is no part of `npm run verify` or CI.

## Adding a test

- A new suite is `__tests__/<area>-<subject>.test.js`, matching the area
  prefixes above, and Jest picks it up from `**/__tests__/**/*.test.js`.
- Fixtures go under `__tests__/fixtures/` and helpers under
  `__tests__/helpers/`; both are imported, never collected as suites
  (`jest.config.mjs`'s `testPathIgnorePatterns`). Reuse
  `helpers/synthetic-project.mjs` for anything that needs a project on disk.
- Code two places would copy lives once in `helpers/`, one module per job:
  `cli-capture.mjs` runs a subcommand and captures its streams, `temp-dir.mjs`
  makes and fills a temp root, `script-sandbox.mjs` gives a `scripts/` suite
  a temp dir and silenced console, `mcp-call.mjs` calls one MCP tool, and
  `project-typescript.mjs`, `typescript-missing.mjs`, `apply-answer.mjs`,
  `walk-files.mjs`, `fake-dom.mjs` and `srgb-colors.mjs` each do what their name says.
- A fixture several tests in a suite share is wrapped in
  `helpers/frozen.mjs`'s `deepFreeze`, so a test that writes into it throws
  instead of changing what every later test runs on; a test that needs to
  change one builds its own literal.
- A false finding becomes a fixture test before its fix, so the class cannot
  come back.
- Never `.skip(` or `.only(` to get past a failure.
