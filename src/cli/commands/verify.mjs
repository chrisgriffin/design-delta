/**
 * verify.mjs — the `design-delta verify` subcommand (ADR-001, issue #105):
 * one composed pass/fail gate a consuming project wires into its CI.
 *
 *   design-delta verify [--json] [--staged] [--allow-skipped] [--config <path>] [--fail-on <severity>] [--fail-below <score>]
 *
 * Three checks, in order, because each is meaningless without the one before it:
 *
 *   1. Every contract loads and validates (schema + the cross-reference rules
 *      `spec/contracts.mjs` enforces).
 *   2. Every contract↔code surface runs, and no finding resolves at or above
 *      `--fail-on`'s severity (default `error`, matching the pre-#227 gate).
 *   3. The run's health score (issue #219, `core/health-score.mjs`) is at or
 *      above `--fail-below`, when given.
 *
 * `--fail-on <error|warn|review|none>` (issue #227) picks the threshold: a
 * severity gates when it's that severity or worse, `SEVERITIES`' worst-first
 * order deciding "worse." `none` relaxes the finding check entirely — only
 * an invalid contract can still fail the run.
 *
 * `--fail-below <score>` (issue #219) is a SEPARATE gate, not a replacement
 * for `--fail-on`: a project can be below its severity threshold (no errors)
 * and still below its score threshold (a pile of warn-severity raw values), or
 * the reverse. Both are checked and either can fail the run on its own —
 * composing, not overriding, exactly as the issue's plan requires. A run that
 * checked too little to have a score (issue #216) fails it, whatever the
 * number: a gate nothing was measured against has not been met. The score
 * itself is computed from `audit`'s findings AND `lint`'s (the Consistency
 * pillar is lint-only) via `cli/gather-health-score.mjs`, which reuses both
 * subcommands wholesale for the same "one assembly of what ran" reason `audit`
 * itself is reused below rather than re-composed.
 *
 * `--staged` (issue #220) is handed straight to `audit` — the gate scopes to
 * the staged change exactly the way the report does, for the same reason step
 * 2 reuses `audit` wholesale rather than re-composing it: two assemblies of
 * "what was checked" drift, and then the gate and the report disagree. Step 1
 * is deliberately NOT scoped — a contract that does not validate is a defect
 * in the fixed point every other check compares against, staged or not.
 *
 * WHY THIS IS A SEPARATE COMMAND AND NOT `audit --check`. They differ in their
 * DEFAULT, and the default is the whole point of each:
 *
 *   - `audit` reports. It exits 0 no matter what it found, unless you ask for
 *     a gate with `--check`. Editing a config must never silently turn an
 *     informational run into a red pipeline — a rule the old engine learned
 *     the hard way and this one inherits.
 *   - `verify` gates. It exists to fail, so it needs no flag to do its job,
 *     and an invalid CONTRACT fails it too — which `audit` tolerates, since a
 *     broken contract there is a diagnostic about coverage rather than a
 *     defect in the code.
 *
 * A GATE THAT CHECKED NOTHING FAILS (issue #130). Two cases fail the run
 * unless `--allow-skipped` is given, each named with its reason:
 *
 *   - no contract loaded: every contract surface compares against them, so
 *     a run with none passed on a project it never looked at (a wrong
 *     `--config` folder, an empty checkout);
 *   - a surface the project is configured for was skipped: components or
 *     anatomy (no `typescript` the engine can use), or the design side (a
 *     provider is configured and its snapshot is missing or invalid).
 *
 * Other diagnostics still do not gate. A stylesheet that would not parse or
 * a tokens file that is absent is reported and does not fail the run: those
 * leave the rest of the run checked, where a skipped surface leaves a whole
 * kind of drift unlooked-at. A real finding at or above `--fail-on`'s
 * severity (default `error`) fails, and so does a contract that does not
 * validate, since it is the thing every other check compares against.
 *
 * NEEDS NO DESIGN TOOL. Per ADR-001 D15 the first release checks contract↔code
 * only, so this gate runs with no credentials, no network, and no provider
 * configured — something the old engine's `verify` never managed, since its
 * conformance path always wanted a Figma census to be complete.
 */

import {
  SEVERITIES,
  SEVERITY_RANK,
  countBySeverity,
  sortFindings,
} from "../../core/findings.mjs"
import { resolvePaths, resolveRunConfig } from "../../core/config.mjs"
import { loadContracts } from "../../spec/contracts.mjs"
import { renderHealthScoreLine } from "../../core/report.mjs"
import { parseCommandFlags } from "../flags.mjs"
import { runAudit } from "./audit.mjs"
import { gatherHealthScore, sink } from "../gather-health-score.mjs"

/** @public read by a dynamic import in __tests__/skills.test.js */
export const FLAG_SPEC = {
  boolean: ["--json", "--staged", "--allow-skipped"],
  value: ["--fail-on", "--fail-below"],
}

// What `--fail-on` accepts: any resolved severity a finding may carry, worst-
// first (SEVERITIES), plus "none" to relax the gate to contract-validity
// only. Default "error" preserves the pre-#227 gate exactly.
const FAIL_ON_VALUES = [...SEVERITIES, "none"]
const DEFAULT_FAIL_ON = "error"

