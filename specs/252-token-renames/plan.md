# Plan: Name the token a missing one was renamed to

`src/core/token-renames.mjs` is pure: it compares two lists of tokens.
`snapshot` writes one of them and `audit` reads it, so an audit still depends
only on files in the project. The hash leaves token values out of the state
file and keeps it small.

A rename seen by one snapshot is kept in later ones, so a use nobody has fixed
still says where its token went after the next snapshot is taken.

Published surface: the state schema, `docs/state-shape.md`, `docs/cli.md`,
`docs/rules.md`, and the resolve and token skills.
