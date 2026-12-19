/**
 * frozen.mjs — deep-freeze a fixture several tests share, so a test that
 * writes into it throws (test files are ES modules, so strict mode) instead
 * of silently changing what every later test runs on. Shared by the
 * `modules-*.test.js` suites.
 */

/** Freeze `value` and every object or array reachable from it; return it. */
export function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}