const STAGED_NO_SCORE =
  "not computed under --staged (pillars are not staged-scoped — run without --staged for a score)"

// `--fail-below` is unset by default — no score gate unless a project asks
// for one, the same "editing a config must never silently turn an
// informational run into a red pipeline" rule `audit`'s own docblock states.
// Only digits: `Number("")` is 0 and `Number("1e2")` is 100, so a blank or
// mistyped value would otherwise set a gate the user never asked for
// (issue #130).
function parseFailBelow(raw) {
  if (raw === undefined) return { value: null }
  const text = String(raw)
  const value = Number(text)
  if (!/^\d+$/.test(text) || value > 100) return { error: text }
  return { value }
}

// The `audit` skip keys that mean a configured surface compared nothing, and
// what each is called in verify's output. A rule `--staged` skips, or a part
// of a surface that did run (`designBindings`, `designAnatomy`), is not one;
// nor are the rendered pages under `--staged`, which never reads them.
const SKIPPED_SURFACES = {
  components: "components",
  anatomy: "anatomy",
  design: "design (components)",
  designTokens: "design (tokens)",
  rendered: "rendered pages",
}

/**
 * What this run did not check: no contract loaded, or a configured surface
 * that `audit` skipped, each with its reason (issue #130).
 */
function uncheckedSurfaces(contracts, audit, contractsDir, staged) {
  const unchecked = []
  if (contracts.diagnostics.length === 0 && contracts.contracts.length === 0)
    unchecked.push({
      surface: "contracts",
      reason: `no contract loaded from ${contractsDir} — check --config and paths.contractsDir`,
    })
  for (const [key, surface] of Object.entries(SKIPPED_SURFACES))
    if (audit.skipped?.[key] && !(staged && key === "rendered"))
      unchecked.push({ surface, reason: audit.skipped[key] })
  return unchecked
}

