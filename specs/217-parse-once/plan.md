# Plan

## Design

`src/sources/react/program.mjs` holds the parsed files. Its compiler host is TypeScript's own, with `getSourceFile` answering from the store when the file on disk has not changed. A program is still built per component, so what the checker sees is what it saw before; only the parsing is shared. The structure census needs no program, only the parsed file, so it asks for that.

One store is kept, for one TypeScript install and one set of compiler options; another project's run replaces it, so a long-lived process holds one project's files.

## Edge cases

- A file edited between runs: its stat (size, inode, modified and changed time in nanoseconds) differs, and it is parsed again.
- A file deleted between runs: not answered from the store.
- Two TypeScript installs in one process: parsed files never cross.
- A stubbed `typescript` that throws, or returns no source file: the same diagnostics as today.

## Surfaces touched

- `src/sources/react/`: `program.mjs` (new), `extract.mjs`, `jsx.mjs`
- `docs/architecture.md`
