/**
 * dock.mjs — the `design-delta dock` subcommand (issue #221): scaffold
 * generic Claude Code artifacts into a consumer's own `.claude/` — a hook,
 * a verify skill and a linked stub per consumer-facing packaged skill — that
 * wrap `verify --json` for agent self-correction and link the consumer to
 * this package's canonical skill and each procedure skill beside it.
 *
 *   design-delta dock [--dir <path>] [--check] [--json]
 *
 * `--check` (#55) writes nothing: it exits 1 when a generated file is
 * missing or stale against the installed package, so a version bump that
 * needs a `dock` re-run fails a CI check instead of going stale quietly.
 *
 * WHY THIS EXISTS. `verify --json` already gives an agent a machine-readable
 * pass/fail; what a consumer lacks is the Claude Code wiring that calls it
 * after every edit and skill guidance that tells an agent to. `dock` emits
 * both as plain files — it never calls out to Claude Code itself, and the
 * generated artifacts live in the CONSUMER repo (default `.claude/`, same
 * directory `init`'s suggested npm scripts already assume a project has).
 *
 * The templates: the hook, the verify skill, and the linked stubs — one
 * pointing at the canonical audit skill, one at each skill `LINKED_SKILLS`
 * names. `init` writes every linked stub too: `linkedStubTemplates` and
 * `writeTemplateFile` are exported for that — `init` invokes `dock`'s own
 * templates + writer rather than growing a second scaffold path, per the
 * grooming note on #336. The hook and the verify skill stay `dock`'s alone:
 * they change how an agent behaves and need wiring. The doctor skill has no
 * stub on purpose: it is the maintainer's procedure and takes a target
 * project a generated file cannot know.
 *
 * GENERIC ONLY — CLAUDE.md's non-negotiable rule. Every path, command, and
 * name in the templates below is either a literal `design-delta` CLI
 * invocation or a placeholder a consumer fills in themselves (the
 * `PostToolUse` matcher in the hook's own doc-comment); nothing here names a
 * project, a component, or a file this package does not itself define.
 *
 * ALWAYS OVERWRITES — with one exception. Unlike `init` (which merges into a
 * hand-edited config) these are generated templates with no user content to
 * preserve — same posture the deleted `codegen --write` took (issue #400). `dock`
 * is meant to be re-run after an engine upgrade to pick up template changes.
 *
 * The exception is the linked stubs (issue #336; each `LINKED_SKILLS` stub
 * follows the same rule for the same reason). `skills/design-delta/` is
 * the natural name a consumer's OWN hand-maintained skill occupies — unlike
 * `skills/design-delta-verify/` and `hooks/design-delta-verify.mjs`, which
 * this package named for itself — so writing it unconditionally would
 * silently destroy a file the package does not own. Its write is therefore
 * guarded by `GENERATED_MARKER`: an existing file without that marker is
 * left untouched and reported as `skipped`. Fail-safe by construction — if
 * the marker text is ever reworded, previously generated stubs stop looking
 * generated and are skipped rather than clobbered.
 *
 * AGENTS.MD (#151). Agents other than Claude Code read a project's root
 * `AGENTS.md`, not `.claude/`, so `dock` also writes a design-delta section
 * into it, between `AGENTS_MD_START` and `AGENTS_MD_END`: the same guidance
 * the verify skill gives, plus where the packaged skills live. That file is
 * the consumer's, so only the text between the markers is ever rewritten;
 * a file without them gets the section appended and one with a start marker
 * but no end is left untouched and reported `broken`. A marker counts only
 * on a line of its own. It always sits at the project root, whatever `--dir`
 * names.
 *
 * Two stream invariants (D8), matching every other subcommand: progress goes
 * to stderr (unused here — file writes are fast enough to need none), and
 * `--json` writes ONE JSON document to stdout and nothing else.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, isAbsolute, join } from "node:path"
import { fileURLToPath } from "node:url"

import { parseCommandFlags } from "../flags.mjs"

/** @public read by a dynamic import in __tests__/skills.test.js */
export const FLAG_SPEC = { boolean: ["--json", "--check"], value: ["--dir"] }

export const DEFAULT_DIR = ".claude"

const HOOK_RELATIVE_PATH = "hooks/design-delta-verify.mjs"
// The hook's path under `dir`, as a settings command spells it.
const hookPathIn = dir => join(dir, HOOK_RELATIVE_PATH).replace(/\\/g, "/")
// Claude Code's project settings, where the hook is wired (#309).
const SETTINGS_PATH = ".claude/settings.json"
// Where the generated hook keeps its baseline, relative to the project root
// Claude Code runs it from (#148).
const BASELINE_PATH = ".design-delta/hook-baseline.json"
const SKILL_RELATIVE_PATH = "skills/design-delta-verify/SKILL.md"
// The linked stub (issue #336) — distinct from SKILL_RELATIVE_PATH above:
// that one teaches an agent to run `verify`/`lint`, this one just points at
// the packaged canonical skill (`skills/design-delta/SKILL.md` in this
// package) so its name matches the canonical skill's own.
const SKILL_STUB_RELATIVE_PATH = "skills/design-delta/SKILL.md"
// The other linked stubs: one per packaged procedure skill
// (`skills/<name>/SKILL.md` in this package), in the order `dock` writes
// them. Same shape and same guard as the stub above — a pointer, never a
// copy of the procedure. Adding a name here writes its stub, and two other
// files pin this list and change with it: the procedure-skill loop and the
// stub-count floor in `scripts/ci/check-package.sh`, and the `LINKED_SKILLS`
// list and the written paths `__tests__/cli-dock.test.js` expects.
export const LINKED_SKILLS = [
  "design-delta-build",
  "design-delta-author",
  "design-delta-refresh",
  "design-delta-resolve",
  "design-delta-docs",
  "design-delta-token",
  "design-delta-adopt",
  "design-delta-build-design",
]

