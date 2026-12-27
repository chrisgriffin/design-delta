/**
 * shadow-value.mjs — a DTCG shadow `$value` of `0 1px 2px <color>`, as a
 * token holds it, for the suites that write shadow tokens of their own.
 */

export const shadowValue = color => ({
  color,
  offsetX: { value: 0, unit: "px" },
  offsetY: { value: 1, unit: "px" },
  blur: { value: 2, unit: "px" },
  spread: { value: 0, unit: "px" },
})
