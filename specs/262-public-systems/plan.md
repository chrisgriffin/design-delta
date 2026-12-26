# Plan: Measure how much of a real design system the engine reads

Three parts under `scripts/public-systems/`, not in the published package:
`systems.json` (what is pinned), `count-exports.mjs` (the independent count) and
`run.mjs`. The suite tests them on a small repository it makes itself, so it
still needs no network.

Two systems run at a time: each holds a whole library's syntax trees.

It is not part of `npm run verify` or CI, because it needs the network.
