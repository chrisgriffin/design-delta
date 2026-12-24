# Spec: The README and the npm package link to the project page

## Overview

The project has a page at https://chrisgriffin.io/projects/design-delta. The README does not link to it, and the npm package names no author and no keywords, so npm falls back to the GitHub README as its homepage.

## Scenarios

- Someone new to the repo reads the introduction and finds the page before the install steps.
- Someone on npm sees who wrote the package and can open its page.
- Someone searching npm by keyword finds the package.

## Requirements

- One README line in the introduction links to the page and says what is there. It holds no count, version or feature list.
- `package.json` carries `author`, `homepage` and `keywords`. Each keyword is true of the package as it ships.
- Nothing is published or released.

## Success criteria

- [ ] The README links to the project page near the top, in one plain line that says what is there.
- [ ] `package.json` has `author` (Chris Griffin, https://chrisgriffin.io), `homepage` (the project page) and `keywords` that are true of the package.
- [ ] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/package-metadata.test.js` exits 0 (the work adds this file; today it exits 1 with "No tests found").
