# Spec: docs/cli.md's dock section gives the template count its own list gives

**Issue**: [#82](https://github.com/chrisgriffin/design-delta/issues/82)

## Overview

`docs/cli.md`'s `dock` section says it "Writes nine generic templates", then lists eleven: the PostToolUse hook, the verify skill, the router stub and one stub per packaged procedure skill (eight, from `LINKED_SKILLS` in `src/cli/commands/dock.mjs`). The number went stale as skills were added, and both stub lists in the section chain their last items with repeated "and".

## User scenarios

- A reader checking what `dock` writes gets a list that matches what the command writes, with no number to contradict it.

## Functional requirements

- FR-001: The `dock` section states no template count, so adding a skill cannot make it stale again.
- FR-002: The procedure-stub list in the templates paragraph names each stub once, comma-joined with one "and" before the last.
- FR-003: The linked-stubs exception list names each stub once, comma-joined with one "and" before the last.

## Success criteria

- [ ] `docs/cli.md`'s `dock` section gives a template count that matches the templates it lists, or no count. **Runnable:** `! grep -q "Writes nine generic templates" docs/cli.md` exits 0 (exits 1 on `develop`).
- [ ] Each list of stubs in that section names each stub once, comma-joined with a single "and" before the last.

## Out of scope

- The `init` section's parenthetical skill list already uses one "and"; no code changes.
