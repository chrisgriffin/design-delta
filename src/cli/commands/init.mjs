/**
 * init.mjs — the `design-delta init` subcommand (ADR-001 D8, Phase 4): the
 * interactive setup wizard that writes `design-delta.json`.
 *
 *   design-delta init [--yes] [--draft] [--config <path>]
 *
 * Prompts for `design.provider` (ADR-003 Phase 5) alongside the code-side
 * fields below, offering every provider `src/providers/index.mjs` can
 * actually resolve plus an explicit "none" choice that writes no `design`
 * block at all. `design.options` stays out of scope (issue #280): its
 * shape is not defined until a provider declares its own `configSchema`.
 *
 * DETECT, THEN CONFIRM, NEVER SILENTLY ASSERT. `init-detect.mjs` suggests
 * values from real filesystem evidence; every suggestion is prefilled in a
 * prompt the user can edit, and the file gets exactly what the prompts
 * showed. `--yes` accepts every detected/existing value without asking — CI
 * scaffolding, not a way to skip the same decisions silently. With no
 * terminal and no `--yes`, nothing can be confirmed, so `init` exits 1.
 *
 * UPDATE, NEVER OVERWRITE — for `design-delta.json`. Re-running `init`
 * against an existing config reads the RAW file first and merges the
 * wizard's answers into it — `lint`, `rules`, `report`, and everything else a
 * prior run or hand-edit added survive untouched. A file it cannot parse is
 * refused, never replaced. Only
 * `paths.{tokensFile,componentsDir,contractsDir,styleRoots}`,
 * `conventions.cssVarPrefix`, and `design.provider` are ever written to that
 * file by this command.
 *
 * The other files are the linked skill stubs (issue #336): `init` also
 * writes `.claude/skills/design-delta/SKILL.md` and one stub per skill
 * `dock` links, through `dock`'s own templates + writer
 * (`linkedStubTemplates` and `writeTemplateFile` in `./dock.mjs`) — one
 * scaffold path, not two, so a project set up here can find every packaged
 * procedure without also running `dock`. Each write is guarded by `dock`'s
 * `GENERATED_MARKER`, and so is neither this command's merge nor `dock`'s
 * plain overwrite: a file already at one of those paths without the marker
 * is a consumer's own skill, left untouched and reported as `skipped`. `skills/design-delta/` is a name a
 * project may well have used before installing this package.
 *
 * Then the contracts. `init` counts the components no contract covers, asks
 * whether to draft one for each from the code, and says what it could and
 * could not read. The drafting is `scaffold --uncontracted`'s own pass
 * (`draftUncontracted`), which never overwrites a contract. `--yes` alone
 * drafts nothing and says how to: it is also how a set-up project refreshes
 * its skill stubs, and that must not add a contract nobody asked for.
 * `--draft` is the yes to this one question.
 *
 * `@clack/prompts` (ADR-001 D8, decided 2026-07-30: adopted) is
 * INJECTABLE (`opts.prompts`, defaulting to the real module) — the same
 * convention `sources/` uses for `fs`, so a test drives the interactive path
 * with a scripted fake rather than a real TTY.
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs"
import { dirname, join, resolve } from "node:path"

import { toPosixRelative } from "../../core/paths.mjs"
import {
  DEFAULT_CONFIG_PATH,
  DEFAULT_PATHS,
  DEFAULT_CONVENTIONS,
  resolvePaths,
  validateConfig,
} from "../../core/config.mjs"
import {
  DEFAULT_DIR as DEFAULT_DOCK_DIR,
  linkedStubTemplates,
  writeTemplateFile,
} from "./dock.mjs"
import { draftUncontracted, listUncontracted } from "./scaffold.mjs"
import { plural, renderDraftSummary } from "../draft-summary.mjs"
import { detectCssVarPrefix, detectProject } from "../init-detect.mjs"
import { parseCommandFlags } from "../flags.mjs"
import { parseJson } from "../../core/text.mjs"
import { listProviders } from "../../providers/index.mjs"

/** @public read by a dynamic import in __tests__/skills.test.js */
export const FLAG_SPEC = {
  boolean: ["--yes", "--draft"],
}

// The explicit "no design tool" choice — distinct from `undefined` (never
// asked) so a re-run can tell "user picked none" (clears an existing
// `design.provider`) from "field untouched" (existing value survives).
const NONE_PROVIDER = "none"

