/**
 * mcp-server.mjs — the read-only MCP surface over a project's contracts,
 * tokens, coverage and findings (issues #367, #512, #513).
 * `createMcpServer({config, root, packageVersion, globalOpts})` returns a
 * `handle(message)` that turns one JSON-RPC request into one response object
 * (or `null` for a notification). No streams, no clock — `commands/mcp.mjs`
 * owns stdio. Every tool re-reads the project from disk on each call
 * (2026-08-29: in-package, live read, local/development only), so there is no
 * snapshot to go stale: the contract and token tools through the loaders
 * `audit` uses, and `get_coverage`, `get_findings`, `get_impact`,
 * `get_movers` and `query_raw_values` by running the matching command
 * in-process with `--json` — so they read the working directory the way
 * every command does, and cannot disagree with what that command prints.
 *
 * Read-only by CONSTRUCTION: no tool writes, and the module imports nothing
 * that can. The audit path's "never edits, never files, never triages"
 * posture extends here without an exception to enforce.
 *
 * Protocol: MCP over JSON-RPC 2.0 (`initialize`, `tools/list`,
 * `tools/call`, `ping`). Implemented directly — three methods and a
 * handshake do not justify a runtime dependency (CLAUDE.md: few runtime
 * deps), and a hand-rolled server has no hidden write path.
 *
 * ONE VERSION, STATED (issue #367 item 4): every tool result carries
 * `version` — the package version and the contract-schema version it
 * reflects. A call that names a different `version` fails and says so,
 * rather than quietly answering from what the server has.
 *
 * "SAY WHEN NOTHING FITS" (item 3): the two search tools return
 * `matches: []` with `nothingFits: true` and a reason, never the closest
 * thing. Matching is deterministic word overlap on folded text — a stable
 * ranking, not relevance magic; two people asking the same question get the
 * same answer.
 */

import { existsSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

import {
  DEFAULT_CONFIG_PATH,
  resolveConfig,
  resolveConventions,
  resolveRunConfig,
} from "../core/config.mjs"
import { compareEntities, SEVERITIES, SURFACES } from "../core/findings.mjs"
import { resolveRuleConfig } from "../core/rules.mjs"
import { CONTRACT_SCHEMA_VERSION, loadContracts } from "../spec/contracts.mjs"
import { censusTokens } from "../sources/code.mjs"
import { loadProvider } from "../providers/index.mjs"
import { runAudit } from "./commands/audit.mjs"
import { runImpact } from "./commands/impact.mjs"
import { runLint } from "./commands/lint.mjs"
import { computeMap } from "./commands/map.mjs"
import { runMovers } from "./commands/movers.mjs"
import { runQuery } from "./commands/query.mjs"
import { sink } from "./gather-health-score.mjs"
import { buildFullRuleRegistry } from "./rule-registry.mjs"

const PROTOCOL_VERSION = "2024-11-05"

// JSON-RPC error codes this server uses.
const INVALID_REQUEST = -32600
const METHOD_NOT_FOUND = -32601
const INVALID_PARAMS = -32602

// Every tool that answers with a list pages it (issue #140): an unpaged
// answer on a large project ran past a megabyte. `get_contract` answers with
// one contract, so it is the one tool that takes no page. `limit` defaults to DEFAULT_LIMIT and
// never exceeds MAX_LIMIT; `cursor` is the `nextCursor` of the page before.
const DEFAULT_LIMIT = 100
const MAX_LIMIT = 1000
const PAGE_PROPERTIES = {
  limit: { type: "integer", minimum: 1, maximum: MAX_LIMIT },
  cursor: { type: "string" },
}

/**
 * Read `limit` and `cursor` from a call's arguments. Returns `{error}` for a
 * value that is not a page, else `{offset, limit}`.
 */
function pageArgs({ limit, cursor }) {
  if (
    limit !== undefined &&
    !(Number.isInteger(limit) && limit >= 1 && limit <= MAX_LIMIT)
  )
    return {
      error: `\`limit\` must be an integer from 1 to ${MAX_LIMIT}`,
    }
  if (cursor !== undefined && !/^(0|[1-9][0-9]*)$/.test(String(cursor)))
    return {
      error: `\`cursor\` must be the \`nextCursor\` of an earlier page`,
    }
  return {
    offset: cursor === undefined ? 0 : Number(cursor),
    limit: limit ?? DEFAULT_LIMIT,
  }
}

/** One page of `items`: the slice, the total, and where the next page starts. */
function paged(key, items, { offset, limit }) {
  const end = offset + limit
  return {
    [key]: items.slice(offset, end),
    total: items.length,
    limit,
    ...(end < items.length ? { nextCursor: String(end) } : {}),
  }
}

/**
 * The config a call answers from (issue #140): read from disk on every call,
 * so an edit mid-session reaches every tool at once. No config file is an
 * error naming the file looked for, never an empty project served as one.
 */
function resolveMcpConfig(configPath) {
  const path = configPath ?? DEFAULT_CONFIG_PATH
  if (!existsSync(path)) return { error: `no config at ${resolve(path)}` }
  return resolveRunConfig(path)
}

const STOPWORDS = new Set(
  "a an and are as at be by for from how i in is it my of on or that the this to use used using want what when which with".split(
    " ",
  ),
)

// Exported for testing: the camelCase split has to run BEFORE lowercasing
// (`bodyMono` → `body mono`), or it can never fire.
export function words(text) {
  return new Set(
    String(text || "")
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(word => word.length >= 3 && !STOPWORDS.has(word)),
  )
}

// Deterministic overlap score: how many of the query's words appear in the
// candidate's text. Ties break on entity order, never on insertion order.
function rank(query, candidates) {
  const wanted = words(query)
  if (wanted.size === 0) return { wanted, ranked: [] }
  const scored = candidates
    .map(candidate => {
      const have = words(candidate.text)
      const hits = [...wanted].filter(word => have.has(word))
      return { ...candidate, score: hits.length, hits }
    })
    .filter(candidate => candidate.score > 0)
    .sort((a, b) => b.score - a.score || compareEntities(a.entity, b.entity))
  return { wanted, ranked: scored }
}

const COVERAGE_GAPS = ["contract", "binding-file", "design-source"]

export const TOOLS = [
  {
    name: "list_components",
    description:
      "Every contracted component, with enough to choose between them: id, title, description, status, and intent (when authored), plus every contract that fails to load under `invalidContracts`, with its file and diagnostics. Read live from the project's contracts. Paged by `limit` and `cursor`.",
    inputSchema: {
      type: "object",
      properties: { ...PAGE_PROPERTIES },
      additionalProperties: true,
    },
  },
  {
    name: "get_contract",
    description:
      "One component's full contract by id — props, anatomy, token bindings, intent. A contract that fails to load is an error carrying its file and diagnostics; no contract with that id fails plainly.",
    inputSchema: {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
      additionalProperties: true,
    },
  },
  {
    name: "find_component",
    description:
      "Find components from a plain description of what you are building. Deterministic word overlap over id, title, description and intent; says clearly when nothing fits rather than returning the closest thing. Paged by `limit` and `cursor`.",
    inputSchema: {
      type: "object",
      required: ["description"],
      properties: { description: { type: "string" }, ...PAGE_PROPERTIES },
      additionalProperties: true,
    },
  },
  {
    name: "list_tokens",
    description:
      "The project's design tokens (DTCG), optionally under an id prefix such as `system.color`: id, $type, resolved CSS value, alias target. Paged by `limit` and `cursor`.",
    inputSchema: {
      type: "object",
      properties: { prefix: { type: "string" }, ...PAGE_PROPERTIES },
      additionalProperties: true,
    },
  },
  {
    name: "find_token",
    description:
      "Which token applies to a use, from a plain description (`background of a primary button`, `spacing between list items`). Deterministic word overlap over token ids; says clearly when nothing fits. Paged by `limit` and `cursor`.",
    inputSchema: {
      type: "object",
      required: ["use"],
      properties: { use: { type: "string" }, ...PAGE_PROPERTIES },
      additionalProperties: true,
    },
  },
  {
    name: "get_coverage",
    description:
      "Coverage counts and one row per component: whether it has a contract, is a draft, declares a design source, and whether its design-to-code binding file is present, missing, stale or not applicable. Read from the same audit `map` runs; a count is null when the check behind it did not run, never 0. `missing` narrows the rows to one gap. The rows are paged by `limit` and `cursor`.",
    inputSchema: {
      type: "object",
      properties: {
        missing: {
          type: "string",
          enum: COVERAGE_GAPS,
        },
        ...PAGE_PROPERTIES,
      },
      additionalProperties: true,
    },
  },
  {
    name: "get_findings",
    description:
      "The drift findings `audit` and `lint` report, filtered by exact `entity`, `ruleId`, `severity` or `surface`. An unknown rule id, severity or surface is an error naming the valid ones, never an empty list. Exempted findings matching the same filter come back under `decided`, each with its `decision` (kind, reason, issue); they are not counted in `count`. `findings` and `decided` are paged together by `limit` and `cursor`.",
    inputSchema: {
      type: "object",
      properties: {
        entity: { type: "string" },
        ruleId: { type: "string" },
        severity: { type: "string", enum: SEVERITIES },
        surface: { type: "string", enum: SURFACES },
        ...PAGE_PROPERTIES,
      },
      additionalProperties: true,
    },
  },
  {
    name: "get_impact",
    description:
      "Blast radius before a change, as `design-delta impact` reports it: every file and line that references a component (PascalCase name) or a token (dotted id). `usedBy` is paged by `limit` and `cursor`.",
    inputSchema: {
      type: "object",
      required: ["entity"],
      properties: { entity: { type: "string" }, ...PAGE_PROPERTIES },
      additionalProperties: true,
    },
  },
  {
    name: "get_movers",
    description:
      "Contracted components whose code, contract or design hash changed since the last `snapshot`, as `design-delta movers` reports them — where new drift is most likely. `moved` is paged by `limit` and `cursor`.",
    inputSchema: {
      type: "object",
      properties: { ...PAGE_PROPERTIES },
      additionalProperties: true,
    },
  },
  {
    name: "query_raw_values",
    description:
      "Every literal CSS declaration in the scanned stylesheets, and whether a token carries that exact value, as `design-delta query raw-values` reports it — the candidates to replace with a token. Paged by `limit` and `cursor`.",
    inputSchema: {
      type: "object",
      properties: { ...PAGE_PROPERTIES },
      additionalProperties: true,
    },
  },
  {
    name: "list_rules",
    description:
      "Every rule the engine can report, optionally under one `surface`: id, surface, description, default severity, and the severity this project's config resolves it to. Paged by `limit` and `cursor`.",
    inputSchema: {
      type: "object",
      properties: {
        surface: { type: "string", enum: SURFACES },
        ...PAGE_PROPERTIES,
      },
      additionalProperties: true,
    },
  },
]

/**
 * @param {object} options
 * @param {object} [options.config] a fixed (raw) config to answer from, with
 *   `root`. Omitted — as `design-delta mcp` omits it — the config is resolved
 *   from `globalOpts.config` (or `design-delta.json`) on every call.
 * @param {string} [options.root] the project root every path resolves against
 * @param {string} options.packageVersion this package's version
 * @param {object} [options.globalOpts] the run's global flags — `--config`
 *   reaches the commands the delegating tools run, and the per-call config
 * @returns {{handle: (message: object) => Promise<object|null>, version: object}}
 */
export function createMcpServer({
  config: fixedConfig,
  root: fixedRoot,
  packageVersion,
  globalOpts = {},
}) {
  const loadConfig =
    fixedConfig === undefined
      ? () => resolveMcpConfig(globalOpts.config)
      : () => ({ config: fixedConfig, root: fixedRoot })

  const version = {
    package: packageVersion,
    contractSchema: CONTRACT_SCHEMA_VERSION,
  }

  function versionMismatch(args) {
    const asked = args?.version
    if (asked === undefined) return null
    const same =
      asked &&
      typeof asked === "object" &&
      (asked.package === undefined || asked.package === version.package) &&
      (asked.contractSchema === undefined ||
        asked.contractSchema === version.contractSchema)
    if (same || asked === version.package) return null
    return `this server reflects package ${version.package} / contract schema v${version.contractSchema}; a request for ${JSON.stringify(asked)} cannot be answered from it`
  }

  // Every contract that failed to load, one entry per file with all of its
  // diagnostics (issue #140): an invalid contract is reported as invalid,
  // never as missing. The id comes from a diagnostic that names it, else
  // from the file's own `id` when the JSON parses at all.
  function invalidContracts(diagnostics, root) {
    const byFile = new Map()
    for (const diagnostic of diagnostics) {
      // Every `loadContracts` diagnostic names its file.
      const file = diagnostic.file
      if (!byFile.has(file)) byFile.set(file, [])
      byFile.get(file).push(diagnostic)
    }
    return [...byFile].map(([file, list]) => {
      let id = list.find(d => typeof d.contractId === "string")?.contractId
      if (id === undefined && file) {
        try {
          const parsed = JSON.parse(readFileSync(join(root, file), "utf8"))
          if (typeof parsed?.id === "string") id = parsed.id
        } catch {
          // unreadable or not JSON: the diagnostics already say so
        }
      }
      return { file, ...(id !== undefined ? { id } : {}), diagnostics: list }
    })
  }

  // A contract is valid only when its file has no diagnostic. `loadContracts`
  // keeps a file that parsed and passed the schema in `contracts` even when a
  // cross-file check (a duplicate id) then flags it, so every file with a
  // diagnostic is moved out of `contracts`: no tool serves it as valid.
  function contractsNow({ config, root }) {
    const { contracts, diagnostics } = loadContracts(config, { root })
    const invalid = invalidContracts(diagnostics, root)
    const flagged = new Set(invalid.map(entry => entry.file))
    return {
      contracts: contracts
        .filter(entry => !flagged.has(entry.file))
        .sort((a, b) => compareEntities(a.id, b.id)),
      invalid,
    }
  }

  function tokensNow({ config, root }) {
    return censusTokens(config, { root })
  }

  // One existing command, run in-process with `--json` (issue #513): the
  // tool returns what the command prints, so the two cannot disagree. A
  // command that cannot answer exits non-zero and its stderr is the error;
  // stderr from a run that DID answer is a caveat worth passing on.
  async function commandJson(runCommand, argv) {
    const stdout = sink()
    const stderr = sink()
    const code = await runCommand(argv, {
      io: { stdout: stdout.stream, stderr: stderr.stream },
      globalOpts,
    })
    const said = stderr.writes.join("").trim()
    if (code !== 0) return { error: said || `exited ${code}` }
    try {
      return {
        json: JSON.parse(stdout.writes.join("")),
        ...(said ? { notes: said } : {}),
      }
    } catch {
      return { error: said || "the command's output could not be read" }
    }
  }

  const tools = {
    async list_components(args, ctx) {
      const page = pageArgs(args)
      if (page.error) return page
      const { contracts, invalid } = contractsNow(ctx)
      return {
        ...paged(
          "components",
          contracts.map(({ id, contract }) => ({
            id,
            title: contract.title,
            status: contract.status || "published",
            description: contract.description,
            intent: contract.intent,
            props: Object.keys(contract.props || {}).sort(compareEntities),
          })),
          page,
        ),
        invalidContracts: invalid,
      }
    },
    async get_contract({ id }, ctx) {
      if (typeof id !== "string" || id.length === 0)
        return { error: "get_contract needs a non-empty string `id`" }
      const { contracts, invalid } = contractsNow(ctx)
      const entry = contracts.find(candidate => candidate.id === id)
      if (!entry) {
        // Every invalid file claiming this id: one for a broken contract,
        // each owner for a duplicate id.
        const broken = invalid.filter(candidate => candidate.id === id)
        if (broken.length > 0) {
          const diagnostics = broken.flatMap(entry => entry.diagnostics)
          const files = broken.map(entry => entry.file)
          return {
            error: `contract "${id}" is invalid: ${diagnostics.length} diagnostic(s) in ${files.join(", ")}`,
            id,
            file: files[0],
            ...(files.length > 1 ? { files } : {}),
            diagnostics,
          }
        }
        return {
          error: `no contract with id "${id}"`,
          nothingFits: true,
          knownIds: contracts.map(candidate => candidate.id),
          ...(invalid.length > 0
            ? {
                invalidContracts: invalid.map(({ file, id }) => ({ file, id })),
              }
            : {}),
        }
      }
      return { id, file: entry.file, contract: entry.contract }
    },
    async find_component(args, ctx) {
      const { description } = args
      if (typeof description !== "string")
        return { error: "find_component needs a string `description`" }
      const page = pageArgs(args)
      if (page.error) return page
      const { contracts } = contractsNow(ctx)
      const { wanted, ranked } = rank(
        description,
        contracts.map(({ id, contract }) => ({
          entity: id,
          text: [
            id,
            contract.title,
            contract.description,
            contract.intent?.usedFor,
            contract.intent?.misusedAs,
            contract.intent?.useInstead,
          ].join(" "),
          contract,
        })),
      )
      if (ranked.length === 0)
        return {
          matches: [],
          nothingFits: true,
          reason:
            wanted.size === 0
              ? "the description has no searchable words"
              : `no contract mentions any of: ${[...wanted].join(", ")}`,
        }
      return paged(
        "matches",
        ranked.map(({ entity, contract, score, hits }) => ({
          id: entity,
          title: contract.title,
          description: contract.description,
          intent: contract.intent,
          score,
          matched: hits,
        })),
        page,
      )
    },
    async list_tokens(args, ctx) {
      const { prefix } = args
      const page = pageArgs(args)
      if (page.error) return page
      const census = await tokensNow(ctx)
      if (!census.ok)
        return { error: census.diagnostics[0]?.message || "no tokens" }
      const tokens = census.tokens
        .filter(token => !prefix || String(token.id).startsWith(prefix))
        .map(token => ({
          id: token.id,
          $type: token.$type,
          cssValue: token.cssValue,
          aliasOf: token.aliasChain?.[0],
        }))
      return { ...paged("tokens", tokens, page), count: tokens.length }
    },
    async find_token(args, ctx) {
      const { use } = args
      if (typeof use !== "string")
        return { error: "find_token needs a string `use`" }
      const page = pageArgs(args)
      if (page.error) return page
      const census = await tokensNow(ctx)
      if (!census.ok)
        return { error: census.diagnostics[0]?.message || "no tokens" }
      const { wanted, ranked } = rank(
        use,
        census.tokens.map(token => ({
          entity: token.id,
          text: String(token.id).replace(/[./]/g, " "),
          token,
        })),
      )
      if (ranked.length === 0)
        return {
          matches: [],
          nothingFits: true,
          reason:
            wanted.size === 0
              ? "the description has no searchable words"
              : `no token id contains any of: ${[...wanted].join(", ")}`,
        }
      return paged(
        "matches",
        ranked.map(({ entity, token, score, hits }) => ({
          id: entity,
          $type: token.$type,
          cssValue: token.cssValue,
          score,
          matched: hits,
        })),
        page,
      )
    },
    async get_coverage(args, { config }) {
      const { missing } = args
      if (missing !== undefined && !COVERAGE_GAPS.includes(missing))
        return {
          error: `get_coverage \`missing\` must be one of: ${COVERAGE_GAPS.join(", ")}`,
        }
      const page = pageArgs(args)
      if (page.error) return page
      // `map`'s own computation, not a second one (issue #512): audit's
      // stderr is captured so a run that cannot answer says why.
      const stderr = sink()
      const computed = await computeMap({ globalOpts, stderr: stderr.stream })
      if (computed.error)
        return {
          error: [computed.error, ...stderr.writes].join(" ").trim(),
        }
      const { result, findings, skipped, provenance, contracts } = computed
      if (!result.components)
        return {
          counts: null,
          components: null,
          exempted: result.exempted,
          ...(provenance ? { provenance } : {}),
          skipped,
        }

      // The binding-file check runs whenever audit loaded a provider that
      // knows binding files and the project names a binding-file convention
      // (no suffix, no file to expect — and no finding, which must not read
      // as 0), snapshot or not; the design-coverage rules also
      // need the component snapshot, which audit's provenance states as
      // `null` when it was absent or invalid. Each count is null, not clean,
      // when its check did not run.
      const providerRan = provenance?.designComponents !== undefined
      const loaded = providerRan ? await loadProvider(config) : { ok: false }
      const bindingChecked =
        loaded.ok &&
        typeof loaded.provider.bindingPath === "function" &&
        Boolean(resolveConventions(config).codeConnectSuffix)
      const designChecked = providerRan && provenance.designComponents !== null

      const byRule = ruleId =>
        new Set(findings.filter(f => f.ruleId === ruleId).map(f => f.entity))
      const bindingMissing = byRule("components/binding-file-missing")
      const bindingStale = byRule("components/binding-file-stale")
      const bindingUnreliable = byRule(
        "components/binding-file-compare-unreliable",
      )
      const contractOnly = new Set(result.components.contractOnly)

      const rows = [
        ...contracts.map(({ id, contract }) => {
          const designSource = contract?.sources?.design != null
          let bindingFile = null
          if (bindingChecked) {
            // Applicability is the provider's (`bindingPath`) plus the
            // design-source gate its `bindingStatus` applies (issue #448).
            if (bindingMissing.has(id)) bindingFile = "missing"
            else if (bindingStale.has(id)) bindingFile = "stale"
            // The compare hit its declared ceiling (issue #588): reporting
            // this row as `present` would hide the very doubt the finding
            // exists to raise.
            else if (bindingUnreliable.has(id))
              bindingFile = "compare-unreliable"
            else if (
              !designSource ||
              !loaded.provider.bindingPath(contract, config)
            )
              bindingFile = "not-applicable"
            else bindingFile = "present"
          }
          return {
            id,
            file: contract?.sources?.code?.path ?? null,
            contract: true,
            draft: !contract?.sources?.code?.path,
            inCode:
              Boolean(contract?.sources?.code?.path) && !contractOnly.has(id),
            designSource,
            bindingFile,
          }
        }),
        ...result.components.uncontracted.map(file => ({
          id: null,
          file,
          contract: false,
          draft: false,
          inCode: true,
          designSource: false,
          bindingFile: bindingChecked ? "not-applicable" : null,
        })),
        // A contract row always has an id; an uncontracted one, a file.
      ].sort((a, b) => compareEntities(a.id ?? a.file, b.id ?? b.file))

      const counts = {
        componentsInCode: rows.filter(row => row.inCode).length,
        contracted: result.components.contracted,
        uncontracted: result.components.uncontracted.length,
        contractOnly: result.components.contractOnly.length,
        draft: result.components.draft.length,
        bindingFileMissing: bindingChecked ? bindingMissing.size : null,
        bindingFileStale: bindingChecked ? bindingStale.size : null,
        designMissing: designChecked
          ? byRule("coverage/design-missing").size
          : null,
        designOnly: designChecked ? byRule("coverage/design-only").size : null,
      }

      const keep = {
        contract: row => !row.contract,
        "binding-file": row =>
          row.bindingFile === "missing" || row.bindingFile === "stale",
        "design-source": row => row.contract && !row.designSource,
      }[missing]

      return {
        counts,
        ...paged("components", keep ? rows.filter(keep) : rows, page),
        exempted: result.exempted,
        ...(provenance ? { provenance } : {}),
        ...(Object.keys(skipped).length > 0 ? { skipped } : {}),
      }
    },
    async get_findings(args) {
      const { entity, ruleId, severity, surface } = args
      const page = pageArgs(args)
      if (page.error) return page
      const registry = buildFullRuleRegistry()
      if (ruleId !== undefined && !registry.get(ruleId))
        return {
          error: `unknown rule id "${ruleId}"`,
          knownRuleIds: registry.ids(),
        }
      if (severity !== undefined && !SEVERITIES.includes(severity))
        return {
          error: `severity must be one of: ${SEVERITIES.join(", ")}`,
        }
      if (surface !== undefined && !SURFACES.includes(surface))
        return { error: `surface must be one of: ${SURFACES.join(", ")}` }

      // `verify` gates on both, and prints neither's findings — so both are
      // read the way `gatherHealthScore` reads them.
      const audit = await commandJson(runAudit, ["--json"])
      if (audit.error) return { error: audit.error }
      const lint = await commandJson(runLint, ["--json"])
      if (lint.error) return { error: lint.error }

      const matches = finding =>
        (entity === undefined || finding.entity === entity) &&
        (ruleId === undefined || finding.ruleId === ruleId) &&
        (severity === undefined || finding.severity === severity) &&
        (surface === undefined ||
          registry.get(finding.ruleId)?.surface === surface)
      const findings = [
        ...(audit.json.findings || []),
        ...(lint.json.findings || []),
      ].filter(matches)
      // Exempted findings with the decision that covers them — visible, never
      // counted in `count`.
      const decided = [
        ...(audit.json.decided || []),
        ...(lint.json.decided || []),
      ].filter(matches)
      const notes = [audit.notes, lint.notes].filter(Boolean).join("\n")
      // One cursor pages both lists: a page holds findings and decided
      // entries from the same offset, and continues while either has more.
      const findingsPage = paged("findings", findings, page)
      const decidedPage = paged("decided", decided, page)
      const nextCursor = findingsPage.nextCursor ?? decidedPage.nextCursor
      return {
        findings: findingsPage.findings,
        count: findings.length,
        decided: decidedPage.decided,
        decidedTotal: decided.length,
        total: findings.length,
        limit: page.limit,
        ...(nextCursor ? { nextCursor } : {}),
        exempted:
          (audit.json.counts?.exempted ?? 0) +
          (lint.json.counts?.exempted ?? 0),
        ...(audit.json.skipped ? { skipped: audit.json.skipped } : {}),
        ...(notes ? { notes } : {}),
      }
    },
    async get_impact(args) {
      const { entity } = args
      if (typeof entity !== "string" || entity.length === 0)
        return { error: "get_impact needs a non-empty string `entity`" }
      const page = pageArgs(args)
      if (page.error) return page
      const impact = await commandJson(runImpact, [entity, "--json"])
      if (impact.error) return { error: impact.error }
      const { command, usedBy = [], ...result } = impact.json
      return {
        ...result,
        ...paged("usedBy", usedBy, page),
        ...(impact.notes ? { notes: impact.notes } : {}),
      }
    },
    async get_movers(args) {
      const page = pageArgs(args)
      if (page.error) return page
      const movers = await commandJson(runMovers, ["--json"])
      if (movers.error) return { error: movers.error }
      const { command, moved = [], ...result } = movers.json
      return {
        ...result,
        ...paged("moved", moved, page),
        ...(movers.notes ? { notes: movers.notes } : {}),
      }
    },
    async query_raw_values(args) {
      const page = pageArgs(args)
      if (page.error) return page
      const query = await commandJson(runQuery, ["raw-values", "--json"])
      if (query.error) return { error: query.error }
      const { command, subject, literals = [], ...result } = query.json
      return {
        ...result,
        ...paged("literals", literals, page),
        ...(query.notes ? { notes: query.notes } : {}),
      }
    },
    async list_rules(args, { config }) {
      const { surface } = args
      if (surface !== undefined && !SURFACES.includes(surface))
        return { error: `surface must be one of: ${SURFACES.join(", ")}` }
      const page = pageArgs(args)
      if (page.error) return page
      const registry = buildFullRuleRegistry()
      const { rules: rulesConfig } = resolveConfig(config)
      try {
        const rules = (surface ? registry.bySurface(surface) : registry.ids())
          .map(rule => (typeof rule === "string" ? registry.get(rule) : rule))
          .map(rule => ({
            id: rule.id,
            surface: rule.surface,
            description: rule.description,
            defaultSeverity: rule.defaultSeverity,
            severity: resolveRuleConfig(rule.id, rulesConfig, registry)
              .severity,
          }))
        return { ...paged("rules", rules, page), count: rules.length }
      } catch (err) {
        return { error: String(err?.message || err) }
      }
    },
  }

  function reply(id, result) {
    return { jsonrpc: "2.0", id, result }
  }
  function fail(id, code, message) {
    return { jsonrpc: "2.0", id, error: { code, message } }
  }

  async function handle(message) {
    // A batch, or anything that is not a request object, is an invalid
    // request (issue #140): it is answered, never dropped. Batches are not
    // supported; MCP over stdio sends one request per line.
    if (Array.isArray(message))
      return fail(null, INVALID_REQUEST, "batch requests are not supported")
    if (message === null || typeof message !== "object")
      return fail(null, INVALID_REQUEST, "a request must be a JSON object")
    const { id, method, params } = message
    const validId = typeof id === "string" || typeof id === "number" ? id : null
    if (typeof method !== "string")
      return fail(validId, INVALID_REQUEST, "no method")
    const isNotification = id === undefined || id === null
    if (method.startsWith("notifications/")) return null

    switch (method) {
      case "initialize":
        return reply(id, {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: "design-delta", version: version.package },
        })
      case "ping":
        return reply(id, {})
      case "tools/list":
        return reply(id, { tools: TOOLS })
      case "tools/call": {
        const name = params?.name
        const tool = Object.hasOwn(tools, name) ? tools[name] : undefined
        if (!tool)
          return fail(
            id,
            INVALID_PARAMS,
            `unknown tool "${name}" (known: ${TOOLS.map(t => t.name).join(", ")})`,
          )
        const args = params?.arguments || {}
        const mismatch = versionMismatch(args)
        if (mismatch) return fail(id, INVALID_PARAMS, mismatch)
        // The config is read for this call alone (issue #140), so every
        // tool in the session answers from the same, current file.
        const current = loadConfig()
        const result = current.error
          ? { error: current.error }
          : await tool(args, { config: current.config, root: current.root })
        const payload = { version, ...result }
        return reply(id, {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
          isError: Boolean(result.error),
        })
      }
      default:
        return isNotification
          ? null
          : fail(id, METHOD_NOT_FOUND, `unknown method "${method}"`)
    }
  }

  return { handle, version }
}
