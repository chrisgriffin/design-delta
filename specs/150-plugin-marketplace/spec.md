# Spec: design-delta installs as a Claude Code plugin from its own marketplace file

**Issue**: [#150](https://github.com/chrisgriffin/design-delta/issues/150)

## Overview

A Claude Code user should be able to install design-delta's packaged skills as a plugin straight from this repo, with no `init` or `dock` step. A marketplace file at `.claude-plugin/marketplace.json` lists the repo root as one plugin that carries the consumer-facing skills. Split from #144.

## User scenarios

- A user runs `/plugin marketplace add chrisgriffin/design-delta`, installs `design-delta@design-delta`, and has every consumer-facing skill.
- A maintainer adds a skill under `skills/` and forgets the marketplace file: a test fails and says what to add.

## Functional requirements

- FR-001: `.claude-plugin/marketplace.json` has a `name`, an `owner` and one plugin whose `source` is the repo root.
- FR-002: The plugin entry lists its skills by path. A root plugin's `skills` list replaces the scan of `skills/`, so the list decides what installs.
- FR-003: The list is every skill under `skills/` except `design-delta-doctor`, which is the maintainer's and which `dock` does not link either.
- FR-004: A test fails when a skill under `skills/` is neither listed nor named maintainer-only.
- FR-005: The entry carries no version, so a release needs no bump in it.

## Success criteria

- [x] `.claude-plugin/marketplace.json` lists this repo as a plugin, so `/plugin marketplace add chrisgriffin/design-delta` installs it.
- [x] The plugin carries every consumer-facing skill under `skills/`, and adding a skill there without listing it fails a test.
- [x] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/plugin-marketplace.test.js` passes (the work adds this file).

## Out of scope

- Publishing to any other marketplace, and a `plugin.json`.