const SCHEMA = "node_modules/design-delta/schema/config.schema.json"

// The installed schema as an editor looks for it: from the config's own
// folder. A config in a subfolder, or in a workspace whose packages are
// installed at the top, has it in a folder above.
function schemaPath(root, fs) {
  let dir = root
  while (!fs.existsSync(join(dir, SCHEMA))) {
    if (dirname(dir) === dir) return `./${SCHEMA}`
    dir = dirname(dir)
  }
  const path = toPosixRelative(root, join(dir, SCHEMA))
  return dir === root ? `./${path}` : path
}

// ---------------------------------------------------------------------------
// Loading the raw, unresolved existing config (if any) — never the
// `resolveConfig`-defaulted view, which would make every unset field look
// "already there" and get written back as a literal.
// ---------------------------------------------------------------------------

// A file that exists but does not parse (a trailing comma, a comment) is an
// error, never "absent": treating it as absent replaced it, and every rule and
// exemption in it was lost with no warning (#147). `init` cannot merge into
// what it cannot read, so it refuses and the user fixes the file.
function loadRawConfig(path, fs) {
  if (!fs.existsSync(path)) return { config: {} }
  try {
    return { config: parseJson(fs.readFileSync(path, "utf8")) }
  } catch (error) {
    return { error: error.message }
  }
}

// ---------------------------------------------------------------------------
// The answers -> the config PATCH. Only ever `paths.{tokensFile,
// componentsDir,contractsDir,styleRoots}`, `conventions.cssVarPrefix`, and
// `design.provider`; everything else in an existing config is untouched by
// the merge below.
// ---------------------------------------------------------------------------

function buildPatch({
  tokensFile,
  componentsDir,
  contractsDir,
  cssVarPrefix,
  styleRoots,
  designProvider,
}) {
  const patch = { paths: {}, conventions: {} }
  if (tokensFile) patch.paths.tokensFile = tokensFile
  if (componentsDir) patch.paths.componentsDir = componentsDir
  if (contractsDir) patch.paths.contractsDir = contractsDir
  // Travels with cssVarPrefix, never independently — see
  // `init-detect.mjs`'s `detectStyleRoots` docblock: a config that took the
  // suggested prefix without these would scan componentsDir alone at
  // runtime and miss every declaration the prefix suggestion was itself
  // evidence of.
  if (Array.isArray(styleRoots) && styleRoots.length > 0)
    patch.paths.styleRoots = styleRoots
  if (cssVarPrefix) patch.conventions.cssVarPrefix = cssVarPrefix
  // `provider: undefined` on the NONE_PROVIDER branch is deliberate, not a
  // no-op — it clears an existing `design.provider` on merge (below) rather
  // than leaving a stale one in place when the user actively picks "none".
  if (designProvider !== undefined)
    patch.design = {
      provider: designProvider === NONE_PROVIDER ? undefined : designProvider,
    }
  if (Object.keys(patch.paths).length === 0) delete patch.paths
  if (Object.keys(patch.conventions).length === 0) delete patch.conventions
  return patch
}

function mergeConfig(existing, patch, $schema) {
  const merged = {
    ...existing,
    $schema: existing.$schema || $schema,
    ...(patch.paths
      ? { paths: { ...(existing.paths || {}), ...patch.paths } }
      : {}),
    ...(patch.conventions
      ? {
          conventions: {
            ...(existing.conventions || {}),
            ...patch.conventions,
          },
        }
      : {}),
    ...(patch.design
      ? { design: { ...(existing.design || {}), ...patch.design } }
      : {}),
  }
  // A merged `design` left with no defined keys (provider cleared, no
  // pre-existing `options`) writes no block at all — "none" means absent,
  // not `"design": {}`.
  if (
    merged.design &&
    Object.values(merged.design).every(value => value === undefined)
  )
    delete merged.design
  return merged
}

// ---------------------------------------------------------------------------
// Answer resolution — existing config wins over detection (the update-flow
// invariant: re-running init must not silently revert a hand-edited value),
// detection wins over the engine's own generic default.
// ---------------------------------------------------------------------------

function currentOrDetected(existingValue, detectedValue) {
  return existingValue !== undefined ? existingValue : detectedValue
}

// ---------------------------------------------------------------------------
// --yes: accept every current-or-detected value with no prompts at all.
// ---------------------------------------------------------------------------

