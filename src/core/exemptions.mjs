/**
 * exemptions.mjs — apply the config's `exemptions` block to a finding list
 * (ADR-001 D5, issue #181).
 *
 * A project migrating off v1 carries deliberate, reviewed decisions about what
 * NOT to report: layout primitives with no design surface, behaviour wrappers
 * that render nothing, symbol sub-parts a parent contract already covers. v1
 * held them in `ignore.waived` / `ignore.trackedGaps` / `ignore.separateEfforts`.
 * This block is where they land.
 *
 * The field was schema-validated, documented in `docs/config-reference.md`, and
 * named in the ADR, while nothing read it. That is worse than an unimplemented
 * feature: a consumer reasonably sets it, sees no change, and cannot tell
 * whether their glob is wrong or the feature is absent. The only alternative
 * they had was disabling the whole rule via `rules`, which loses real-gap
 * detection — exactly what exemptions exist to avoid.
 *
 * ---------------------------------------------------------------------------
 * AN EXEMPTION IS A CLAIM, NOT SILENCE
 * ---------------------------------------------------------------------------
 *
 * The schema states the intent: "exemptions are claims to re-verify, not
 * permanent silence." The condition implemented here is that the rule REPORTED
 * NOTHING matching the exemption — which covers the entity disappearing, and
 * also the case where it still exists and has been fixed. Both mean the waiver
 * is no longer carrying weight, and the second is the more common one in
 * practice: a waiver outliving the problem it excused is exactly the rot this
 * check exists to surface.
 *
 * That is the whole design. A waiver list nobody revisits becomes a place
 * where real drift hides: an entity is renamed or deleted, its exemption stops
 * matching anything, and nothing says so. Reporting the stale entry turns the
 * list into something that decays loudly rather than quietly.
 *
 * A GLOB is deliberately NOT reported stale on its own — `header/*` matching
 * nothing today may be correct tomorrow, and a pattern is a statement about a
 * shape rather than a specific entity. Only literal entities are checked.
 *
 * An entry can also say when to look again: past its `expires` date it covers
 * nothing, and the finding it hid is reported as it would be without it.
 *
 * `core/`: imports nothing outside `core/` (ADR-001 D4). Pure — takes findings
 * and config, returns findings. No fs, no clock: the caller passes `today`.
 */

import { makeFinding } from "./findings.mjs"
import { createRegistry } from "./rules.mjs"

/**
 * Registered in `core/`, beside the code that emits it — not in a module that
 * has nothing to do with exemptions. A rule owned by the layer that raises it
 * is the norm everywhere else in this engine.
 */
export const RULES = [
  {
    id: "coverage/stale-exemption",
    surface: "coverage",
    defaultSeverity: "review",
    description:
      "An entity is exempted from a rule, but that rule reported nothing matching it — the exemption is stale, or the entity no longer exists. Exemptions are claims to re-verify, not permanent silence (design-delta's ADR-001 D5).",
  },
]

export const registry = createRegistry(RULES)

/**
 * Turn one exemption entry into `{entity, reason, kind, issue, subject, expires}`. The
 * schema allows a bare string or an object; both normalize here so no caller
 * has to know which form an author used. `subject` (issue #137) narrows the
 * entry to the findings whose `data.subject` carries every key and value it
 * names; an entry without one covers every finding on its entity.
 */
function normalizeEntry(entry) {
  if (typeof entry === "string")
    return {
      entity: entry,
      reason: null,
      kind: "waived",
      issue: null,
      subject: null,
      expires: null,
    }
  if (entry && typeof entry === "object" && typeof entry.entity === "string")
    return {
      entity: entry.entity,
      reason: entry.reason || null,
      kind: entry.decision || "waived",
      issue: entry.issue || null,
      subject: normalizeSubject(entry.subject),
      expires: entry.expires || null,
    }
  return null
}

/**
 * Whether an entry's last day is behind `today`. Both are `YYYY-MM-DD`, which
 * sorts as text. An entry with no date never expires.
 *
 * @param {string|{expires?: string|null}} entry
 * @param {string} [today] absent means the caller has no date to compare
 */
