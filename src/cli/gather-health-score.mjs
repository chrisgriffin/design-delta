/**
 * gather-health-score.mjs — the one place `verify`/`report` turn an already-
 * run `audit` result into a health score (issue #219).
 *
 * `core/health-score.mjs`'s `computeHealthScore` is pure: findings + counts
 * in, numbers out. It needs findings from TWO surfaces — `audit`'s own (three
 * of the four pillars) and `lint`'s (the Consistency pillar's three rules,
 * which only `lint` ever emits — `audit` does not run the lint surface, by
 * design; see `cli/commands/lint.mjs`'s own docblock). This module is the
 * `cli/` composition that bridges that gap, the exact same "reuse the
 * subcommand wholesale via a captured stdout sink" pattern `verify.mjs`
 * already uses to reuse `audit` — so a second, drifting assembly of "what did
 * this project's lint surface find" never has to exist.
 *
 * Config is already known-valid by the time this runs: `runAudit` validates
 * every rule id in `rules`/`exemptions` against the FULL registry (which
 * includes `lint/*`) before it does anything else, and both `verify` and
 * `report` only reach this after that audit run already succeeded. So a
 * `lint` run here failing to produce parseable JSON is not a config problem —
 * it is not a second failure path the caller has to handle. No lint rule was
 * evaluated then, so the Consistency pillar, which only lint feeds, is left
 * ungraded (issue #216), never scored as clean.
 */

import { runLint } from "./commands/lint.mjs"
import { computeHealthScore } from "../core/health-score.mjs"

// A stdout sink: a command that runs another command for its findings, not
// its report, captures and discards the inner rendering rather than
// interleaving it with its own output. Shared by `verify`/`report`/`map`.
export function sink() {
  const writes = []
  return { stream: { write: c => (writes.push(c), true) }, writes }
}

/**
 * @param {{findings: object[], counts: object}} auditResult the already-
 *   parsed `audit --json` payload the caller ran itself
 * @param {{io: {stdout: object, stderr: object}, globalOpts: object, bus: object}} ctx
 * @returns {Promise<{total: number|null, pillars: object, reason: string|null}>}
 *   `computeHealthScore`'s result
 */
export async function gatherHealthScore(auditResult, { io, globalOpts, bus }) {
  const captured = sink()
  await runLint(["--json"], {
    io: { stdout: captured.stream, stderr: io.stderr },
    globalOpts,
    bus,
  })

  // `runLint --json` writes exactly one document, always carrying a
  // `findings` array, or nothing at all when it fails first.
  let lint
  try {
    lint = JSON.parse(captured.writes.join(""))
  } catch {
    lint = null
  }

  return computeHealthScore({
    findings: [...(auditResult.findings || []), ...(lint?.findings ?? [])],
    counts: auditResult.counts || {},
    evaluatedRules: [
      ...(auditResult.evaluatedRules || []),
      ...(lint?.evaluatedRules ?? []),
    ],
  })
}
