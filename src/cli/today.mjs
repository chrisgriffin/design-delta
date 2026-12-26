/**
 * today.mjs — the calendar date a command runs on. `core/` has no clock, so
 * the commands that apply dated exemptions pass it in.
 */

import { resolveReport } from "../core/config.mjs"

/**
 * @param {object} config
 * @returns {string|undefined} `YYYY-MM-DD` in the config's `report.timeZone`,
 *   or in UTC when that is empty or not a zone `Intl` knows, so a bad zone
 *   never stops a command that only needs the date. Undefined when no exemption has an `expires` date, so a run that needs no
 *   clock gives the same output on any day.
 */
export function todayFor(config) {
  const dated = Object.values(config.exemptions ?? {})
    .flat()
    .some(entry => entry?.expires)
  if (!dated) return undefined
  const now = new Date()
  try {
    return dateIn(resolveReport(config).timeZone || "UTC", now)
  } catch {
    return dateIn("UTC", now)
  }
}

function dateIn(timeZone, now) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}