/** Where a packaged skill lives, in this package and under `--dir` alike. */
export const skillRelativePath = name => `skills/${name}/SKILL.md`

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..")

/**
 * The literal string that identifies a file at `SKILL_STUB_RELATIVE_PATH` or
 * a `LINKED_SKILLS` path as one THIS package generated, and
 * therefore may regenerate. Every stub template is built from this constant
 * so the marker and the text can never drift apart. A file at any of those
 * paths lacking it is a consumer's own — skipped, never overwritten.
 */
export const GENERATED_MARKER = "Generated by `design-delta init`/`dock`"

/**
 * A packaged skill's frontmatter `description`, read from the file this
 * package ships. Every stub copies it rather than restating it: the
 * description is what makes an agent reach for the skill, so a second copy
 * here would be the one line of a stub that could go stale (#55).
 * `__tests__/skill-descriptions.test.js` pins each one, so it changes only
 * on purpose, and `dock --check` reports a consumer's stub that still holds
 * an old one.
 *
 * @param {string} relative `skillRelativePath(name)` or `SKILL_STUB_RELATIVE_PATH`
 * @param {string} packageRoot where the skills are read from; a test's fixture package
 */
function packagedDescription(relative, packageRoot) {
  const packaged = readFileSync(join(packageRoot, relative), "utf8")
  const description = frontmatterDescription(packaged)
  if (!description) {
    throw new Error(
      `the packaged skill ${relative} has no description: in its frontmatter`,
    )
  }
  return description
}

// A YAML block scalar's header: `>` (folded) or `|` (literal), with an
// optional chomping (`+`/`-`) and indentation (1-9) indicator in either order.
const BLOCK_SCALAR = /^[>|](?:[1-9]?[+-]?|[+-]?[1-9]?)$/

/**
 * The top-level `description` in a skill's frontmatter, as the YAML text a
 * stub writes after `description: ` on one line, or `null` when it has none
 * (#73). Reads only the block between the leading `---` lines (a BOM and
 * trailing spaces on a fence allowed), so a `description:` line in the body
 * never counts.
 *
 * A value written on one line is returned as written, so every stub already
 * generated from one stays up to date. A value that spans lines — a folded
 * or literal block scalar (a trailing comment on its header allowed), a
 * plain value with indented continuation lines or starting on the next
 * line — is joined into one line and returned double-quoted, since a block
 * scalar exists to hold text a plain one cannot (`: `, ` #`, a leading `*`).
 * A quoted value that spans lines is joined the way YAML folds it and stays
 * in its own quotes.
 *
 * @param {string} text a SKILL.md
 * @returns {string | null}
 */