function resolveYesAnswers(existing, detected) {
  return {
    tokensFile: currentOrDetected(
      existing.paths?.tokensFile,
      detected.tokensFile,
    ),
    componentsDir: currentOrDetected(
      existing.paths?.componentsDir,
      detected.componentsDir,
    ),
    contractsDir: currentOrDetected(
      existing.paths?.contractsDir,
      detected.contractsDir,
    ),
    cssVarPrefix: currentOrDetected(
      existing.conventions?.cssVarPrefix,
      detected.cssVarPrefix,
    ),
    styleRoots: currentOrDetected(
      existing.paths?.styleRoots,
      detected.styleRoots,
    ),
    // No filesystem detection exists for the design provider (unlike the
    // fields above) — the existing value is the only thing to fall back to,
    // "none" otherwise, per the update-flow invariant.
    designProvider: existing.design?.provider ?? NONE_PROVIDER,
  }
}

// ---------------------------------------------------------------------------
// Interactive: one `text` prompt per field, PREFILLED with current-or-detected
// (`initialValue`, which the field shows and Enter submits), the engine
// default as the placeholder when neither exists. Never a `defaultValue`: the
// prompt does not show one, so the wizard wrote values the user never saw
// (#147). Cancellation (Ctrl-C
// mid-wizard) at ANY prompt aborts the whole run — nothing partial is ever
// written.
// ---------------------------------------------------------------------------

const CANCELLED = Symbol("design-delta-init-cancelled")

async function promptText(prompts, { message, initialValue, placeholder }) {
  const answer = await prompts.text({
    message,
    placeholder,
    ...(initialValue ? { initialValue } : {}),
  })
  if (prompts.isCancel(answer)) return CANCELLED
  return answer
}

async function promptSelect(prompts, { message, options, initialValue }) {
  const answer = await prompts.select({ message, options, initialValue })
  if (prompts.isCancel(answer)) return CANCELLED
  return answer
}

function designProviderOptions() {
  return [
    { value: NONE_PROVIDER, label: "None — no design tool" },
    ...listProviders().map(key => ({ value: key, label: key })),
  ]
}

async function resolveInteractiveAnswers(
  prompts,
  existing,
  detected,
  { root, fs },
) {
  prompts.intro("design-delta init")

  const tokensFile = await promptText(prompts, {
    message:
      "Where do your DTCG tokens live? (a JSON file, or a directory of them)",
    initialValue: currentOrDetected(
      existing.paths?.tokensFile,
      detected.tokensFile,
    ),
    placeholder: DEFAULT_PATHS.tokensFile,
  })
  if (tokensFile === CANCELLED) return CANCELLED

  const componentsDir = await promptText(prompts, {
    message: "Where do your components live?",
    initialValue: currentOrDetected(
      existing.paths?.componentsDir,
      detected.componentsDir,
    ),
    placeholder: DEFAULT_PATHS.componentsDir,
  })
  if (componentsDir === CANCELLED) return CANCELLED

  const contractsDir = await promptText(prompts, {
    message: "Where do your contracts live?",
    initialValue: currentOrDetected(
      existing.paths?.contractsDir,
      detected.contractsDir,
    ),
    placeholder: DEFAULT_PATHS.contractsDir,
  })
  if (contractsDir === CANCELLED) return CANCELLED

  // The prefix suggestion is measured against the tokens file and components
  // directory just answered — an empty answer leaves the engine default, so
  // that is what it is measured on — never against what detection proposed
  // before the user corrected it.
  const cssVarPrefix = await promptText(prompts, {
    message: "What prefix do your CSS custom properties use?",
    initialValue: currentOrDetected(
      existing.conventions?.cssVarPrefix,
      detectCssVarPrefix(
        root,
        componentsDir || DEFAULT_PATHS.componentsDir,
        tokensFile || DEFAULT_PATHS.tokensFile,
        fs,
      ),
    ),
    placeholder: DEFAULT_CONVENTIONS.cssVarPrefix,
  })
  if (cssVarPrefix === CANCELLED) return CANCELLED

  // Its own prompt, so it is written only as shown: it travels with
  // cssVarPrefix (see `buildPatch`), and an existing config's own styleRoots
  // still wins over a fresh detection.
  const styleRootsAnswer = await promptText(prompts, {
    message:
      "Which other directories hold stylesheets to scan besides your components? (comma-separated)",
    initialValue: (
      currentOrDetected(existing.paths?.styleRoots, detected.styleRoots) || []
    ).join(", "),
    placeholder: "none",
  })
  if (styleRootsAnswer === CANCELLED) return CANCELLED
  const styleRoots = String(styleRootsAnswer ?? "")
    .split(",")
    .map(root => root.trim())
    .filter(Boolean)

  const designProvider = await promptSelect(prompts, {
    message: "Which design tool do you use?",
    options: designProviderOptions(),
    initialValue: existing.design?.provider ?? NONE_PROVIDER,
  })
  if (designProvider === CANCELLED) return CANCELLED

  return {
    tokensFile,
    componentsDir,
    contractsDir,
    cssVarPrefix,
    styleRoots,
    designProvider,
  }
}

