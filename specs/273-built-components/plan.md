# Plan: Find the components a library builds with a call

`find.mjs` stays the one place that decides what a component is. The new shape
is a last resort in its resolver, after every wrapper that is given a function,
so nothing found today is found another way.

The evidence is the props type, never the called function's name: no library is
named, and a call with no such type (`createStore("cart")`) stays what it was.
The one name rule is React's own vocabulary, a `create…Context` call.

Such a component has no function of its own to read. `extract.mjs` reads the
props type alone; `jsx.mjs` declines the structure, which `scaffold` already
drafts around.

Not covered: a call with no props type beside it (`styled("div")` alone), a
tagged template, and a constant that only renames an imported component.

Published surface: `docs/framework-adapter-contract.md`, and
`scripts/public-systems/baseline.json`.