export function hasExpired(entry, today) {
  return Boolean(entry?.expires && today && entry.expires < today)
}

// A subject is a plain object of strings; anything else, or an empty one,
// narrows nothing. Keys are sorted so two spellings of one subject compare
// and print the same.
function normalizeSubject(subject) {
  if (!subject || typeof subject !== "object" || Array.isArray(subject))
    return null
  const keys = Object.keys(subject)
    .filter(key => typeof subject[key] === "string")
    .sort()
  if (keys.length === 0) return null
  return Object.fromEntries(keys.map(key => [key, subject[key]]))
}

/**
 * A subject as one stable string, the JSON of its sorted keys — the form a
 * decision key prints, and the form two entries are compared by. JSON, not
 * `key=value` pairs joined by a space: a value may hold a space or an `=`,
 * and `{a: "x y=z"}` must not read the same as `{a: "x", y: "z"}`. Empty for
 * no subject.
 */
export function subjectKey(subject) {
  const normalized = normalizeSubject(subject)
  if (!normalized) return ""
  return JSON.stringify(normalized)
}

// Whether `entry`'s subject covers `finding`: every key it names carries the
// same value on the finding's declared `data.subject`.
function subjectMatches(entrySubject, finding) {
  if (!entrySubject) return true
  const declared = finding?.data?.subject
  if (!declared || typeof declared !== "object") return false
  return Object.entries(entrySubject).every(
    ([key, value]) => declared[key] === value,
  )
}

export function matchesEntity(pattern, entity) {
  return compileEntity(pattern)(entity)
}

// One matcher per pattern, built once: a literal compares by `===`, a glob
// compiles its regex here rather than on every test.
function compileEntity(pattern) {
  if (!pattern.includes("*")) return entity => entity === pattern
  const escaped = pattern
    .split("*")
    .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*")
  const regex = new RegExp(`^${escaped}$`)
  return entity => entity === pattern || regex.test(entity)
}

function literalKey(ruleId, entry) {
  return `${ruleId}\u0000${entry.entity}\u0000${subjectKey(entry.subject)}`
}

// `prop "label"`, `element "icon", property "color"` — for a message.
function describeSubject(subject) {
  return Object.entries(subject)
    .map(([key, value]) => `${key} "${value}"`)
    .join(", ")
}

function isGlob(pattern) {
  return pattern.includes("*")
}

// A finding's own identity, `entity`, plus every ALTERNATE identity it
// declares via `data.tokens` / `data.expectedVar` — a module-agnostic
// convention (`core/` still names no domain, per ADR-001 D4/D12/D16), not a
// hardcoded read of one module's shape: any finding may list further strings
// it is also legitimately known by. `modules/tokens.mjs`'s
// `token-unreferenced`, `token-unemitted` and `component-token-unreferenced`
// findings are the only callers
// today (issue #191; #562 split the second off the first): when several tokens fold to one shared CSS var, `entity` becomes
// that var so the finding reads honestly at a glance, but an exemption
// authored against any ONE of the declaring token ids — what a consumer
// actually wrote before the var ever existed as a reportable identity — must
// keep matching. `expectedVar` closes the other direction, symmetrically: a
// waiver written against the VAR NAME must keep matching even after the
// group it was grouped under later shrinks back to one token and `entity`
// reverts to that token's own id. Both are present on EVERY finding of this
// rule, single or grouped (`tokens.mjs`'s `data: {token, tokens,
// expectedVar}`), so neither direction depends on the finding's current
// group size. Without either, an exemption invalidates itself the moment the
// codebase's mode-grouping shape moves, silently: the finding reappears AND
// a false `coverage/stale-exemption` fires claiming the still-valid waiver
// matches nothing.
function entityCandidates(finding) {
  const { entity, data } = finding || {}
  const tokens = Array.isArray(data?.tokens) ? data.tokens : []
  const expectedVar =
    typeof data?.expectedVar === "string" ? [data.expectedVar] : []
  return [entity, ...tokens, ...expectedVar]
}

