# Spec: dock writes a design-delta section into AGENTS.md for non-Claude agents

**Issue**: [#151](https://github.com/chrisgriffin/design-delta/issues/151)

## Overview

`dock` writes Claude Code artifacts only, under `.claude/`. Agents other than Claude Code read a project's root `AGENTS.md`. `dock` gives them the same guidance: run `verify --json`, and use the skills this package ships.

## User scenarios

- A project whose agent reads `AGENTS.md` runs `dock` and gets a design-delta section there, telling the agent to run `npx design-delta verify --json` and where the packaged skills are.
- A project with its own `AGENTS.md` re-runs `dock` after an upgrade: only the design-delta section changes.
- CI running `dock --check` fails when the section is missing or out of date.

## Functional requirements

- FR-001: `dock` writes a section, between `<!-- design-delta:start -->` and `<!-- design-delta:end -->`, into the project root's `AGENTS.md`, creating the file when missing and appending the section to a file that has none.
- FR-002: A re-run replaces only the text between the markers; every byte outside them stays as it was.
- FR-003: `dock --check` reports the section `missing`, `stale` or `up-to-date`, and exits 1 on the first two.
- FR-004: The section names only `design-delta` commands, the consumer's own `design-delta.json`, and the skills this package ships.
- FR-005: A start marker with no end marker after it is left untouched and reported `broken`, exit 1, in both modes.

## Success criteria

1. `dock` can write a design-delta section into the consumer's `AGENTS.md`, creating the file when it is missing.
2. Re-running it replaces only that section and leaves the rest of `AGENTS.md` byte-for-byte unchanged.
3. `dock --check` exits 1 when that section is missing or stale.
4. The section is generic: it names no project, component or file this package does not define.

**Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/cli-dock-agents-md.test.js` passes (the work adds this file).

## Out of scope

- `init` writes no `AGENTS.md` section; the hook and verify skill stay `dock`'s alone, and so does this.
- No flag to skip the section: `dock` is itself the opt-in.
