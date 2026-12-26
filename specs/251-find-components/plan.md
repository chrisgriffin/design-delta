# Plan: Find every component a library exports, and draft a contract for each

The finder stays the one place that decides what a component is; both readers
and the new list ask it. An unknown wrapper is recognized by what it is given,
never by a list of names, so no library is named in the engine. What a wrapper
or an outer type adds to the props is unknown, so such a component is marked
partial and a prop missing from it is not reported as missing.

One finding for each file, not for each component: existing exemptions and
baselines are keyed on the file.

Not covered: a component built by a call that is given no function
(`tableElement("th")`), and a constant that only renames an imported component.
Nothing in the file says either is a component.

Published surface: the config schema, `docs/config-reference.md`,
`docs/cli.md`, `docs/framework-adapter-contract.md`,
`docs/contract-authoring-guide.md` and `docs/rules.md`.
