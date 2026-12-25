# Spec: Check resting styles in the rendered page

## Overview

Style checks read only the stylesheet a contract names, so a component styled with utility classes, CSS-in-JS or a Sass mixin gets no real style findings. Read the styles from the rendered page instead: change each token's CSS variable in a headless browser and watch which computed styles move. The decision is `docs/adr/ADR-007-rendered-styles.md`.

## User scenarios

1. A project styled with utility classes names a page for its button, runs `observe`, then `audit`. A hardcoded background is reported and the bound ones are not.
2. The dev server is down. `observe` says so and exits 1, and `verify` fails with the same reason.
3. Someone edits the button after observing it. `audit` says its rendered styles were not checked because the code changed.
4. A project configures no pages. Nothing changes for it.

## Functional requirements

1. Config `rendered`: `baseUrl` (optional), and `components`, keyed by contract id: `url`, `elements` (anatomy element to CSS selector, `root` required), `props` (optional, the props the page renders).
2. `observe [--base-url <url>] [--json]` writes `<snapshotDir>/rendered-styles.json`, valid against `schema/rendered-styles.schema.json`, and exits 1 when any component could not be read.
3. The four rules and the failure channel are as ADR-007 § 5 says.
4. `counts.renderedComponents` and `counts.renderedBindings` appear when `rendered` is configured.
5. A component with a judged rendered binding is not reported by `styles/styling-unread`.
6. `--staged` skips the rendered rules, with the reason.

## Success criteria

- [ ] An ADR records how rendered styles are read and judged, and how a style no token can move, a token the page does not have, and a page that fails to load are each reported.
- [ ] `design-delta observe` opens each configured page in a headless browser and writes `rendered-styles.json`; `audit` reads that file and never opens a browser.
- [ ] On shadcn/ui's Button, a hardcoded red background and a 37px height are reported, and its correctly bound styles are not.
- [ ] On one component of a second real design system, correctly bound styles are not reported, and a hardcoded one is.
- [ ] A page that fails to load, a selector that matches nothing, or a missing snapshot fails `verify` with the reason, and earns no score.
- [ ] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/rendered-styles.test.js` exits 0 (the work adds this file; today it exits 1 with "No tests found").