export async function runVerify(cmdArgv, ctx) {
  const { io, globalOpts = {}, bus } = ctx
  const opts = parseCommandFlags("verify", cmdArgv, FLAG_SPEC, io.stderr)
  if (!opts) return 1

  const failOn = opts.failOn || DEFAULT_FAIL_ON
  if (!FAIL_ON_VALUES.includes(failOn)) {
    io.stderr.write(
      `design-delta verify: invalid --fail-on "${failOn}" — must be one of ${FAIL_ON_VALUES.join(", ")}\n`,
    )
    return 1
  }

  const failBelow = parseFailBelow(opts.failBelow)
  if (failBelow.error !== undefined) {
    io.stderr.write(
      `design-delta verify: invalid --fail-below "${failBelow.error}" — must be an integer from 0 to 100\n`,
    )
    return 1
  }
  if (opts.staged && failBelow.value !== null) {
    io.stderr.write(
      "design-delta verify: --fail-below is not supported with --staged — the health score's pillars are not consistently scoped to the staged change (Token Health's denominator and Consistency's lint pass are always project-wide), so a staged score would not mean what --fail-below claims it means. Run --fail-below without --staged.\n",
    )
    return 1
  }

  const { config, root, error } = resolveRunConfig(globalOpts.config)
  if (error) {
    io.stderr.write(`design-delta verify: ${error}\n`)
    return 1
  }

  const { contractsDir } = resolvePaths(config)

  // --- 1. contracts must validate -------------------------------------
  const contracts = loadContracts(config, { root })
  const contractsOk = contracts.diagnostics.length === 0

  // --- 2. every contract↔code surface ----------------------------------
  // Reuse `audit` wholesale rather than re-composing four checks here: a
  // second assembly would drift from the first the moment a surface is added,
  // and then the gate and the report would disagree about what was checked.
  const captured = sink()
  await runAudit(opts.staged ? ["--json", "--staged"] : ["--json"], {
    io: { stdout: captured.stream, stderr: io.stderr },
    globalOpts,
    bus,
  })

  let audit = { findings: [], diagnostics: [] }
  try {
    audit = JSON.parse(captured.writes.join(""))
  } catch {
    io.stderr.write(
      "design-delta verify: could not read the audit result — treating the run as failed.\n",
    )
    return 1
  }

  const findings = sortFindings(audit.findings)
  // `exempted` is the audit's own count, which its `--json` always carries:
  // an exempted finding never reaches `audit.findings`, so counting
  // severities cannot see it.
  const counts = {
    ...countBySeverity(findings),
    exempted: audit.counts.exempted,
  }

  // Severities `--fail-on <severity>` gates on: that severity and everything
  // worse than it (SEVERITIES is worst-first, so this is a prefix). "none"
  // gates on nothing — only an invalid contract can still fail the run.
  const gatingSeverities =
    failOn === "none"
      ? []
      : SEVERITIES.filter(s => SEVERITY_RANK[s] >= SEVERITY_RANK[failOn])
  const gatingFindings = findings.filter(f =>
    gatingSeverities.includes(f.severity),
  )
  const reportedSeverities = SEVERITIES.filter(
    s => !gatingSeverities.includes(s),
  )

  // --- 3. health score, when --fail-below asks for one -------------------
  // Skipped entirely under --staged: the score's pillars mix a staged-scoped
  // numerator with project-wide denominators (Token Health, Consistency),
  // so a "staged score" would be a number, not a measurement — the same
  // reasoning `--fail-below` + `--staged` already refuses above.
  const health = opts.staged
    ? { total: null, pillars: null, reason: STAGED_NO_SCORE }
    : await gatherHealthScore(audit, { io, globalOpts, bus })
  const healthScore = health.total
  const belowScoreGate =
    failBelow.value !== null &&
    (healthScore === null || healthScore < failBelow.value)
  const unchecked = uncheckedSurfaces(
    {
      contracts: contracts.contracts,
      diagnostics: contracts.diagnostics,
    },
    audit,
    contractsDir,
    opts.staged,
  )
  // An edit since the last `observe` is expected between two runs of it, so it
  // is said and left out of the score; only its `review` rendered-unchecked
  // findings can fail the run, under `--fail-on review`.
  const outOfDate = audit.skipped?.renderedOutOfDate ?? null
  const uncheckedGates = unchecked.length > 0 && !opts.allowSkipped
  const failed =
    !contractsOk ||
    gatingFindings.length > 0 ||
    belowScoreGate ||
    uncheckedGates

  if (opts.json) {
    io.stdout.write(
      `${JSON.stringify(
        {
          ok: !failed,
          failOn,
          failBelow: failBelow.value,
          allowSkipped: opts.allowSkipped === true,
          unchecked,
          renderedOutOfDate: outOfDate,
          contracts: {
            ok: contractsOk,
            checked: contracts.contracts.length,
            diagnostics: contracts.diagnostics,
          },
          // `gating` names what failed the run, so a caller such as the
          // `dock` hook can tell one finding from another (#148), less the
          // advice a message ends with, carried as `data.advice` (#283).
          findings: {
            counts,
            total: findings.length,
            gating: gatingFindings.map(
              ({ ruleId, severity, side, entity, message, data }) => ({
                ruleId,
                severity,
                side,
                entity,
                message,
                ...(data?.advice ? { data: { advice: data.advice } } : {}),
              }),
            ),
          },
          healthScore,
          healthScorePillars: health.pillars,
          healthScoreReason: health.reason,
          // Reported, never gating — see the module docblock.
          diagnostics: audit.diagnostics,
        },
        null,
        2,
      )}\n`,
    )
    return failed ? 1 : 0
  }

  const lines = []
  lines.push(
    contractsOk
      ? `OK    ${contracts.contracts.length} contract(s) valid`
      : `FAIL  ${contracts.diagnostics.length} contract diagnostic(s) under ${contractsDir}`,
  )
  for (const diagnostic of contracts.diagnostics) {
    lines.push(`        ${diagnostic.file} ${diagnostic.message}`)
  }
  for (const { surface, reason } of unchecked)
    lines.push(
      `${uncheckedGates ? "FAIL" : "SKIP"}  ${surface} not checked: ${reason}`,
    )
  if (unchecked.length > 0 && !uncheckedGates)
    lines.push(
      "      (--allow-skipped — a skipped surface does not fail the gate)",
    )

  if (outOfDate) lines.push(`OLD   rendered pages not scored: ${outOfDate}`)

  lines.push(
    gatingFindings.length > 0
      ? `FAIL  ${gatingFindings.length} finding(s) at "${failOn}" severity or above`
      : failOn === "none"
        ? "OK    findings never fail the gate (--fail-on none)"
        : `OK    no findings at "${failOn}" severity or above`,
  )
  for (const finding of gatingFindings) {
    lines.push(`        ${finding.ruleId}  ${finding.entity}`)
  }

  const reportedParts = reportedSeverities
    .filter(s => counts[s] > 0)
    .map(s => `${counts[s]} ${s}`)
  if (reportedParts.length > 0) {
    lines.push(`      (${reportedParts.join(", ")} — reported, not gating)`)
  }
  const skipped = audit.diagnostics.length
  if (skipped > 0) {
    lines.push(
      `      (${skipped} diagnostic(s) — reported; only a skipped surface above fails the gate)`,
    )
  }

  if (opts.staged) {
    lines.push(`      health score: ${STAGED_NO_SCORE}`)
  } else {
    lines.push(
      `      ${renderHealthScoreLine(health).replace("Health", "health")}`,
    )
    if (failBelow.value !== null) {
      lines.push(
        healthScore === null
          ? `FAIL  no health score to compare with --fail-below ${failBelow.value}`
          : belowScoreGate
            ? `FAIL  health score ${healthScore} below --fail-below ${failBelow.value}`
            : `OK    health score ${healthScore} meets --fail-below ${failBelow.value}`,
      )
    }
  }

  lines.push("")
  lines.push(failed ? "verify FAILED" : "verify passed")
  io.stdout.write(`${lines.join("\n")}\n`)

  return failed ? 1 : 0
}
