# Plan: Compare a padding, margin or gap shorthand of var() tokens side by side

## Technical context

- `src/modules/styles.mjs`'s `resolveCssFinest` finds `padding: var(--a) var(--b)` under the `all` slot as a `compound` declaration, the same object for every side, and `compareProperty` skips a compound slot.
- The census (`src/sources/styles.mjs`'s `classifyDeclarationValue`) adds `parts` to a compound value whose every space-separated part is a whole `var()` with no fallback: the names in order. The census stays the one place a token reference is read.
- `resolveCssFinest` takes an optional `sides` table (`padding`, `margin`: 2-4 parts in top, right, bottom, left order; `gap`: row, column). A slot found under the `all` shorthand whose `parts` count has an entry reads as the `var` CSS puts on it. Only `compareProperty` passes `sides`, so `scaffold` is unchanged.

## Surfaces touched

- `src/sources/styles.mjs` — `parts` on a compound of whole `var()`s.
- `src/modules/styles.mjs` — the `sides` tables and `sideOf`; the compound comments.
- `__tests__/sources-styles.test.js` — one compound now carries `parts`.
- `__tests__/styles-shorthand-sides.test.js` — new, the runnable line.
- `docs/` — any line that says a multi-part box shorthand is never compared.
- No published surface, schema, rule, workflow, required check, Routine or cron. Existing rules fire on more input.
