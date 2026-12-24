# Plan: The README and the npm package link to the project page

Three fields in `package.json`, one line in `README.md`, one Jest test that holds the two to the same URL.

## Design

- `__tests__/package-metadata.test.js` — checks the package's npm metadata and the README link. Placed by: `CLAUDE.md` § Repo rules, new behavior ships with a test in `__tests__/`. Reuses: nothing: searched `homepage`, `keywords`, `author`; laid out like `registry-url.test.js`, which also reads fields from `package.json`.

## Edge cases

- The page moves and only one of the two links is updated — the test fails. Test: `__tests__/package-metadata.test.js` › links to the package's homepage before the first section
- A field is dropped from `package.json` — the test fails on that field. Test: `__tests__/package-metadata.test.js` › names the author and the project page; has keywords, none repeated

## Surfaces touched

- `README.md` — the link, in the introduction
- `package.json` — `author`, `homepage`, `keywords`, on npm from the next release
- CHANGELOG — written by the release PR from the commit
