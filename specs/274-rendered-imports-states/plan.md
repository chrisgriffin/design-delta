# Plan: Read pressed, checked and disabled, and notice an edited import

`src/sources/rendered/controls.mjs` is a second function sent to the page. It
says which named elements can be checked or disabled, and wraps the probe: put
in the state, read, undo. The probe itself does not change. `browser.mjs` adds
`pressed` to what it forces and the other two to what it reads.

`src/modules/rendered.mjs` learns the three names. `src/cli/rendered-pages.mjs`
follows imports with the resolver the usage census has, once, in `observe`;
`audit` only hashes the files the snapshot lists.

Not covered: a state a script draws with a class of its own, `selected`,
`indeterminate` and `aria-pressed`.

Published surface: `rendered-styles.json` and its schema (three additions, all
optional), two rule descriptions, `docs/cli.md`, ADR-007.
