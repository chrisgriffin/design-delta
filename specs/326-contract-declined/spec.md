# Feature Specification: a part drawn for some prop values, a class left out on purpose

**Feature Branch**: `326-contract-declined` **Created**: 2026-12-30 **Status**: Draft **Input**: chrisgriffin/design-delta#326

## User Scenarios & Testing

### User Story 1 — a part drawn for some values of a prop (Priority: P1)

A contract author whose icon draws `.sun` only when `condition` is `clear` or `night` writes that on the anatomy node, and the audit stops treating the part as always drawn or as a stray class.

**Acceptance**:

1. Given a node with `presentIf: { prop: "condition", values: ["clear"] }` under `root`, the contract loads, `anatomy/node-missing` is never reported for it, and its class is not `styles/selector-unread`.
2. Given a value the prop does not take, or a prop that is neither enum nor boolean, the loader reports it.
3. Given the part styled only under the root's modifier for one of its values (`.root.clear .sun`), the style check maps the node there.

### User Story 2 — a class left out on purpose (Priority: P1)

A contract author names a stylesheet class the contract cannot describe, with a reason, and the class is listed as a decision instead of a finding.

**Acceptance**:

1. Given `declinedClasses: { container: "<reason>" }`, `styles/selector-unread` does not report `.container`; the audit lists it under Decisions with its reason, so it is still not counted as checked.
2. Given a declined class the stylesheet no longer has, `styles/declined-class-gone` reports it.
3. Given an empty reason, the contract fails to load.

### Edge Cases

- A contract that declares neither gives the same findings as before.
- A stylesheet several contracts share: a class any sharer declines is not reported.
- A stylesheet whose root cannot be located: no class is read, and the gone check still runs.
- A stylesheet with a selector a preprocessor writes out (`#{}`): the gone check stays quiet, since the text does not say which classes it makes.

## Requirements

- **FR-001**: `presentIf` accepts `{ prop, values }` as well as a prop name.
- **FR-002**: the loader checks the prop is an enum or boolean and each value is one it takes.
- **FR-003**: the anatomy checks treat either form as conditional; the style check also looks for a value-gated node under the root's modifier for each of its values.
- **FR-004**: a top-level `declinedClasses` maps a class to a required, non-empty reason.
- **FR-005**: `styles/selector-unread` does not report a declined class; the audit lists it under Decisions.
- **FR-006**: a declined class the stylesheet does not have is `styles/declined-class-gone`.
- **FR-007**: schema, `docs/contract-authoring-guide.md` and `docs/rules.md` describe both.

## Success Criteria (Done means, verbatim)

1. A contract can declare that an anatomy node is drawn only for some values of a prop, and the anatomy and style checks read it.
2. A contract can name a stylesheet class it leaves out on purpose, with a required reason, and `styles/selector-unread` does not report that class.
3. A named class the stylesheet no longer has is reported, so the list cannot go stale.
4. The schema, `docs/contract-authoring-guide.md` and `docs/rules.md` describe both.
5. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/contract-declined.test.js` exits 0. It exits 1 today: the work adds this test.
