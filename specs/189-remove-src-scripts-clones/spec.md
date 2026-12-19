# Spec: Remove the copied code in src/ and scripts/

**Issue**: [#189](https://github.com/chrisgriffin/design-delta/issues/189)

## Overview

Part of #187. jscpd 5.4.3 counts 18 copied blocks among the shipped code in `src/` and `scripts/` on `develop@6c706a9`. Each copy becomes one shared piece both places use, with no change in behavior.

## User scenarios

- A maintainer fixing one copy no longer has to find and fix its twins: the flag-error report every subcommand prints, the finding emitter three checks raise through, the token loader two censuses share, the React compiler settings, the dock renderers' file list, and the tarball install both package guards run.

## Functional requirements

- FR-001: Every subcommand that reported a bad argv the same way calls one `parseCommandFlags` in `src/cli/flags.mjs`; the message text and exit code stay the same.
- FR-002: `anatomy`, `components` and `styles` raise findings through one `createEmitter` in `src/core/rules.mjs`; the findings stay the same.
- FR-003: The checks walk contracts and tokens in id order through one `sortById` in `src/core/findings.mjs`.
- FR-004: `censusTokens` and `censusTokenLint` load the token document and drop unparseable leaves through one `loadParseableDocument`.
- FR-005: `jsx.mjs` imports `extract.mjs`'s `compilerOptions` instead of keeping its own copy.
- FR-006: `dock`'s two human renderers open with one `fileLines`.
- FR-007: `check-action.sh` and `check-package.sh` pack and install the tarball through one sourced `scripts/ci/pack-install.sh`.
- FR-008: Each new shared helper has a test.

## Success criteria

- [ ] No block of code among the shipped code in `src/` and `scripts/` is a copy of another: the command below finds none.
- [ ] Each copy becomes one shared piece that both places use, never a catch-all file.
- [ ] No test is deleted or weakened to remove a copy.
- [ ] **Runnable:** `npx --yes jscpd@5.4.3 --silent --threshold 0 $(git ls-files 'src/*.js' 'src/*.mjs' 'src/*.cjs' 'src/*.sh' 'scripts/*.js' 'scripts/*.mjs' 'scripts/*.cjs' 'scripts/*.sh' ':(exclude)**/fixtures/**' ':(exclude)**/__snapshots__/**')` exits 0 (exits 1 today: 18 clones).

## Out of scope

- Copies shared with a file outside `src/` and `scripts/` (tests, docs): #187.
- `decide`'s flag handling, which reports through its own `fail` and was never one of the copies.
- No jscpd ignore marker and no `.jscpd.json`.
