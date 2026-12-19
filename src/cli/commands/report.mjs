/**
 * report.mjs — export a run's findings as ARTIFACTS (issue #179).
 *
 * `audit` answers "what is drifting right now?" on a terminal. `report`
 * answers the same question in a form you can keep: a file to commit, attach
 * to a PR, or hand to someone who was not at the terminal. It runs the same
 * checks and renders them more than one way.
 *
 * WHY IT RUNS `audit` RATHER THAN RE-COMPOSING THE CHECKS. `verify` already
 * established this and its reasoning applies unchanged: a second assembly
 * would drift from the first the moment a surface is added, and then the
 * report and the audit would disagree about what was checked — which is a
 * worse failure for a tool whose entire product is agreement.
 *
 * ADDING AN ARTIFACT TYPE is one entry in `FORMATS` plus a pure renderer in
 * `core/report.mjs`. The table is the extension point, deliberately: every
 * format shares one findings payload, one ordering, and one severity
 * vocabulary, so a second artifact cannot quietly grow its own idea of what
 * the run found. Markdown and terminal are the two that exist; the shape is
 * built for more.
 *
 * DETERMINISM. The renderers are pure and take a pre-formatted timestamp;
 * this layer owns the clock and the filesystem. Same run, same inputs, same
 * bytes — except the one line that says when it ran, which `--no-timestamp`
 * removes for byte-comparison in CI.
 */

import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs"
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path"

import {
  resolvePaths,
  resolveReport,
  resolveRunConfig,
} from "../../core/config.mjs"
import {
  renderFindingsHuman,
  renderFindingsMarkdown,
  renderFindingsPrComment,
  renderFindingsSarif,
  renderDecisionsHuman,
  renderHealthScoreLine,
  renderSeveritySummary,
} from "../../core/report.mjs"
import { loadContracts } from "../../spec/contracts.mjs"
import { censusTokens } from "../../sources/code.mjs"
import { parseFlags } from "../flags.mjs"
import { buildFullRuleRegistry } from "../rule-registry.mjs"
import { runAudit } from "./audit.mjs"
import { runLint } from "./lint.mjs"
import { gatherHealthScore, sink } from "../gather-health-score.mjs"

/** @public read by a dynamic import in __tests__/skills.test.js */
export const FLAG_SPEC = {
  boolean: [
    "--components",
    "--tokens",
    "--styles",
    "--anatomy",
    "--code-only",
    "--no-timestamp",
  ],
  value: ["--format", "--out"],
}

/**
 * Every artifact this command can emit.
 *
 * `terminal` is the one that writes to stdout instead of a file — it has no
 * `file` entry, which is how the writer below tells them apart, rather than
 * special-casing the name.
 */
const FORMATS = {
  terminal: {
    render: (result, ctx) => {
      const decisions = renderDecisionsHuman(result.decided)
      return [
        renderHealthScoreLine(ctx.healthScore, ctx.healthScorePillars),
        renderSeveritySummary(result.findings),
        "",
        renderFindingsHuman(result.findings, {
          noneMessage: "No findings.",
        }),
        ...(decisions ? ["", decisions] : []),
      ]
        .filter(line => line !== null)
        .join("\n")
    },
  },
  md: {
    file: "drift-report.md",
    render: (result, ctx) => renderFindingsMarkdown(result, ctx),
  },
  sarif: {
    file: "drift-report.sarif",
    // `ctx.sarif` is gathered only when this format is asked for (below):
    // the audit's and lint's findings, every rule's description, and the
    // file each contract and token lives in.
    render: (_result, ctx) =>
      renderFindingsSarif(ctx.sarif.findings, {
        ruleDescriptions: ctx.sarif.ruleDescriptions,
        locations: ctx.sarif.locations,
      }),
  },
  "pr-comment": {
    file: "drift-report-pr-comment.md",
    render: (result, ctx) => renderFindingsPrComment(result, ctx),
  },
}

const DEFAULT_FORMATS = ["md", "terminal"]

function formatTimestamp(timeZone) {
  // The ONE piece of nondeterminism in this command, isolated here so the
  // renderers stay pure and `--no-timestamp` can remove it entirely.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    dateStyle: "short",
    timeStyle: "short",
    hour12: false,
  }).format(new Date())
}

