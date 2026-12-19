# Plan: Remove the copied code in src/ and scripts/

## Technical context

- Each helper lives beside what it wraps (build rung 2): `parseCommandFlags` next to `parseFlags`, `createEmitter` next to `resolveRuleConfig`, `sortById` next to `compareEntities`, `loadParseableDocument` next to `loadTokenDocument`, `compilerOptions` stays in `extract.mjs` (which `jsx.mjs` already imports `resolveTypeScript` from). No catch-all module.
- `core/rules.mjs` already imports `core/findings.mjs`, so `createEmitter` adds no layer edge; `__tests__/layering.test.js` holds the direction.
- `createEmitter` takes a default `side` that a call's own `side` overrides, so `components` (both sides per call) and `anatomy`/`styles` (one side) share it. `withSubject(undefined)` returns `undefined` and `makeFinding` omits an undefined `data`, so `components`' old conditional spread behaves the same.
- `censusTokenLint` passed no `fs` to `judgeAliasesAgainstResolved`, whose default is `defaultFs`, the same `fs` it now passes.
- Removing the emitter copies lengthened one remaining match (the id sort after it) into a clone, so `sortById` is part of the fix.
- `pack-install.sh` is sourced, not run: the caller keeps `$WORK`, the trap and the consumer directory as its working directory.

## Surfaces touched

- `src/cli/flags.mjs`, every `src/cli/commands/*.mjs` but `decide.mjs`, `src/cli/commands/dock.mjs`
- `src/core/rules.mjs`, `src/core/findings.mjs`, `src/modules/{anatomy,components,styles,tokens}.mjs`
- `src/sources/code.mjs`, `src/sources/react/{extract,jsx}.mjs`
- `scripts/ci/{check-action,check-package,pack-install}.sh`, `docs/architecture.md` (§ `scripts/`)
- No published surface changes: no export from `src/index.mjs`, no CLI output, no schema.
