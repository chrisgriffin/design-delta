# Spec: the README says the tool reads a saved snapshot of the design file, and that a skill new in a release needs `dock` run again

**Issue**: [#108](https://github.com/chrisgriffin/design-delta/issues/108)

## Overview

The README's opening paragraph says the tool "reads the code and the design file", but it never connects to a design tool: it reads the snapshot `ingest` saved, as the README's own Design tools section says. Its Agent skills section says upgrading the package updates the linked skills, which holds for a skill already linked, but a skill added in a new release gets no link until `dock` runs again.

## User scenarios

- A newcomer reading the first paragraph learns the tool works from a saved snapshot of the design file, not a live connection.
- A user upgrading the package learns that a new skill needs `dock` run again, and that `dock --check` catches a missing link.

## Functional requirements

- FR-001: The opening paragraph says the tool reads the code and a saved snapshot of the design file.
- FR-002: The Agent skills section says a skill added in a new release is linked only once `dock` runs again.

## Success criteria

- [ ] The README's opening paragraph says the tool reads the code and a saved snapshot of the design file, not the design file itself.
- [ ] The README's Agent skills section says a skill added in a new release is linked only once `dock` runs again.
- [ ] **Runnable:** `grep -c "reads the code and the design file" README.md` prints `0` (prints `1` until this lands).

## Out of scope

- `docs/cli.md` § `dock` already says re-running `dock` adds a new skill's stub; no code changes.