// ---------------------------------------------------------------------------
// Suggested npm scripts — printed, never written to package.json (D8: a
// consumer wires these themselves; this command only ever touches its own
// config file).
// ---------------------------------------------------------------------------

function suggestedScripts() {
  return {
    "drift:audit": "design-delta audit",
    "drift:lint": "design-delta lint",
    "drift:verify": "design-delta verify",
  }
}

/**
 * One line reporting what happened to one linked skill stub. `skipped` is
 * the case worth explaining: the consumer already owns a file at that path,
 * so nothing was written and they need to know the link is not there.
 *
 * @param {{path: string, action: "wrote" | "up-to-date" | "skipped"}} stub
 * @returns {string}
 */
function renderStubLine(stub) {
  if (stub.action !== "skipped") return `${stub.action} ${stub.path}`
  return (
    `skipped ${stub.path} — it already exists and is not generated by ` +
    "design-delta, so it was left untouched. Move it aside and re-run to " +
    "get the linked stub."
  )
}

function renderScripts(scripts) {
  const lines = ['Suggested npm scripts (add to package.json "scripts"):', ""]
  for (const [name, command] of Object.entries(scripts))
    lines.push(`  "${name}": "${command}"`)
  return lines.join("\n") + "\n"
}

// ---------------------------------------------------------------------------
// The contracts: which components have none, and whether to draft them.
// ---------------------------------------------------------------------------

// `listUncontracted`'s worklist for the config about to be written, or
// `{skipped}` naming why there is none to work from.
function listWork(config, root) {
  const { valid, errors } = validateConfig(config)
  if (!valid)
    return { skipped: `the config is not valid: ${errors.join("; ")}` }
  return listUncontracted({ config, root })
}

// The question, asked only when it has something to act on.
function confirmDraft(prompts, { uncontracted }, config) {
  const { componentsDir, contractsDir } = resolvePaths(config)
  return prompts.confirm({
    message:
      `${plural(uncontracted.length, "component")} in ${componentsDir} ` +
      `${uncontracted.length === 1 ? "has" : "have"} no contract. Draft one for each ` +
      `from the code as it is today, in ${contractsDir}?`,
    initialValue: true,
  })
}

// What happened to the contracts, as text: the drafts and their gaps, or why
// there are none.
async function draftAndReport(work, draft, { config, root, bus }) {
  const unread = reason => `No component was read: ${reason}\n`
  if (work.skipped) return unread(work.skipped)
  const { componentsDir } = resolvePaths(config)
  if (work.exported.length === 0)
    return `No component found in ${componentsDir} (${plural(work.files.length, "file")} read), so no contract was drafted.\n`
  if (work.uncontracted.length === 0)
    return `Every component in ${componentsDir} has a contract.\n`
  if (!draft)
    return (
      `No contract yet: ${plural(work.uncontracted.length, "component")} in ${componentsDir}. ` +
      "To draft one, run `design-delta scaffold <Component>`; to draft them all, `design-delta scaffold --uncontracted`.\n"
    )
  const result = await draftUncontracted(work, { config, root, bus })
  return result.skipped
    ? unread(result.skipped)
    : renderDraftSummary(work, result, { config, root })
}

