# Spec: Find every component a library exports, and draft a contract for each

Issue: [chrisgriffin/design-delta#251](https://github.com/chrisgriffin/design-delta/issues/251)

## Overview

A published library writes components in ways the finder does not follow: through
its own wrapper function, several to a file, as the parts of a namespace, and
with the props type beside the function rather than on it. Each is a component
with no contract that the audit never mentions.

## Functional requirements

- FR-1: a call given a function that renders markup, or a component declared in
  the file, is a component. Its props come from what the wrapper hands the
  function, else from what the wrapper returns, and are marked partial.
- FR-2: a props type written on the variable or in a cast is read when exactly
  one of its type arguments has props the project declares. Otherwise the
  diagnostic quotes the type it could not read.
- FR-3: the census lists every exported component of a file with the contract
  titles that choose it. A contract is compared with the one its title names.
- FR-4: one `coverage/uncontracted-component` finding for each file names every
  component in it that has no contract. A baseline entry for the file still matches.
- FR-5: `scaffold --uncontracted` drafts one contract for each, and
  `scaffold <Component>` finds a component by the name it is exported under.
- FR-6: a file exporting `Root` beside others, and none under its own name, is a
  namespace. A contract may title a part `DialogClose` or `Close`.
- FR-7: `.stories`, `.story`, `.test` and `.spec` files hold no components. A
  default export with a lowercase name counts only when it returns markup.

## Success criteria

- [ ] 1. A component made by a wrapper the engine has never heard of is found, and its props are read from what the wrapper or the type beside it says.
- [ ] 2. Every component a file exports is counted and can have its own contract. `scaffold --uncontracted` drafts one for each, and `coverage/uncontracted-component` names each one a file is missing.
- [ ] 3. A file that exports `Root` beside other parts is read as a namespace: its parts are `DialogRoot`, `DialogClose`, and generated code imports them by the name the file exports.
- [ ] 4. Story and spec files, hooks and component factories are not counted as components.
- [ ] 5. The pull request gives counts before and after on Mantine, shadcn/ui and Radix Themes.
- [ ] 6. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/component-finding.test.js 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. The work adds that file.
