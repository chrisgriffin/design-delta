# Plan: Have init offer to draft the contracts, and say what it could not read

`src/cli/draft-summary.mjs` is pure: it turns the pass's result into text.
`listUncontracted` and `draftUncontracted` come out of the `scaffold` command,
which keeps its output.

The adopt skill authors contracts one at a time, with the owner's answers, so
it now says to answer no here.

Published surface: `init`'s flags, `docs/cli.md`,
`docs/contract-authoring-guide.md`, `README.md` and the adopt skill.