// The rule ids whose exemptions cover a finding: its own `ruleId` first, then
// every further rule id it declares via `data.exemptionRules` — the same
// module-agnostic convention as `entityCandidates`' alternate identities, so
// `core/` still names no domain. A module that routes ONE claim to one of two
// rules depending on what the run can see declares the other rule here, and
// an exemption a consumer wrote under that rule keeps holding when the
// finding moves (issue #43): `modules/tokens.mjs`'s `tokens/token-unemitted`
// and `tokens/token-unreferenced` each name the other — the two rules that
// report the same unused token, depending on whether the style roots are
// there to tell the halves apart — and `tokens/component-token-unreferenced`
// names both, so an exemption older than that rule keeps holding.
// Without it, the build state alone invalidates the exemption — the finding
// reappears AND a false `coverage/stale-exemption` fires.
function exemptionRuleIds(finding) {
  const extra = Array.isArray(finding?.data?.exemptionRules)
    ? finding.data.exemptionRules.filter(id => typeof id === "string")
    : []
  return [finding?.ruleId, ...extra.filter(id => id !== finding?.ruleId)]
}

// A finding whose exemption ran out: itself, saying so, since a gate that
// turns red with no change to the code has to explain itself.
function afterExemption(finding, { entity, expires, reason, issue }) {
  const why = [reason, issue].filter(Boolean).join(", ")
  return {
    ...finding,
    message: `${finding.message} — its exemption ended ${expires}${why ? ` (${why})` : ""}`,
    data: {
      ...finding.data,
      endedExemption: { exemption: entity, expires, reason, issue },
    },
  }
}

/**
 * Apply `exemptions` to a finding list.
 *
 * Returns the findings that survive, plus one `coverage/stale-exemption` per
 * literal entity that matched nothing — appended to the SAME list, because a
 * stale exemption is a finding about the project's own configuration and
 * hiding it in diagnostics would make it easy to ignore.
 *
 * @param {object[]} findings
 * @param {Record<string, Array<string|{entity: string, reason?: string}>>} exemptions
 * @param {object} [options]
 * @param {(ruleId: string) => string|null} [options.severityOf] resolves the
 *   configured severity for `coverage/stale-exemption`; returning `"off"` or
 *   `null` suppresses the stale report while still applying the exemptions
 * @param {(ruleId: string, entry: {entity: string, subject?: object}) => boolean} [options.wasEvaluated]
 *   whether the run actually evaluated this rule, for this literal entry. REQUIRED for an honest stale report: a rule
 *   whose surface was scoped out (`audit --tokens`) or skipped (no
 *   `typescript` installed) reports nothing, and calling every exemption on it
 *   stale would be true in form and misleading in substance. Absent, every
 *   rule is assumed evaluated — correct only for a caller that ran everything.
 * @param {string} [options.today] `YYYY-MM-DD`: an entry whose `expires` is
 *   earlier covers nothing, and a finding it alone matched is kept, its message
 *   saying which exemption ended. Absent, every entry holds.
 * @returns {{findings: object[], exempted: number, decided: object[]}}
 *   `decided` is every exempted finding, kept visible with the decision that
 *   covers it — `decision: {kind, reason, issue, exemption, subject?, expires?}`, where
 *   `exemption` is the entity or glob that matched.
 */
