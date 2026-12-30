# Spec: Prettier settings from @chrisgriffinio/config

Issue: [#111](https://github.com/chrisgriffin/design-delta/issues/111)

## Overview

The repo keeps its own `.prettierrc`, a copy of the shared settings that lacks `proseWrap: "never"`, so Markdown keeps each author's line breaks. Prettier should read the shared config `@chrisgriffinio/config/prettier` (installed by #298), and the files that reformats are reformatted.

## User scenarios

- A contributor runs `npx prettier --check .` and gets the fleet's shared formatting, with each Markdown paragraph on one line.
- A later release of the shared config reaches this repo through `npm update`, with no copy to keep in step.

## Functional requirements

- FR-1: `package.json` names `"prettier": "@chrisgriffinio/config/prettier"`; `.prettierrc` is deleted.
- FR-2: every file Prettier now reports is reformatted with `prettier --write`; no word changes, and `action.yml` parses to the same YAML.
- FR-3: `.prettierignore`, lint rules and type rules are unchanged.

## Success criteria

- [ ] Prettier reads its settings from `@chrisgriffinio/config/prettier`, named in `package.json`, and `.prettierrc` is gone.
- [ ] The reformat changes no word: only line breaks, table padding and blockquote markers move, and `action.yml` parses to the same YAML as before.
- [ ] **Runnable:** `grep -q '"prettier": "@chrisgriffinio/config/prettier"' package.json && test ! -e .prettierrc && npx prettier --check .` exits 0. It exits 1 on `develop` today.
