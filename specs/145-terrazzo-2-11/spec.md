# Spec: Upgrade @terrazzo/parser and token-tools to the latest 2.x

**Issue**: [#145](https://github.com/chrisgriffin/design-delta/issues/145)

## Overview

Both Terrazzo packages sit at 2.5.0. The latest 2.x is 2.11.0, whose releases fix resolver permutation aliases, accept shadow alias lists and the DTCG `none` color, and move `valid-font-weight` to 1-1000 per DTCG 2025.10. This spec moves both to 2.11.0, pinned exactly, and records every finding that changes on the test fixtures.

## User scenarios

- A project auditing its tokens gets Terrazzo's current parse and lint behavior.
- A maintainer reviewing the bump can see which findings moved, and why.

## Functional requirements

- FR-001: `@terrazzo/parser` and `@terrazzo/token-tools` are pinned to the same exact latest 2.x version in `package.json` and the lockfile.
- FR-002: The suite, coverage bar included, passes on the new version; a test whose behavior moved upstream is rewritten to the new behavior, never skipped.
- FR-003: Every finding that changes on the test fixtures is named in the PR.

## Success criteria

- [ ] Both packages are at the latest 2.x, pinned exactly.
- [ ] `npm run verify` passes.
- [ ] Any finding that changes on the test fixtures is named in the PR.
- [ ] **Runnable:** `node -e 'const p=require("./package.json");process.exit(p.dependencies["@terrazzo/parser"].startsWith("2.5")?1:0)'` exits 0.

## Out of scope

- `docs/spikes/*.md`: dated records of what 2.5.0 measured, not current docs.
- Using the new 2.x features (resolver permutations, shadow alias lists) beyond what the parse already gives.
