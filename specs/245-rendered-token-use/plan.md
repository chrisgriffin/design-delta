# Plan: Count a token the rendered page uses as used

"Used" keeps the standard the text scan already has: a rule that reads the
token counts, whether or not an element on this page matches it. So the page's
loaded stylesheets are read as the browser parsed them, which also covers a
hover style and a variant the page does not draw. Matching rules to elements
was considered and left out: it would call a token of an undrawn variant unused.

The probe collects this in the same visit, before it changes anything. The
snapshot gains an optional `used` list per component, so an older one still
validates. `audit` reads the snapshot once for both surfaces and hands the
token check a set of names. A stylesheet from another origin cannot be read;
it then proves nothing, which leaves the finding as it is today.

Published surface: the snapshot schema, `docs/cli.md`, `docs/rules.md`,
ADR-007.
