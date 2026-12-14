# Plan: SARIF results carry the file and line a finding came from

## Technical context

- `core/report.mjs`'s `renderFindingsSarif(findings, { ruleDescriptions, locations })` stays pure: the command passes in where each contract and token lives and every rule's description. With neither option it renders as before.
- `cli/commands/report.mjs` builds `locations` from `loadContracts` (contract id → code path) and, only when `paths.tokensFile` is a directory, `censusTokens`'s `sources` (token id → file); a single tokens file needs no census. Descriptions come from `buildFullRuleRegistry`.
- Lint findings come from `runLint(["--json"])`, captured the way `report` already captures `audit`, so `report` and `lint` cannot disagree. Gathered only when `sarif` is requested; the other formats are unchanged.
- Build rung 2: every piece reused (registry, contract loader, token census, lint command).

## Surfaces touched

- `src/core/report.mjs`, `src/cli/commands/report.mjs`.
- `__tests__/sarif-locations.test.js` (new).
- `docs/report-structure.md` § The `report` command's `sarif` artifact; `docs/cli.md`'s `sarif` row; CHANGELOG is written by the release flow from the commit.
- Published surface: the SARIF artifact's content (uri, rule descriptors, lint results). No flag, schema or bin change.
