# Plan: Say a Sass or Less variable was not checked, instead of calling it hardcoded

The census (`src/sources/styles.mjs`) says what it could not work out; the
comparison (`src/modules/styles.mjs`) turns that into one finding; `audit` drops
it for a component whose page answered. The list of stylesheet languages, today
in three places, moves to `src/sources/css-tokenizer.mjs`.

Ruled out: resolving `$ink: var(--ink)` within one file. Most variables come
from another file, and a guess about the rest is what ADR-007 replaced. Reading
compiled CSS was ruled out there too.
