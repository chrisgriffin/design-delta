# Plan: Read a native Figma EASING variable as the cubic bezier it holds

`typedVariableValue` in `src/providers/figma/normalize.mjs` gains an `EASING`
case beside `TIMING`: the vendor's easing vocabulary stays in the provider,
and the engine reads a plain `cubic-bezier(…)` string, the same spelling the
code side renders a `cubicBezier` token as. `censusVariables` names each
easing it could not store, with its type, in the `unresolved` list `ingest`
already reports by name.

Not changed: `normalizationSince` — the change adds records and alters no
existing one.

Published surface: what `design-tokens.json` holds for an `EASING` variable;
the snapshot schema's `resolvedType` description; CHANGELOG via the release.
