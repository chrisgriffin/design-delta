# Plan: Upgrade @terrazzo/parser and token-tools to the latest 2.x

## Technical context

- `npm install --save-exact @terrazzo/parser@2.11.0 @terrazzo/token-tools@2.11.0`; the lockfile moves only those two packages.
- To find what changes, a scratch script runs `censusTokens` and `censusTokenLint` (every `core/valid-*` rule plus `required-type`, `duplicate-values` and `descriptions`) over each `__tests__/fixtures/*.json` on 2.5.0 and on 2.11.0 and diffs the output: identical.
- The suite surfaced one upstream change: 2.11's dimension transform reads the legacy string form (`"4px"`) as written, so a string dimension, an alias of one, a mode written as one and a border whose width is one now get a CSS value and are compared, where 2.5.0 reported each as `token-value-unreadable`. A string duration (`"150ms"`) is still unreadable. That is Terrazzo doing more of the job, so the engine keeps it: the #53 tests move their unreadable cases onto durations, and a new #145 case pins the dimension reading.

## Surfaces touched

- `package.json`, `package-lock.json` — the two pins.
- `__tests__/sources-code.test.js`, `__tests__/cov-sources-code-tokens.test.js` — unreadable cases on durations; a #145 case for string dimensions.
- `src/sources/code.mjs` — two comments that said the dimension string was unreadable.
- `docs/cli.md` — the `matchesToken` passage named a string dimension as unreadable.
- No published surface, schema, workflow, required check, Routine or cron. `token-value-unreadable` keeps its code and message form; fewer tokens raise it.