// `lint`'s findings, from the command itself, so `report` and `lint` cannot
// disagree about what the lint surface found. `lint` fails only on what
// `audit` has already refused above (an unreadable config, an unknown rule
// id), so by here it always writes its JSON payload.
async function runLintForReport({ io, globalOpts, bus }) {
  const captured = sink()
  await runLint(["--json"], {
    io: { stdout: captured.stream, stderr: io.stderr },
    globalOpts,
    bus,
  })
  return JSON.parse(captured.writes.join(""))
}

function ruleDescriptions() {
  const registry = buildFullRuleRegistry()
  return Object.fromEntries(
    registry.ids().map(id => [id, registry.get(id).description]),
  )
}

// A path relative to the project root, in `/` form. The SARIF renderer
// prefixes it with `base` (below) to make it repository-relative.
function rootRelative(root, path) {
  return relative(root, resolve(root, path)).split(sep).join("/")
}

// The repository a project root sits in: the nearest directory at or above
// it holding `.git` (a directory, or a worktree's file). `undefined` outside
// one.
function repositoryRoot(root) {
  let dir = resolve(root)
  for (;;) {
    if (existsSync(join(dir, ".git"))) return dir
    const parent = dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
}

// A finding with its `data.file` and `data.path` made project-relative, as
// every `locations` path is: `lint` carries the tokens file as the config
// spells it (`./tokens.json`, or absolute), and the SARIF renderer prefixes
// each with the repository base.
function withRootRelativeFiles(finding, root) {
  // Spread, never read through: a finding may carry no `data` at all.
  const data = { ...finding.data }
  for (const key of ["file", "path"])
    if (typeof data[key] === "string" && data[key] !== "")
      data[key] = rootRelative(root, data[key])
  return { ...finding, data }
}

// Whether a lint finding belongs to the scope the run was narrowed to, by the
// surface its side reads, as `audit` narrows its own: a token lint (side
// `code`) to `--tokens`, a contract lint (side `spec`) to `--components`, a
// design-name lint (side `design`) to `--tokens` for a variable and
// `--components` for a component, and never under `--code-only`, which
// consults no design side.
function lintInScope(finding, opts) {
  const narrowed = ["components", "tokens", "styles", "anatomy"].some(
    key => opts[key] === true,
  )
  const inScope = surface => !narrowed || opts[surface] === true
  if (finding.side === "spec") return inScope("components")
  if (finding.side === "design")
    return (
      opts.codeOnly !== true &&
      inScope(finding.data?.kind === "variable" ? "tokens" : "components")
    )
  return inScope("tokens")
}

/**
 * Where each contract and token lives, for the SARIF renderer: a contract's
 * code path (its own file when it declares none), and, when `paths.tokensFile`
 * is a directory, the file each token is authored in. A single tokens file
 * needs no census: every token lives in it.
 *
 * Each path is relative to the project root, and `base` is that root's path
 * from the repository root: code scanning resolves a uri against the
 * repository checkout, so a project in a subfolder (`config-path:
 * packages/ds/design-delta.json`) needs its folder in front of every uri.
 * Outside a repository the project root is the only base there is.
 */
async function sarifLocations(config, root, bus) {
  const contracts = {}
  for (const entry of loadContracts(config, { root }).contracts)
    contracts[entry.id] = rootRelative(
      root,
      entry.contract.sources?.code?.path ?? entry.file,
    )

  const { tokensFile } = resolvePaths(config)
  const tokensAbs = resolve(root, tokensFile)
  const tokens = {}
  const isDirectory = existsSync(tokensAbs) && statSync(tokensAbs).isDirectory()
  if (isDirectory) {
    // A directory the census cannot read has no `sources`; its findings
    // fall back to their entity, since a directory is never a uri.
    const census = await censusTokens(config, { root, onProgress: bus })
    for (const [id, file] of Object.entries(census.sources ?? {}))
      tokens[id] = rootRelative(root, file)
  }

  const repo = repositoryRoot(root)
  const base = repo === undefined ? "" : rootRelative(repo, root)

  return {
    contracts,
    tokens,
    ...(isDirectory ? {} : { tokensFile: rootRelative(root, tokensFile) }),
    base,
  }
}

export async function runReport(cmdArgv, ctx) {
  const { io, globalOpts = {}, bus } = ctx
  const { opts, errors } = parseFlags(cmdArgv, FLAG_SPEC)

  if (errors.length > 0) {
    for (const error of errors)
      io.stderr.write(`design-delta report: ${error}\n`)
    return 1
  }

  const requested = opts.format
    ? String(opts.format)
        .split(",")
        .map(name => name.trim())
        .filter(Boolean)
    : DEFAULT_FORMATS

  const unknown = requested.filter(name => !FORMATS[name])
  if (unknown.length > 0) {
    io.stderr.write(
      `design-delta report: unknown format(s) ${unknown.join(", ")} — known: ${Object.keys(FORMATS).join(", ")}\n`,
    )
    return 1
  }

  const { config, root, error } = resolveRunConfig(globalOpts.config)
  if (error) {
    io.stderr.write(`design-delta report: ${error}\n`)
    return 1
  }

  // Run the audit for its payload.
  // Scope flags pass straight through under their ORIGINAL spelling: this
  // command re-invokes `audit`'s own parser, which expects the dashed form.
  const SCOPE_FLAGS = {
    components: "--components",
    tokens: "--tokens",
    styles: "--styles",
    anatomy: "--anatomy",
    codeOnly: "--code-only",
  }
  const passthrough = [
    "--json",
    ...Object.entries(SCOPE_FLAGS)
      .filter(([key]) => opts[key] === true)
      .map(([, flag]) => flag),
  ]
  const captured = sink()
  const auditCode = await runAudit(passthrough, {
    io: { stdout: captured.stream, stderr: io.stderr },
    globalOpts,
    bus,
  })

  let result
  try {
    result = JSON.parse(captured.writes.join(""))
  } catch {
    io.stderr.write(
      "design-delta report: the audit produced no readable result\n",
    )
    return auditCode
  }

  const { reportDir } = resolvePaths(config)
  const reportConfig = resolveReport(config)
  // Health score (issue #219) — same computation `verify` uses, over the SAME
  // audit result this command already ran above, so the score `report`
  // renders and the one `verify` gates on can never disagree about what was
  // scored. `report` has no `--json` flag of its own (see the module
  // docblock in docs/cli.md), so this surfaces in the rendered artifacts
  // instead of a raw payload.
  //
  // Skipped entirely when a scope flag narrowed the run: a pillar whose
  // surface never ran reads its zero-denominator as "nothing to grade" and
  // awards full marks (`core/health-score.mjs`'s `pillarScore`), so
  // `report --components` would otherwise print a score with Token
  // Health/Consistency both maxed out regardless of actual token drift —
  // the same "a numerator over a denominator that wasn't scoped the same
  // way is not a measurement" reasoning `verify --staged` already applies.
  const narrowedScope = ["components", "tokens", "styles", "anatomy"].some(
    key => opts[key] === true,
  )
  const health = narrowedScope
    ? { total: null, pillars: null }
    : await gatherHealthScore(result, { io, globalOpts, bus })
  const renderCtx = {
    actions: reportConfig.actions,
    healthScore: health.total,
    healthScorePillars: health.pillars,
    ...(opts.noTimestamp
      ? {}
      : { generatedAt: formatTimestamp(reportConfig.timeZone || "UTC") }),
  }

  if (requested.includes("sarif")) {
    // `lint` runs token, contract and design-name checks in one command, so
    // its findings are narrowed per finding (`lintInScope`), as `audit`
    // narrows its surfaces.
    const lint = await runLintForReport({ io, globalOpts, bus })
    renderCtx.sarif = {
      findings: [
        ...result.findings,
        ...lint.findings.filter(finding => lintInScope(finding, opts)),
      ].map(finding => withRootRelativeFiles(finding, root)),
      ruleDescriptions: ruleDescriptions(),
      locations: await sarifLocations(config, root, bus),
    }
  }

  const written = []

  for (const name of requested) {
    const format = FORMATS[name]
    const body = format.render(result, renderCtx)

    if (!format.file) {
      io.stdout.write(`${body}\n`)
      continue
    }

    const target = opts.out ? String(opts.out) : join(reportDir, format.file)
    // `--out` is typed on the command line, so it resolves against the
    // working directory; `paths.reportDir` against the config's folder.
    const absolute = isAbsolute(target)
      ? target
      : join(opts.out ? process.cwd() : root, target)
    try {
      mkdirSync(dirname(absolute), { recursive: true })
      writeFileSync(absolute, `${body}\n`)
      written.push(target)
    } catch (err) {
      io.stderr.write(
        `design-delta report: could not write ${target}: ${err.message}\n`,
      )
      return 1
    }
  }

  // Say where the artifacts went, on stderr so stdout stays exactly the
  // rendered report for anything piping it.
  for (const path of written) io.stderr.write(`wrote ${path}\n`)

  return 0
}
