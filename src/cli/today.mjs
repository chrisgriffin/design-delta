/**
 * today.mjs — the calendar date a command runs on. `core/` has no clock, so
 * the commands that apply dated exemptions pass it in.
 */

import { resolveReport } from "../core/config.mjs"

/**
 * @param {object} config
 * @returns {string|undefined} `YYYY-MM-DD` in the config's `report.timeZone`.
 *   Undefined when no exemption has an `expires` date, so a run that needs no
 *   clock gives the same output on any day.
 */
export function todayFor(config) {
  const dated = Object.values(config.exemptions ?? {})
    .flat()
    .some(entry => entry?.expires)
  if (!dated) return undefined
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: resolveReport(config).timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}
