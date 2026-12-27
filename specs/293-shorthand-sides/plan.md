# Plan: Compare a padding, margin or gap shorthand of var() tokens side by side

## Technical context

- `src/modules/styles.mjs`'s `resolveCssFinest` finds `padding: var(--a) var(--b)` under the `all` slot as a `compound` declaration, the same object for every side, and `compareProperty` skips a compound slot.
- `compareProperty` gains one step after `resolveCssFinest`: where a side's value is the def's own `all` declaration, compound, and every part a whole `var()` with no fallback, that side becomes a `var` with the part CSS assigns it. A def opts in with a `sides` list (`padding`, `margin`: the four edges in top, right, bottom, left order; `gap`: row, column).
- `resolveCssFinest` is unchanged, so `scaffold` is untouched.

## Surfaces touched

- `src/modules/styles.mjs` — the `sides` lists and the expansion; the compound comments.
- `__tests__/styles-shorthand-sides.test.js` — new, the runnable line.
- `docs/` — any line that says a multi-part box shorthand is never compared.
- No published surface, schema, rule, workflow, required check, Routine or cron. Existing rules fire on more input.