export function applyExemptions(findings, exemptions, options = {}) {
  const list = findings || []
  const byRule = exemptions || {}
  const ruleIds = Object.keys(byRule)
  if (ruleIds.length === 0) return { findings: list, exempted: 0, decided: [] }

  // Indexed once per rule (issue #137): literal entries by entity, globs
  // compiled once, each keeping its config position so the first entry in
  // the author's order still decides. Matching a finding is then a lookup
  // per candidate identity plus one test per glob, not a scan of every entry.
  const index = new Map()
  for (const ruleId of ruleIds) {
    const literals = new Map()
    const globs = []
    const entries = (Array.isArray(byRule[ruleId]) ? byRule[ruleId] : [])
      .map(normalizeEntry)
      .filter(Boolean)
    entries.forEach((entry, position) => {
      const indexed = { ...entry, ruleId, position }
      if (isGlob(entry.entity))
        globs.push({ ...indexed, test: compileEntity(entry.entity) })
      else {
        if (!literals.has(entry.entity)) literals.set(entry.entity, [])
        literals.get(entry.entity).push(indexed)
      }
    })
    index.set(ruleId, { entries, literals, globs })
  }

  // Which literal entries actually silenced something, keyed by rule, entity
  // and subject. A glob is never tracked here — see the module docblock for
  // why it is not reported stale.
  const matchedLiterals = new Set()
  const kept = []
  const decided = []

  for (const finding of list) {
    const candidates = entityCandidates(finding)
    let exemptedBy = null
    let ended = null
    // Own rule first, then each rule the finding declares; within a rule the
    // first entry in config order decides. EVERY matching literal is marked
    // matched, not only the first: a grouped finding covered by one entry
    // per declaring token makes each of those claims true, so none of them
    // is stale (issue #137).
    for (const ruleId of exemptionRuleIds(finding)) {
      const rule = index.get(ruleId)
      if (!rule) continue
      let first = null
      const consider = entry => {
        if (!subjectMatches(entry.subject, finding)) return
        if (!isGlob(entry.entity))
          matchedLiterals.add(literalKey(ruleId, entry))
        if (hasExpired(entry, options.today)) {
          if (!ended || entry.expires > ended.expires) ended = entry
          return
        }
        if (!first || entry.position < first.position) first = entry
      }
      const seen = new Set()
      for (const candidate of candidates) {
        if (typeof candidate !== "string" || seen.has(candidate)) continue
        seen.add(candidate)
        for (const entry of rule.literals.get(candidate) || []) consider(entry)
      }
      for (const entry of rule.globs)
        if (candidates.some(c => typeof c === "string" && entry.test(c)))
          consider(entry)
      if (!exemptedBy && first) exemptedBy = first
    }
    if (!exemptedBy) kept.push(ended ? afterExemption(finding, ended) : finding)
    else
      decided.push({
        ...finding,
        decision: {
          kind: exemptedBy.kind,
          reason: exemptedBy.reason,
          issue: exemptedBy.issue,
          exemption: exemptedBy.entity,
          ...(exemptedBy.subject ? { subject: exemptedBy.subject } : {}),
          ...(exemptedBy.expires ? { expires: exemptedBy.expires } : {}),
        },
      })
  }

  const exempted = list.length - kept.length

  const severityOf = options.severityOf
  const staleSeverity = severityOf
    ? severityOf("coverage/stale-exemption")
    : "review"
  if (!staleSeverity || staleSeverity === "off")
    return { findings: kept, exempted, decided }

  // An exemption is a claim to re-verify. One that matched nothing is either
  // already fixed — in which case delete it — or pointed at something that no
  // longer exists, in which case the list is drifting from the codebase it
  // describes.
  const wasEvaluated = options.wasEvaluated || (() => true)

  const stale = []
  for (const ruleId of [...ruleIds].sort()) {
    // The surface that owns this rule did not run — scoped out, or skipped.
    // It reported nothing, so nothing matching the exemption is EXPECTED, and
    // "stale" would be a claim the run has no evidence for.
    if (!wasEvaluated(ruleId)) continue
    for (const entry of index.get(ruleId).entries) {
      if (isGlob(entry.entity)) continue
      if (matchedLiterals.has(literalKey(ruleId, entry))) continue
      // Evaluated, but not for this entity: no evidence either way.
      if (!wasEvaluated(ruleId, entry)) continue
      const subject = subjectKey(entry.subject)
      stale.push(
        makeFinding({
          ruleId: "coverage/stale-exemption",
          severity: staleSeverity,
          surface: "coverage",
          side: "spec",
          entity: entry.entity,
          message: `"${entry.entity}"${subject ? ` (${describeSubject(entry.subject)})` : ""} is exempted from "${ruleId}", but nothing that rule reports matches it — the exemption is stale, or the entity no longer exists${entry.reason ? ` (recorded reason: ${entry.reason})` : ""}`,
          data: {
            ruleId,
            entity: entry.entity,
            ...(entry.subject ? { subject: entry.subject } : {}),
          },
        }),
      )
    }
  }

  return { findings: [...kept, ...stale], exempted, decided }
}
