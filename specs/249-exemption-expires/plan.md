# Plan: Let an exemption carry a last day

`core/` has no clock and keeps none: the commands pass `today` to
`applyExemptions`, from one helper in `src/cli/today.mjs`. An ended entry still
counts as matched, so it does not read as stale while its finding is there.

The finding says why it came back, because a gate that turns red with no change
to the code has to explain itself. A warning some days ahead was considered and
left out: nobody asked for one, and the date is already in the report.

Published surface: the config schema, `docs/config-reference.md`,
`docs/report-structure.md`, `docs/cli.md`, and ADR-001's line on exemptions.
