# Spec: A project can use more than one component style suffix

Issue: [chrisgriffin/design-delta#223](https://github.com/chrisgriffin/design-delta/issues/223)

## Overview

`conventions.stylesSuffix` takes one string, so a project whose components use
two kinds of style module (one moving from `.module.scss` to `.module.css` a
component at a time) can only name one, and `query raw-values` and `scaffold`
skip every style file on the other suffix.

## User scenarios

- A project mid-migration sets `"stylesSuffix": [".module.css", ".module.scss"]`;
  `query raw-values` lists the raw values in both kinds of file.
- `scaffold` on a component whose style file is on the second suffix drafts its
  `styles` from that file.
- A project with `"stylesSuffix": ".module.css"` sees no change.

## Functional requirements

- FR-1: `conventions.stylesSuffix` accepts a string or a non-empty array of
  distinct non-empty strings; the schema refuses an empty array.
- FR-2: `findStyleFiles` (what `query raw-values` reads) matches a file ending in
  any listed suffix.
- FR-3: `scaffold` reads the first file `<component-basename><suffix>` that
  exists, in the listed order.
- FR-4: a string keeps its current meaning; `""` still means "not configured".
- FR-5: the schema description, and so the generated config reference, names
  both forms.

## Success criteria

- [ ] A project can name more than one style suffix, and `query raw-values` and `scaffold` read the style file of every component that uses any of them.
- [ ] A config with a single string keeps working unchanged.
- [ ] The config reference describes both forms.
- [ ] **Runnable:** `jq '.. | objects | select(has("stylesSuffix")) | .stylesSuffix | tostring | test("array|List")' schema/config.schema.json` prints `true`; on `develop` it prints `false`.
