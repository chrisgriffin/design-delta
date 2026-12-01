# Spec: The rule reference says warn and review findings gate only under verify --fail-on

**Issue**: [#74](https://github.com/chrisgriffin/design-delta/issues/74)

## Overview

The engine's severity descriptions, the generated `docs/rules.md` and `docs/report-structure.md` say `warn` and `review` findings are "never gating", and that `error` is the only severity that fails `lint`, `verify` and `audit --check`. `verify --fail-on warn|review` lowers the threshold so they do gate, and `lint` never gates at all. The rule reference should say what holds by default and what `--fail-on` changes, the way `skills/design-delta/SKILL.md` already does.

## User scenarios

- A reader of the rule reference learns that `warn`/`review` don't fail CI by default and that `verify --fail-on` can make them.

## Functional requirements

- FR-001: `SEVERITY_DESCRIPTIONS` in `src/core/findings.mjs` states the default gate and that `verify --fail-on` can make `warn`/`review` gate; `error` no longer lists `lint` as a gated command.
- FR-002: `docs/rules.md` is regenerated from that map.
- FR-003: `docs/report-structure.md`'s § Severities table carries the same words, held there by a test.

## Success criteria

- [ ] The severity descriptions, the generated `docs/rules.md` and `docs/report-structure.md` all say `warn`/`review` don't gate by default and that `--fail-on` can make them gate.
- [ ] **Runnable:** `grep -ci "never gating" src/core/findings.mjs docs/rules.md docs/report-structure.md` prints `0` for each file (each prints `2` on `develop`).

## Out of scope

- `audit --check` takes no `--fail-on`; nothing here changes either command's behaviour.
