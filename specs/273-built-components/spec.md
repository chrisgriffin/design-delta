# Spec: Find the components a library builds with a call

Issue: [chrisgriffin/design-delta#273](https://github.com/chrisgriffin/design-delta/issues/273)

## Overview

The finder follows a call to the function it is given. Many libraries give a
call something else: an HTML tag, or another library's component. The file
still says it is a component, because its props type is written beside it.

## Functional requirements

- FR-1: an exported, capitalized constant is a component when its value is a
  call whose first argument is a tag name (`"div"`) or a component (`Chip`,
  `Primitive.Root`), and the file names its props type.
- FR-2: the props type is the call's one type argument whose name ends in
  `Props`, else the type of the file named `<Component>Props`, else the type the
  constant is declared or cast as.
- FR-3: a call to a function of the same file is a component when that function
  returns one. Its props are the returned component's, else as FR-2.
- FR-4: such a component is marked `partialProps`: the called function can add a
  prop or take one away.
- FR-5: its structure is declined as `built-by-call`. The markup of FR-3's
  function is not read either: its tags can be the function's own arguments.
- FR-6: a call that makes a context is not a component, whatever type it names.

## Success criteria

- [ ] 1. An exported component built by a call that is given an HTML tag or a component is found when the file names its props: in the call's type arguments, in a type of the component's own name (`SpanProps` for `Span`), or in the type the result is cast to.
- [ ] 2. One built by a function of the same file that returns a component is found too.
- [ ] 3. Its props are read from that type and marked partial, and its structure is declined with a reason, since only the called function knows what it renders.
- [ ] 4. A context, a schema, a list of values and any other call with no props type beside it is still not a component.
- [ ] 5. `npm run public-systems` reads more of Chakra UI and of Mantine, no number gets worse, and the saved baseline holds the new ones.
- [ ] 6. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/built-components.test.js 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. It exits 1 today; the work adds that file.
