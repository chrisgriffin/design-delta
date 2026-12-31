# Feature Specification: match a gradient token with the CSS gradient its stops ship in

**Feature Branch**: `328-gradient-function` **Created**: 2026-12-30 **Status**: Draft **Input**: chrisgriffin/design-delta#328

## User Scenarios & Testing

### User Story 1 — a gradient emitted inside its function (Priority: P1)

A project whose build writes a `gradient` token as `linear-gradient(90deg, …)` runs `audit --tokens` and gets no `tokens/emitted-value-mismatch` when the stops are the token's.

**Acceptance**:

1. Given stops emitted inside `linear-gradient()`, `radial-gradient()` or `conic-gradient()`, with or without a leading angle or shape, no finding.
2. Given a stop with another color or position, or an extra stop, one finding.

### User Story 2 — a translucent gradient (Priority: P1)

A gradient token carrying `conventions.opacityExtension` is compared with that alpha on every stop.

**Acceptance**:

1. Given the extension at 0.5 and the CSS stops at 0.5 alpha, no finding; given opaque CSS stops, one.
2. Given a stop aliasing a color that carries its own opacity, the two alphas multiply.

### Edge Cases

- A bare stop list as the CSS value still matches.
- A first argument that holds a color is a stop, never dropped as an angle.
- A gradient followed by another layer (`…, #fff`) is not one gradient function and is compared whole.
- A gradient with a stop that is not a color keeps the existing "not a color — no opacity applied" diagnostic.

## Requirements

- **FR-001**: for a `gradient` token, an emitted value that is one gradient function also compares by its arguments, and by its arguments after the first when the first holds no color.
- **FR-002**: the census applies a gradient's opacity extension to every stop, each aliased stop read as it is censused.
- **FR-003**: the rule description, the `opacityExtension` schema description and the generated `docs/rules.md` and `docs/config-reference.md` say so.

## Success Criteria (Done means, verbatim)

1. A gradient token whose stops match the ones inside a `linear-gradient()`, `radial-gradient()` or `conic-gradient()` gives no `tokens/emitted-value-mismatch`.
2. A stop with another color or position still gives one.
3. An alpha from `conventions.opacityExtension` is applied to every stop before the comparison.
4. **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest -t "a gradient inside its CSS function" 2>&1 | grep -qE "Tests:.* [1-9][0-9]* passed"` exits 0. It exits 1 today: the work adds that test.
