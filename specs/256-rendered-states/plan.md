# Plan: Check hover, focus, dark mode and shadows on the rendered page

The probe takes an optional earlier reading and then reads only what changed,
so hover and focus cost little. Dark mode reads every style again, since a value
typed in for dark can equal the light one.

The state variants already in the contract language are what hover and focus are
judged against, through the pseudo-class table the stylesheet check uses.

Dark mode is opt-in because pages turn it on differently.

Published surface: the config, contract and snapshot schemas, ADR-007,
`docs/cli.md`, `docs/contract-authoring-guide.md`, `docs/rules.md`,
`docs/config-reference.md` and `README.md`.