function frontmatterDescription(text) {
  const frontmatter = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/)
  if (!frontmatter) return null
  const lines = frontmatter[1].split("\n")
  const at = lines.findIndex(line => /^description:(?:[ \t]|$)/.test(line))
  if (at === -1) return null
  const first = lines[at].slice("description:".length).trim()
  const rest = []
  for (const line of lines.slice(at + 1)) {
    if (line.trim() !== "" && !/^[ \t]/.test(line)) break
    rest.push(line.trim())
  }
  if (BLOCK_SCALAR.test(first.replace(/[ \t]+#.*$/, ""))) {
    return yamlQuoted(rest.filter(Boolean).join(" "))
  }
  const more = rest.filter(Boolean)
  if (more.length === 0) return first || null
  if (first.startsWith('"')) {
    return [first, ...more].reduce((joined, line) =>
      /(?:^|[^\\])(?:\\\\)*\\$/.test(joined)
        ? joined.slice(0, -1) + line
        : `${joined} ${line}`,
    )
  }
  if (first.startsWith("'")) return [first, ...more].join(" ")
  const plain = []
  for (const line of [first, ...more]) {
    if (line.startsWith("#")) break
    plain.push(line)
  }
  return yamlQuoted(plain.filter(Boolean).join(" "))
}

/** `value` as a double-quoted YAML string. */
function yamlQuoted(value) {
  return value ? `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"` : null
}

/**
 * The generated PreToolUse and PostToolUse hook. A plain Node script — no dependency on the
 * engine's own internals — that shells out to the installed `design-delta`
 * CLI exactly as any other consumer of `verify --json` would, then turns
 * drift the edit introduced into stderr output + exit 2 so Claude Code
 * surfaces it as feedback after the edit that caused it.
 *
 * It blocks only on drift new against a baseline (#148): wired as a
 * PreToolUse hook too (`--before-edit`), it records what already fails the gate in
 * `BASELINE_PATH` before the first edit (#229), later runs report only what
 * is not in it, each by rule, entity and message (less the advice a message
 * ends with, which can change while the finding does not), and the baseline only
 * shrinks as drift is fixed, never on a run that checked less. Gating on
 * `report.ok` instead blocked every edit in a project with any drift,
 * including edits that changed nothing. After an edit with no baseline, it
 * cannot tell that edit's drift from older drift, so it reports all of it
 * once and records it, rather than passing the edit's own drift (#229).
 * Before an edit it never blocks: what stops it there, the next run reports.
 * With `hook.missingBaseline: "empty"` a missing baseline is an empty one (#238).
 *
 * It never passes silently: `npx` failing to start, output too large or not
 * JSON, a `verify` too old to list `findings.gating`, or an unreadable
 * baseline each exit 2 saying the edit was not checked.
 *
 * It runs only a `design-delta` the project installed, in its root or a
 * folder above as in an npm workspace (#317): with none, `npx` would download
 * the newest from the registry and run it unseen, so the hook starts nothing
 * and, after an edit, exits 2 saying how to install one; with no baseline it
 * marks the baseline unchecked, so the first checked run reports all drift
 * once instead of recording that edit's. Where one is installed it tells
 * `npx` not to install either (`npm_config_yes=false`).
 *
 * It runs from the project root whatever the agent's shell is in (#232): from
 * a subfolder, verify loaded no contract and the baseline was recorded there.
 * The root is found from the path the hook was run by (`process.argv[1]`,
 * which Node does not realpath, so a symlinked `.claude` keeps its place),
 * `dir`'s depth up; under a `--dir` absolute or leaving the project the hook
 * is not in it, so it names no folder and runs from `CLAUDE_PROJECT_DIR`,
 * the root Claude Code sets, keeping the shell's folder only with none set.
 *
 * Takes the dir the file is being written into, because the wiring comment
 * quotes the hook's own path: under `--dir agent-config` the settings snippet
 * has to point at `agent-config/hooks/…`, or a consumer pastes a command for
 * a path that doesn't exist and the hook silently never fires.
 *
 * @param {string} [dir] the `--dir` value as given (default `.claude`)
 */
export function renderHookTemplate(dir = DEFAULT_DIR) {
  const hookPath = hookPathIn(dir)
  const hookDir = dirname(hookPath)
  const absolute = isAbsolute(dir)
  const outside = absolute || hookDir === ".." || hookDir.startsWith("../")
  const toRoot = JSON.stringify(
    hookDir
      .split("/")
      .map(() => "..")
      .join("/"),
  )
  // Claude Code runs a hook in the shell's folder, so a relative path is
  // spelled from the project root it names (#239); an absolute one as given.
  const wired = absolute ? hookPath : `\\"$CLAUDE_PROJECT_DIR\\"/${hookPath}`
  const fromRoot = outside
    ? `
// The project root, whichever folder the agent's shell is in. This hook is
// not inside the project, so the root is the one Claude Code names; run by
// hand with none set, the hook keeps the shell's folder.
if (process.env.CLAUDE_PROJECT_DIR) process.chdir(process.env.CLAUDE_PROJECT_DIR)
`
    : `
// The project root, whichever folder the agent's shell is in. From the path
// the hook was run by, not import.meta.url, which follows a symlinked folder.
process.chdir(resolve(dirname(process.argv[1]), ${toRoot}))
`
  return `#!/usr/bin/env node
// Generated by \`design-delta dock\` — a Claude Code hook that runs
// \`design-delta verify\` after every file edit and surfaces the drift
// that is new since its baseline, so Claude can self-correct before finishing.
// Run before an edit too, with --before-edit, it records that baseline on a
// fresh checkout, so the first edit's own drift is new against it.
//
// Wire this into your project's .claude/settings.json. Claude Code sets
// CLAUDE_PROJECT_DIR to the project root, so it runs from any folder:
//
//   "hooks": {
//     "PreToolUse": [
//       {
//         "matcher": "Edit|Write",
//         "hooks": [
//           { "type": "command", "command": "node ${wired} --before-edit" }
//         ]
//       }
//     ],
//     "PostToolUse": [
//       {
//         "matcher": "Edit|Write",
//         "hooks": [
//           { "type": "command", "command": "node ${wired}" }
//         ]
//       }
//     ]
//   }
//
// A project that holds verify at zero gating findings can set
//
//   "hook": { "missingBaseline": "empty" }
//
// in design-delta.json: then no baseline file means an empty one, so drift
// made where this hook never runs (a shell command, an edit before
// npm install) still blocks, with no baseline file to commit. Leave it unset when
// adopting design-delta with drift already there.
//
// Re-run \`design-delta dock\` after upgrading the engine to pick up template
// changes — this file is generated and safe to overwrite.

import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname, join${outside ? "" : ", resolve"} } from "node:path"
${fromRoot}
// The drift this hook does not block on: what existed before the first edit.
// Machine-local; add it to your .gitignore. Delete it to re-record.
const BASELINE = "${BASELINE_PATH}"

// The PreToolUse entry passes --before-edit; with no flag the hook acts as
// after an edit, run by hand too.
const beforeEdit = process.argv.includes("--before-edit")

// With no baseline, the project's setting (#238), from the design-delta.json
// verify loads, past a byte-order mark as verify reads it. Unreadable, it
// leaves the default: verify then fails on it, and this hook says so.
let emptyWhenMissing = false
if (!existsSync(BASELINE)) {
  try {
    const config = readFileSync("design-delta.json", "utf8").replace(/^\\uFEFF/, "")
    emptyWhenMissing = JSON.parse(config)?.hook?.missingBaseline === "empty"
  } catch {
    // Unreadable: keep the default; verify reports why.
  }
}

// Before an edit the hook only records a missing baseline, and never blocks
// the edit: whatever stops it here, the run after the edit reports.
if (beforeEdit && (emptyWhenMissing || existsSync(BASELINE))) process.exit(0)

// Every way the hook stops an edit; before one, it never does.
function block(...lines) {
  if (beforeEdit) process.exit(0)
  for (const line of lines) console.error(line)
  process.exit(2)
}

const listed = items =>
  items.map(item => "  " + item.rule + "  " + item.entity + (item.message ? "  " + item.message : ""))

function cannotRun(reason) {
  block(
    "design-delta verify could not run, so this edit was not checked:",
    "  " + reason,
    "Run 'npx design-delta verify' to see why, and fix it before continuing.",
  )
}

// The design-delta this project installed, in its root or a folder above
// (an npm workspace's root). With none, npx would download the newest one
// from the registry and run it unseen (#317), so the hook starts nothing.
function installed() {
  let dir = process.cwd()
  while (!existsSync(join(dir, "node_modules/design-delta/package.json"))) {
    if (dirname(dir) === dir) return false
    dir = dirname(dir)
  }
  return true
}
// An edit it could not check, with no baseline yet, leaves this entry as the
// baseline: a run before the next edit then records nothing, and the first
// checked run reports all the drift once, as with no baseline, rather than
// recording what the unchecked edit added.
const UNCHECKED = "unchecked: an edit was made with design-delta not installed"
if (!installed()) {
  if (!beforeEdit && !emptyWhenMissing && !existsSync(BASELINE)) save([UNCHECKED])
  block(
    "design-delta is not installed in this project, so this edit was not checked.",
    "Install it with 'npm install --save-dev design-delta' and the next edit is checked.",
  )
}

// verify --json lists every gating finding, so its output grows with the
// project: the default 1 MB buffer would cut a large report off mid-JSON.
// npm_config_yes=false: npx runs the installed one and never installs one.
const result = spawnSync("npx", ["design-delta", "verify", "--json"], {
  encoding: "utf8",
  env: { ...process.env, npm_config_yes: "false" },
  maxBuffer: 512 * 1024 * 1024,
})
if (result.error?.code === "ENOBUFS") {
  cannotRun("its output was larger than this hook reads (512 MB).")
}
if (result.error) cannotRun("npx failed to start: " + result.error.message)

let report
try {
  report = JSON.parse(result.stdout)
} catch {
  cannotRun(
    "it wrote no readable JSON" +
      (result.stderr.trim() ? ": " + result.stderr.trim() : "."),
  )
}
if (!Array.isArray(report?.findings?.gating)) {
  cannotRun(
    "its JSON has no findings.gating list; install the design-delta that generated this hook.",
  )
}

// Everything that fails the gate. One entity can carry several findings
// under one rule (a component's enum mismatch on each of its props, a
// contract's several diagnostics), so each is told apart by its message too.
const items = [
  ...report.findings.gating.map(f => ({
    rule: f.ruleId,
    side: f.side,
    entity: f.entity,
    message: f.message,
    advice: f.data?.advice,
  })),
  ...(report.contracts?.diagnostics || []).map(d => ({
    rule: "contract-invalid",
    entity: d.file,
    message: d.message,
    narrows: true,
  })),
  ...(report.unchecked || []).map(u => ({
    rule: "surface-unchecked",
    entity: u.surface,
    message: u.reason,
    narrows: true,
  })),
]
if (report.ok === false && items.length === 0) {
  cannotRun("it failed without naming a finding.")
}
// The advice a message ends with (the token to use now) can change while the
// finding does not, so it is shown and never compared.
const key = ({ rule, side, entity, message = "", advice = "" }) =>
  [
    rule,
    side || "",
    entity,
    advice && message.endsWith(advice) ? message.slice(0, -advice.length) : message,
  ].join("\\t")

// Written whole to a temporary file and renamed over the baseline, so a
// hook running alongside this one never reads half of it.
function save(keys) {
  const temporary = BASELINE + "." + process.pid + ".tmp"
  try {
    mkdirSync(dirname(BASELINE), { recursive: true })
    writeFileSync(temporary, JSON.stringify([...new Set(keys)].sort(), null, 2) + "\\n")
    renameSync(temporary, BASELINE)
  } catch (error) {
    block("design-delta: could not write " + BASELINE + ": " + error.message)
  }
}

// No baseline yet: record today's drift as it, so only new drift blocks,
// unless the project says a missing one is empty (#238).
// One that is there but unreadable is never re-recorded: that would take in
// whatever drift this edit just added.
let baseline = emptyWhenMissing ? new Set() : null
let text = null
try {
  text = readFileSync(BASELINE, "utf8")
} catch (error) {
  if (error.code !== "ENOENT") {
    cannotRun("could not read " + BASELINE + ": " + error.message)
  }
}
if (text !== null) {
  let keys
  try {
    keys = JSON.parse(text)
  } catch {
    keys = null
  }
  if (!Array.isArray(keys) || !keys.every(k => typeof k === "string")) {
    cannotRun(
      BASELINE + " is not a list of findings; delete it to record the current drift as the baseline.",
    )
  }
  baseline = keys.includes(UNCHECKED) ? null : new Set(keys)
}

if (baseline === null) {
  save(items.map(key))
  // After an edit, nothing tells this edit's drift from older drift (#229).
  if (items.length > 0) {
    block(
      "design-delta verify found drift, and no baseline was recorded before this edit to tell" +
        " what it added; wire it as a PreToolUse hook too, with --before-edit (its header has the entry):",
      ...listed(items),
      "Fix what this edit added before continuing. All of it is now recorded in " + BASELINE +
        "; only drift new against it blocks a later edit.",
    )
  }
  process.exit(0)
}

const fresh = items.filter(item => !baseline.has(key(item)))

// The baseline only shrinks: fixed drift leaves it, so drift that comes
// back is new again, and new drift never joins it. A run that checked less
// than the baseline did (a contract newly invalid, a surface newly
// unchecked) leaves it as it is: what that run could not see is not fixed.
if (!fresh.some(item => item.narrows)) {
  const current = new Set(items.map(key))
  save([...baseline].filter(k => current.has(k)))
}
if (fresh.length > 0) {
  block(
    "design-delta verify found drift introduced since the last check:",
    ...listed(fresh),
    "Fix it before continuing; 'npx design-delta verify' has the details.",
  )
}

process.exit(0)
`
}

/**
 * The generated skill: tells an agent working in the consumer repo to run
 * `verify`/`lint --json` and fix what they report before calling a change to
 * a component or its tokens done.
 */
export function renderSkillTemplate() {
  return `---
name: design-delta-verify
description: Check for design-token and component drift with design-delta and fix any findings before finishing a change. Use whenever you edit a component or a design token in this project.
---

# design-delta verify

This project uses \`design-delta\` to keep component code and its design contracts in sync. Before treating a change to a component or its tokens as complete, run:

    npx design-delta verify --json

If the result has \`"ok": false\`, read the \`findings\` it reports — or run \`npx design-delta lint --json\` for static token-convention issues — fix the drift, and re-run \`verify\` until it reports \`"ok": true\`.
`
}

/**
 * The generated linked stub (issue #336): Claude Code never discovers a
 * skill inside `node_modules`, so this is what a consumer keeps discovered
 * — trigger frontmatter plus a pointer to the canonical skill this package
 * ships at `skills/design-delta/SKILL.md`, which versions with the engine
 * and carries the actual instructions. This file contains no engine prose
 * of its own on purpose: nothing here can go stale across an engine
 * upgrade, so re-running `dock`/`init` only ever needs to refresh the link
 * text, never a fact about engine behavior.
 *
 * Its description is the packaged router's (#55): deliberately broad, so
 * every design-delta request lands here and the router sends it to the
 * procedure skill for the task — including one added in a release this
 * project has not re-run `dock` since.
 */
export function renderSkillStubTemplate(packageRoot = PACKAGE_ROOT) {
  return `---
name: design-delta
description: ${packagedDescription(SKILL_STUB_RELATIVE_PATH, packageRoot)}
---

# design-delta

This is a stub — the real instructions live in the installed package and version with it, so read them first:

    node_modules/design-delta/skills/design-delta/SKILL.md

Then read this project's own \`design-delta.json\`, especially its \`_\`-prefixed keys (\`_knownFindings\`, \`_doc\`, …), for the local decisions the canonical file above can't know.

${GENERATED_MARKER} — safe to overwrite, and refreshed by re-running either after an engine upgrade. Delete that line to claim this file as your own: \`init\`/\`dock\` skip a file here that does not carry it.
`
}

/**
 * The generated stub for one packaged procedure skill. Its frontmatter
 * `description` is READ from the packaged skill rather than restated here:
 * the description is what makes an agent reach for the skill, so a second
 * copy would be the one line of this stub that could go stale. Everything
 * else is the same pointer-plus-marker shape `renderSkillStubTemplate` has.
 *
 * @param {string} name a `LINKED_SKILLS` entry
 * @param {string} [packageRoot] where the packaged skill is read from
 */
export function renderPackagedSkillStubTemplate(
  name,
  packageRoot = PACKAGE_ROOT,
) {
  const relative = skillRelativePath(name)
  return `---
name: ${name}
description: ${packagedDescription(relative, packageRoot)}
---

# ${name.replace(/^design-delta-/, "design-delta ")}

This is a stub — the real procedure lives in the installed package and versions with it, so read it first and follow it:

    node_modules/design-delta/${relative}

${GENERATED_MARKER} — safe to overwrite, and refreshed by re-running either after an engine upgrade. Delete that line to claim this file as your own: \`init\`/\`dock\` skip a file here that does not carry it.
`
}

/** Where the section goes: the project root's `AGENTS.md`, never under `--dir`. */
const AGENTS_MD_PATH = "AGENTS.md"
/** The markers around the section `dock` owns in a consumer's `AGENTS.md`. */
export const AGENTS_MD_START = "<!-- design-delta:start -->"
export const AGENTS_MD_END = "<!-- design-delta:end -->"

/**
 * The design-delta section of a consumer's `AGENTS.md` (#151), markers
 * included, ending in one newline. Generic like every template here: it
 * names only `design-delta` commands, the consumer's own `design-delta.json`
 * and the skills this package ships.
 */
export function renderAgentsMdSection() {
  const skills = ["design-delta", ...LINKED_SKILLS].map(
    name => `- \`node_modules/design-delta/${skillRelativePath(name)}\``,
  )
  return `${AGENTS_MD_START}
<!-- Generated by \`design-delta dock\`: re-running it replaces everything between these two markers, so keep your own notes outside them. -->

## design-delta

This project keeps its component code and its design contracts in sync with design-delta. Before treating a change to a component or a design token as complete, run:

    npx design-delta verify --json

If it reports \`"ok": false\`, fix the findings it lists and run it again until it reports \`"ok": true\`. \`npx design-delta lint --json\` reports token-convention issues on their own.

The procedures for design-delta work ship with the installed package and version with it. Read the first one, which names the procedure for each task, then follow that one:

${skills.join("\n")}

Then read this project's \`design-delta.json\`, especially its \`_\`-prefixed keys, for the local decisions those files cannot know.
${AGENTS_MD_END}
`
}

/**
 * Where the section sits in `text`: `{start, end}` with `start` at the start
 * marker's line and `end` past the end marker's line and its line ending,
 * `{start, end: -1}` for a start marker with no end after it, or `null` when
 * there is no start marker. A marker counts only as a line of its own
 * (surrounding whitespace aside): prose that quotes one mid-line, as a note
 * above the section might, is the consumer's text and never a boundary.
 */
function agentsMdSpan(text) {
  let start = -1
  let offset = 0
  while (offset < text.length) {
    const newline = text.indexOf("\n", offset)
    const next = newline === -1 ? text.length : newline + 1
    const line = text.slice(offset, next).trim()
    if (start === -1) {
      if (line === AGENTS_MD_START) start = offset
    } else if (line === AGENTS_MD_END) {
      return { start, end: next }
    }
    offset = next
  }
  return start === -1 ? null : { start, end: -1 }
}

/**
 * The section and where it goes, against `AGENTS.md` as it is now
 * (`null` when there is none). `next` is the whole file with the section in
 * place: everything outside the markers kept byte for byte, a file with no
 * section getting it appended after a blank line, in the file's own line
 * endings.
 *
 * @returns {{action: "up-to-date" | "missing" | "stale" | "broken", next?: string}}
 */
function planAgentsMd(existing) {
  const section = renderAgentsMdSection()
  if (existing === null) return { action: "missing", next: section }
  const crlf = existing.includes("\r\n")
  const own = crlf ? section.replace(/\n/g, "\r\n") : section
  const span = agentsMdSpan(existing)
  if (span === null) {
    const nl = crlf ? "\r\n" : "\n"
    const gap = existing === "" ? "" : existing.endsWith("\n") ? nl : nl + nl
    return { action: "missing", next: existing + gap + own }
  }
  if (span.end === -1) return { action: "broken" }
  const current = existing.slice(span.start, span.end).replace(/\r?\n$/, "")
  if (sameText(current, section.replace(/\n$/, ""))) {
    return { action: "up-to-date" }
  }
  return {
    action: "stale",
    next: existing.slice(0, span.start) + own + existing.slice(span.end),
  }
}

/**
 * Write, or with `check` only report, the section in `root`'s `AGENTS.md`.
 * Writing reports `wrote`, `up-to-date` or `broken`; checking reports what
 * `planAgentsMd` found.
 */
function dockAgentsMd(fs, root, check) {
  const abs = join(root, AGENTS_MD_PATH)
  const plan = planAgentsMd(readIfExists(fs, abs))
  if (check || plan.next === undefined) {
    return { path: AGENTS_MD_PATH, action: plan.action }
  }
  writeFile(fs, abs, plan.next)
  return { path: AGENTS_MD_PATH, action: "wrote" }
}

function readIfExists(fs, path) {
  try {
    return fs.readFileSync(path, "utf8")
  } catch {
    return null
  }
}

function writeFile(fs, path, content) {
  fs.mkdirSync(dirname(path), { recursive: true })
  fs.writeFileSync(path, content)
}

/**
 * Write one generated template under `dir`, skipping the write when the
 * file already holds this content, line endings aside — same overwrite-safe posture
 * `runDock` itself uses. Exported so `init` (issue #336) writes the linked
 * skill stub through this instead of a second scaffold path.
 *
 * `requireMarker` opts a template into the stronger guard the linked stubs
 * need: an existing file that does not contain that literal string is one
 * this package did not generate and does not own, so it is left exactly as
 * it is and reported as `skipped`. Omitting it keeps the plain
 * always-overwrite posture the hook and the verify skill have always had —
 * both live at names this package chose for itself, and adding the guard
 * there would make every existing consumer's `dock` upgrade a no-op.
 *
 * @param {object} fs injectable `node:fs`-shaped object
 * @param {string} root the project root the `dir` is resolved against
 * @param {string} dir the `--dir` value (or default), as given
 * @param {string} relative the path under `dir`: one of the
 *   `*_RELATIVE_PATH` constants above, or `skillRelativePath(name)` for a
 *   `LINKED_SKILLS` stub
 * @param {string} content the rendered template
 * @param {{requireMarker?: string}} [options]
 * @returns {{path: string, action: "wrote" | "up-to-date" | "skipped"}}
 */
export function writeTemplateFile(fs, root, dir, relative, content, options) {
  const dirAbs = isAbsolute(dir) ? dir : join(root, dir)
  const abs = join(dirAbs, relative)
  const existing = readIfExists(fs, abs)
  const path = join(dir, relative)
  if (existing !== null && sameText(existing, content)) {
    return { path, action: "up-to-date" }
  }
  const marker = options?.requireMarker
  if (existing !== null && marker && !existing.includes(marker)) {
    return { path, action: "skipped" }
  }
  writeFile(fs, abs, content)
  return { path, action: "wrote" }
}

/**
 * `--check`'s counterpart to `writeTemplateFile` (#55): what writing would
 * do, without writing. A stub that is `missing` or `stale` is drift a version
 * bump left behind; `skipped` is a consumer-owned file, never drift. `absent`
 * is an `optional` template (the hook and the verify skill, which only `dock`
 * writes and `init` never does) that was never written — not drift either,
 * since a project need not have them; once written, a stale one is.
 *
 * @returns {{path: string, action: "up-to-date" | "stale" | "missing" | "skipped" | "absent"}}
 */
function checkTemplateFile(fs, root, dir, relative, content, options) {
  const dirAbs = isAbsolute(dir) ? dir : join(root, dir)
  const existing = readIfExists(fs, join(dirAbs, relative))
  const path = join(dir, relative)
  if (existing !== null && sameText(existing, content)) {
    return { path, action: "up-to-date" }
  }
  if (existing === null) {
    return { path, action: options?.optional ? "absent" : "missing" }
  }
  const marker = options?.requireMarker
  if (marker && !existing.includes(marker)) return { path, action: "skipped" }
  return { path, action: "stale" }
}

/**
 * Whether two texts differ only in line endings. A checkout can rewrite a
 * committed stub's endings (git's `core.autocrlf`, on by default on Windows,
 * gives it CRLF), and re-running `dock` cannot undo that: git rewrites them
 * again on the next checkout. So `--check` compares the text, not the bytes,
 * or such a project reads `stale` on every run with no way to clear it.
 */
function sameText(a, b) {
  return a.replace(/\r\n/g, "\n") === b.replace(/\r\n/g, "\n")
}

const DRIFT_ACTIONS = new Set(["stale", "missing", "broken"])

const ACTION_LABELS = {
  wrote: "WROTE",
  "up-to-date": "SAME ",
  skipped: "SKIP ",
  stale: "STALE",
  missing: "MISS ",
  absent: "NONE ",
  broken: "BROKE",
}

// Said under a run that found the section's start marker with no end.
const BROKEN_NOTE =
  `BROKE means ${AGENTS_MD_PATH} has \`${AGENTS_MD_START}\` with no ` +
  `\`${AGENTS_MD_END}\` after it, so it was left untouched: add the end ` +
  "marker where the section ends, or delete the start marker, and re-run."

/**
 * The `dock` command that rewrites what `--check` checked: under a
 * non-default `--dir` it has to name that dir, or running it writes the
 * default one and the check stays red.
 */
function dockCommand(dir) {
  if (dir === DEFAULT_DIR) return "npx design-delta dock"
  const arg = /^[\w./-]+$/.test(dir) ? dir : `'${dir.replace(/'/g, "'\\''")}'`
  return `npx design-delta dock --dir ${arg}`
}

// The opening both renderers share: the heading, one line per generated file
// with its action, and BROKEN_NOTE when the AGENTS.md section is broken.
function fileLines(heading, result) {
  const lines = [heading, ""]
  for (const file of [...result.files, result.agentsMd]) {
    lines.push(`  ${ACTION_LABELS[file.action]}  ${file.path}`)
  }
  lines.push("")
  if (result.agentsMd.action === "broken") lines.push(BROKEN_NOTE, "")
  return lines
}

function renderCheckHuman(result) {
  const lines = fileLines(`design-delta dock --check: ${result.dir}`, result)
  // A broken section is the one drift `dock` cannot clear, so the re-run
  // advice is given only when something it can clear is stale or missing;
  // broken alone gets BROKEN_NOTE above and nothing that contradicts it.
  const rewritable = [...result.files, result.agentsMd].some(
    file => file.action === "stale" || file.action === "missing",
  )
  if (result.ok) {
    lines.push(
      "Every generated file is current with the installed design-delta.",
    )
  } else if (rewritable) {
    lines.push(
      `STALE or MISS: run \`${dockCommand(result.dir)}\` to bring the generated ` +
        "files up to date with the installed design-delta, then commit them.",
    )
  } else {
    lines.pop()
  }
  return lines.join("\n") + "\n"
}

function renderHuman(result) {
  const lines = fileLines(
    `design-delta dock: scaffolded into ${result.dir}`,
    result,
  )
  if (result.files.some(file => file.action === "skipped")) {
    lines.push(
      "SKIP means the file already exists and is not one this package " +
        "generated, so it was left untouched. Move it aside and re-run to " +
        "get the generated version.",
    )
    lines.push("")
  }
  if (!result.hookWired) {
    lines.push(
      "The hook is not active until it's wired into your project's " +
        "`.claude/settings.json` — see the comment at the top of the generated " +
        "hook file for the exact PreToolUse and PostToolUse entries to add.",
    )
  }
  return lines.join("\n") + "\n"
}

/**
 * Whether the project's `.claude/settings.json` runs the hook at `dir` after
 * an edit: a `PostToolUse` command naming its path (#309). Read only; a
 * missing file, one that does not parse or an unexpected shape is not wired.
 */
function hookWired(fs, root, dir) {
  const hookPath = hookPathIn(dir)
  let settings
  try {
    settings = JSON.parse(readIfExists(fs, join(root, SETTINGS_PATH)) ?? "")
  } catch {
    return false
  }
  const entries = settings?.hooks?.PostToolUse
  if (!Array.isArray(entries)) return false
  return entries.some(
    entry =>
      Array.isArray(entry?.hooks) &&
      entry.hooks.some(
        hook =>
          typeof hook?.command === "string" && runsPath(hook.command, hookPath),
      ),
  )
}

/**
 * Whether `command` names `path` as a whole word: after the start, a space or
 * a quote, bare, `./` or a project-dir prefix, and before the end, a space or
 * a quote. A substring is not enough: `hooks/x.mjs` sits inside
 * `.claude/hooks/x.mjs`, a different file.
 */
function runsPath(command, path) {
  const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const prefix = String.raw`(?:\.\/|\$\{?CLAUDE_PROJECT_DIR\}?["']?\/)?`
  return new RegExp(
    String.raw`(?:^|[\s"'])` + prefix + escaped + String.raw`(?=$|[\s"'])`,
  ).test(command)
}

function renderJson(result) {
  return JSON.stringify(result, null, 2) + "\n"
}

/**
 * Every linked skill stub, as `{relative, content, options}`: the audit stub
 * and one per packaged procedure skill. `dock` and `init` both write from
 * this one list, each entry guarded by `GENERATED_MARKER`.
 *
 * @param {string} [packageRoot] where the packaged skills are read from
 * @returns {Array<{relative: string, content: string, options: object}>}
 */
export function linkedStubTemplates(packageRoot = PACKAGE_ROOT) {
  return [
    {
      relative: SKILL_STUB_RELATIVE_PATH,
      content: renderSkillStubTemplate(packageRoot),
      // One of the guarded templates — see GENERATED_MARKER above.
      options: { requireMarker: GENERATED_MARKER },
    },
    // Guarded like the stub above: a project may already keep a skill of
    // its own under any of these names.
    ...LINKED_SKILLS.map(name => ({
      relative: skillRelativePath(name),
      content: renderPackagedSkillStubTemplate(name, packageRoot),
      options: { requireMarker: GENERATED_MARKER },
    })),
  ]
}

/**
 * Run the subcommand. Returns the exit code; never calls `process.exit`.
 *
 * @param {string[]} cmdArgv
 * @param {{globalOpts: object, io: {stdout: object, stderr: object}, fs?: object, root?: string, packageRoot?: string}} ctx
 *   `fs`/`root`/`packageRoot` are injectable for tests; production omits them
 *   and gets real `node:fs`, `process.cwd()` and this package's own skills.
 * @returns {number}
 */
export function runDock(cmdArgv, ctx) {
  const { io } = ctx
  const fs = ctx.fs || { mkdirSync, readFileSync, writeFileSync }
  const root = ctx.root || process.cwd()
  const opts = parseCommandFlags("dock", cmdArgv, FLAG_SPEC, io.stderr)
  if (!opts) return 1

  const dir = opts.dir || DEFAULT_DIR

  // A packaged skill whose description cannot be read fails the run naming
  // that skill, before anything is written (#73).
  let stubs
  try {
    stubs = linkedStubTemplates(ctx.packageRoot)
  } catch (error) {
    io.stderr.write(`design-delta dock: ${error.message}\n`)
    return 1
  }

  const templates = [
    {
      relative: HOOK_RELATIVE_PATH,
      content: renderHookTemplate(dir),
      options: { optional: true },
    },
    {
      relative: SKILL_RELATIVE_PATH,
      content: renderSkillTemplate(),
      options: { optional: true },
    },
    ...stubs,
  ]

  if (opts.check) {
    const files = templates.map(({ relative, content, options }) =>
      checkTemplateFile(fs, root, dir, relative, content, options),
    )
    const agentsMd = dockAgentsMd(fs, root, true)
    const ok = ![...files, agentsMd].some(file =>
      DRIFT_ACTIONS.has(file.action),
    )
    const result = { command: "dock", check: true, ok, dir, files, agentsMd }
    io.stdout.write(opts.json ? renderJson(result) : renderCheckHuman(result))
    return ok ? 0 : 1
  }

  const files = templates.map(({ relative, content, options }) =>
    writeTemplateFile(fs, root, dir, relative, content, options),
  )

  const agentsMd = dockAgentsMd(fs, root, false)

  const result = { command: "dock", dir, files, agentsMd }

  io.stdout.write(
    opts.json
      ? renderJson(result)
      : renderHuman({ ...result, hookWired: hookWired(fs, root, dir) }),
  )

  return agentsMd.action === "broken" ? 1 : 0
}
