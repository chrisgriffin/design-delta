#!/usr/bin/env node
/**
 * verify-summary.mjs — the GitHub Action's verify step, after `verify --json`
 * has run (#154).
 *
 *   node verify-summary.mjs <verify.json> <verify's exit status>
 *
 * Reads the `verify --json` payload (docs/cli.md § verify) and writes the
 * finding counts and the health score to `$GITHUB_OUTPUT`, a verdict block to
 * `$GITHUB_STEP_SUMMARY`, and the same block to the log. Exits with verify's
 * own status, so the gate is unchanged; a payload it cannot read fails the
 * step even when the status was 0.
 *
 * Runs from `$GITHUB_ACTION_PATH`, the action's own checkout, where nothing
 * is installed: it imports Node builtins and `src/cli/flags.mjs`, which
 * imports only builtins, and nothing else.
 */

import { appendFileSync, readFileSync } from "fs"

import { isMain } from "../../src/cli/flags.mjs"

/** The action's outputs, in the order they are written. */
export const OUTPUTS = [
  "error-count",
  "warn-count",
  "review-count",
  "exempted-count",
  "finding-count",
  "health-score",
]

// The gating findings the summary lists before it says how many it left out.
const LISTED = 50

/** The verify payload in `text`, or null when it is not one. */
export function readResult(text) {
  try {
    const result = JSON.parse(text)
    return result?.findings?.counts ? result : null
  } catch {
    return null
  }
}

/** Each output's value; an absent health score is empty, never 0. */
export function outputsFor(result) {
  const { counts, total } = result.findings
  return {
    "error-count": counts.error,
    "warn-count": counts.warn,
    "review-count": counts.review,
    "exempted-count": counts.exempted,
    "finding-count": total,
    "health-score": result.healthScore ?? "",
  }
}

// One line of Markdown: a multi-line message folds onto it.
const flat = value => String(value).replace(/\s+/g, " ").trim()

/** The job summary, as Markdown. */
export function summaryFor(result, status) {
  const { counts, gating } = result.findings
  const score =
    result.healthScore === null ? "none" : `${result.healthScore}/100`
  const lines = [
    `### design-delta verify: ${status === 0 ? "passed" : "failed"}`,
    "",
    "| Errors | Warnings | Review | Exempted | Health score |",
    "| --- | --- | --- | --- | --- |",
    `| ${counts.error} | ${counts.warn} | ${counts.review} | ${counts.exempted} | ${score} |`,
  ]
  const section = (title, items) => {
    if (items.length === 0) return
    lines.push("", `**${title}**`, "", ...items)
  }
  section(
    "Contract diagnostics",
    result.contracts.diagnostics.map(d => `- \`${d.file}\` ${flat(d.message)}`),
  )
  section(
    result.allowSkipped
      ? "Not checked (allowed by `--allow-skipped`)"
      : "Not checked",
    result.unchecked.map(u => `- ${u.surface}: ${flat(u.reason)}`),
  )
  const listed = gating
    .slice(0, LISTED)
    .map(f => `- \`${f.ruleId}\` \`${f.entity}\`: ${flat(f.message)}`)
  if (gating.length > LISTED)
    listed.push(`- and ${gating.length - LISTED} more`)
  section(
    `Findings that fail the gate at \`${result.failOn}\` (${gating.length})`,
    listed,
  )
  return `${lines.join("\n")}\n`
}

/** The step: returns its exit code. */
export function main({
  argv = process.argv.slice(2),
  env = process.env,
  log = line => process.stdout.write(`${line}\n`),
} = {}) {
  const [resultPath, statusText] = argv
  const parsed = Number.parseInt(statusText, 10)
  const status = Number.isNaN(parsed) ? 1 : parsed
  let text = ""
  try {
    text = readFileSync(resultPath, "utf8")
  } catch {
    // No file: verify died before writing one, and its status says so.
  }
  const result = readResult(text)
  const append = (file, body) => {
    if (file) appendFileSync(file, body)
  }

  if (!result) {
    const note =
      "### design-delta verify: failed\n\n`verify --json` printed no result; its error is in the step log.\n"
    append(env.GITHUB_STEP_SUMMARY, note)
    log(note)
    return status || 1
  }

  const outputs = outputsFor(result)
  append(
    env.GITHUB_OUTPUT,
    OUTPUTS.map(name => `${name}=${outputs[name]}\n`).join(""),
  )
  const summary = summaryFor(result, status)
  append(env.GITHUB_STEP_SUMMARY, summary)
  log(summary)
  return status
}

if (isMain(import.meta.url)) process.exit(main())