/**
 * Run the subcommand. Returns the exit code; never calls `process.exit`.
 *
 * @param {string[]} cmdArgv
 * @param {{globalOpts: object, io: {stdout: object, stderr: object}, bus?: object, prompts?: object, fs?: object, root?: string, isTTY?: boolean}} ctx
 *   `prompts`/`fs`/`root`/`isTTY` are injectable for tests; production omits
 *   them and gets the real `@clack/prompts`, real `node:fs`, `process.cwd()`,
 *   and whether stdin and stdout are both a terminal.
 * @returns {Promise<number>}
 */
export async function runInit(cmdArgv, ctx) {
  const { io, globalOpts = {}, bus } = ctx
  const fs = ctx.fs || {
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    writeFileSync,
  }
  const cwd = ctx.root || process.cwd()
  const opts = parseCommandFlags("init", cmdArgv, FLAG_SPEC, io.stderr)
  if (!opts) return 1

  // Every path in a config is read from the config's own folder, so that is
  // where they are detected too. The skill stubs belong to the session's.
  const configPath = resolve(cwd, globalOpts.config ?? DEFAULT_CONFIG_PATH)
  const root = dirname(configPath)

  // No terminal means no prompt can be answered: the wizard either hung or
  // exited 0 having written nothing (#147). Refuse before touching anything.
  const isTTY =
    ctx.isTTY ?? Boolean(process.stdin.isTTY && process.stdout.isTTY)
  if (!opts.yes && !isTTY) {
    io.stderr.write(
      "design-delta init: no terminal to prompt on. Run it in a terminal, " +
        "or pass --yes to write the detected values without prompting.\n",
    )
    return 1
  }

  const loaded = loadRawConfig(configPath, fs)
  if (loaded.error) {
    io.stderr.write(
      `design-delta init: cannot parse ${configPath} (${loaded.error}). ` +
        "It was left as it is: fix it or move it aside, then re-run init.\n",
    )
    return 1
  }
  const existing = loaded.config
  const detected = detectProject(
    root,
    {
      contractSuffix: existing.conventions?.contractSuffix,
      tokensFile: existing.paths?.tokensFile,
      componentsDir: existing.paths?.componentsDir,
    },
    fs,
  )

  const prompts = opts.yes
    ? null
    : ctx.prompts || (await import("@clack/prompts"))
  const answers = prompts
    ? await resolveInteractiveAnswers(prompts, existing, detected, { root, fs })
    : resolveYesAnswers(existing, detected)

  // Asked before anything is written, so cancelling here still writes nothing.
  let config
  let work
  let draft = opts.draft
  if (answers !== CANCELLED) {
    config = mergeConfig(existing, buildPatch(answers), schemaPath(root, fs))
    work = listWork(config, root)
    if (prompts && !draft && work.uncontracted?.length > 0)
      draft = await confirmDraft(prompts, work, config)
  }
  if (answers === CANCELLED || prompts?.isCancel(draft)) {
    prompts.cancel("Cancelled — nothing was written.")
    return 1
  }

  // `--config some/nested/path.json` naming a directory that does not exist
  // yet is a normal first run, not an error — create it rather than fail on
  // a plain `writeFileSync`, which never makes parent directories itself.
  // A config that already says all of it keeps its bytes: writing it back
  // would only undo the project's own formatting.
  const changed = JSON.stringify(config) !== JSON.stringify(existing)
  if (changed) {
    fs.mkdirSync(dirname(configPath), { recursive: true })
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n")
  }

  // The linked skill stubs (issue #336) — `dock`'s own templates, written
  // through `dock`'s own writer so there is one scaffold path, not two, and
  // each guarded by `dock`'s marker so an existing file this package did not
  // generate is reported rather than destroyed.
  const stubLines = linkedStubTemplates().map(
    ({ relative, content, options }) =>
      renderStubLine(
        writeTemplateFile(
          fs,
          cwd,
          DEFAULT_DOCK_DIR,
          relative,
          content,
          options,
        ),
      ),
  )

  const contracts = await draftAndReport(work, draft, { config, root, bus })
  if (prompts) {
    prompts.outro(
      `${changed ? "Wrote" : "Nothing to change in"} ${configPath}\n${stubLines.join("\n")}`,
    )
  } else {
    io.stdout.write(
      `design-delta init: ${changed ? "wrote" : "up-to-date"} ${configPath}\n`,
    )
    for (const line of stubLines)
      io.stdout.write(`design-delta init: ${line}\n`)
  }
  io.stdout.write(`\n${contracts}\n${renderScripts(suggestedScripts())}`)

  return 0
}
