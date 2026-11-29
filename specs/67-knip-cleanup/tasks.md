# Tasks

- [x] T001 Un-export the five exports nothing imports.
- [x] T002 Add `knip.json` declaring the changelog preset entry, the fixtures and `@jest/globals`, and tag each dynamically imported `FLAG_SPEC` export `/** @public */`, so Knip still reports any other unused export in a command file.
- [x] T003 Pass `knip: true` in `ci.yml`'s `checks` job.
- [x] T004 Say in `CLAUDE.md` § CI and `docs/ci.md` that the `checks` job also runs Knip, in CI only.
