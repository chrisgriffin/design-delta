# Spec: Name the token a missing one was renamed to

Issue: [chrisgriffin/design-delta#252](https://github.com/chrisgriffin/design-delta/issues/252)

## Overview

After a token is renamed, each use of the old name is reported as a variable
with no token. The snapshot can record what the tokens were, which is enough to
tell a rename from a typo and to name the replacement.

## Functional requirements

- FR-1: `snapshot` writes every token's id with a hash of its type and value to
  the state file, and each rename seen so far that still leads somewhere.
- FR-2: a recorded id that is gone was renamed to the new token with the same
  hash. Among several, the ids most alike win; a tie names each.
- FR-3: `tokens/var-unresolved` and `tokens/var-fallback-only` add the old token,
  the new one and the variable to use, in the message and in `data`.
- FR-4: a gone token with no match is said to be gone, with no replacement named.
- FR-5: with no recorded tokens nothing is added.
- FR-6: nothing edits a reference.

## Success criteria

- [ ] 1. `snapshot` records the tokens, and the renames it has seen, in the state file.
- [ ] 2. `tokens/var-unresolved` names the token a missing one was renamed to and the variable to use now. `tokens/var-fallback-only` does the same.
- [ ] 3. When several new tokens could be the renamed one, each is named. When none has its value, the finding says the token is gone and names no replacement.
- [ ] 4. With no snapshot, or one from an older version, the output is what it was before.
- [ ] 5. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/token-renames.test.js 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. The work adds that file.
