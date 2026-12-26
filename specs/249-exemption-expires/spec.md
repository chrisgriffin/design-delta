# Spec: Let an exemption carry a last day

Issue: [chrisgriffin/design-delta#249](https://github.com/chrisgriffin/design-delta/issues/249)

## Overview

An exemption meant "for now" lasts until somebody deletes it, because the entry
has nowhere to say when to look again. `expires` is that date. Past it, the
entry covers nothing and the finding it hid is reported as if it were not there.

## Functional requirements

- FR-1: `expires` is an optional `YYYY-MM-DD` on an exemption object, checked by
  the config schema as a real date.
- FR-2: the entry holds through that day, and `decided` and the report's
  Decisions section show the date.
- FR-3: from the next day the finding is kept, at its own severity, and its
  message names the date, the reason and the issue the entry recorded.
- FR-4: another entry that still holds covers the finding as before.
- FR-5: an ended entry that matches nothing is still reported as stale.
- FR-6: the day is today in `report.timeZone`, and the clock is read only when
  some entry has a date.
- FR-7: an answer from `decide` replaces an ended entry for the same finding.

## Success criteria

- [ ] 1. An exemption object takes `expires`, a `YYYY-MM-DD` date. The config is refused when the value is not a real date.
- [ ] 2. Through that day the entry works as it does now, and the report says until when. From the next day its finding is back in `findings`, and its message says which exemption ended, when and why it was there.
- [ ] 3. The day is read in `report.timeZone`. An entry with no date never ends, and a config with no dates gives the same output on any day.
- [ ] 4. Answering `decide` for a finding that came back replaces the entry that ended.
- [ ] 5. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/exemption-expires.test.js 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. The work adds that file.
