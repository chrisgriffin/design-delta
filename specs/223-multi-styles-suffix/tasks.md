# Tasks: A project can use more than one component style suffix

## Tests first

- [ ] T001 `core-config.test.js`: the schema accepts an array, refuses `[]` and `[""]`; `listStylesSuffixes` on unset, string, array
- [ ] T002 `cov-sources-code-scan.test.js`: `findStyleFiles` with two suffixes lists files on both
- [ ] T003 `cli-scaffold.test.js`: scaffold with two suffixes drafts from a file on the second; reads the first when both exist

## Build

- [ ] T004 schema: `stylesSuffix` is `oneOf` string or non-empty unique array of non-empty strings, description names both forms
- [ ] T005 `listStylesSuffixes` in `src/core/config.mjs`
- [ ] T006 `findStyleFiles` and `scaffold` read the list
- [ ] T007 synthetic helper writes a fixture style file at the first suffix

## Docs

- [ ] T008 regenerate `docs/config-reference.md`; update `docs/cli.md`, `skills/design-delta-adopt/SKILL.md`, the docblocks naming the one suffix; CHANGELOG is release-generated
