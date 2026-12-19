/**
 * order-independent.mjs — the determinism check every module suite runs: the
 * same two contracts, checked in both orders, give the same findings, sorted
 * by entity. Shared by `modules-anatomy.test.js` and `modules-styles.test.js`.
 */

import { expect } from "@jest/globals"

/**
 * Run `check(contracts)` over `[first, second]` and `[second, first]`, and
 * assert both give identical findings whose entities are `entities`, in order.
 */
export function expectOrderIndependent(check, [first, second], entities) {
  const forward = JSON.stringify(check([first, second]))
  const reversed = JSON.stringify(check([second, first]))
  expect(forward).toBe(reversed)
  expect(JSON.parse(forward).map(f => f.entity)).toEqual(entities)
}
