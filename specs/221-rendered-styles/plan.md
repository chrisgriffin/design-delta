# Plan

## Design

- `src/sources/rendered/probe.mjs`: one self-contained function that runs in the page. It takes the selectors and returns, per element, each style's value, whether anything moves it, and which custom properties do.
- `src/sources/rendered/browser.mjs`: loads the driver from the project, opens each page, runs the probe, and turns every failure into a reason.
- `src/cli/commands/observe.mjs`: config and contracts in, snapshot out.
- `src/modules/rendered.mjs`: the rules. Pure: contracts, config and snapshot in, findings out.
- `src/cli/commands/audit.mjs`: reads the snapshot in the styles surface.
- `src/core/health-score.mjs`: judged rendered bindings join Value Discipline.

The probe's file is read as text and sent to the page, so what runs in the browser is what is on disk and the unit tests can also import it.

## Edge cases

- No driver installed, or no browser: one reason for all components.
- An error status, a refused connection, a timeout, a selector with no match or bad syntax: a reason for that component; the others still run.
- The token's custom property is not on the page: unchecked.
- The component redeclares a token as a literal: hardcoded.
- A transition on the property: off during the probe.
- A `raw(...)` value in the contract: never reported.
- A variant that matches the rendered props overrides the base, slot by slot.
- The code file changed since the observation: unchecked.
- A snapshot from another schema version, or not JSON: skipped with the reason.

## Surfaces touched

- `schema/config.schema.json`, `schema/rendered-styles.schema.json`
- `docs/`: ADR-007, cli.md, architecture.md, report-structure.md, contract-authoring-guide.md, deferred-rules.md, rules.md and config-reference.md (generated), testing.md
- `README.md`, `package.json`
