/**
 * cov-cli-audit.test.js — `audit` paths the `cli-audit*` suites leave open,
 * each through a real project on disk: `--contract` naming a contract that
 * failed to load in several ways or with nothing loaded at all, a
 * diagnostic with no file in the human report, the token-parity line, a
 * contract with no code sources, a declared binding the design comparison
 * skips, an invalid design snapshot, and the default config path a run with
 * no `--config` names in its diagnostics.
 *
 * The design provider is named through `listProviders()`, never spelled out
 * here: only a provider's own tests may name one.
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { contractScope, runAudit } from "../src/cli/commands/audit.mjs"
import { listProviders } from "../src/providers/index.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"

const PROVIDER = { design: { provider: listProviders()[0] } }

let project
afterEach(() => project?.cleanup())

async function audit(argv, { globalOpts, withGlobalOpts = true } = {}) {
  const out = []
  const err = []
  const cwd = process.cwd()
  process.chdir(project.root)
  try {
    const code = await runAudit(argv, {
      io: {
        stdout: { write: c => (out.push(c), true) },
        stderr: { write: c => (err.push(c), true) },
      },
      ...(withGlobalOpts
        ? { globalOpts: globalOpts ?? { config: project.configPath } }
        : {}),
    })
    return { code, stdout: out.join(""), stderr: err.join("") }
  } finally {
    process.chdir(cwd)
  }
}

const contractsDir = () => project.paths.contractsDir
const writeContract = (name, text) =>
  writeFileSync(join(contractsDir(), name), text)

// A project-local `typescript` outside the supported range: the components
// census is skipped with a diagnostic that names no file.
function unsupportedTypeScript() {
  const dir = join(project.root, "node_modules", "typescript")
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: "typescript", version: "1.0.0", main: "index.js" }),
  )
  writeFileSync(
    join(dir, "index.js"),
    'module.exports = { version: "1.0.0" }\n',
  )
}

describe("contractScope", () => {
  it("matches only the id and its elements when the contract names no code", () => {
    const inScope = contractScope({ id: "plain", contract: {} })
    expect(inScope({ entity: "plain" })).toBe(true)
    expect(inScope({ entity: "plain.root" })).toBe(true)
    expect(inScope({ entity: "src/ui/plain.tsx" })).toBe(false)
  })
})

describe("audit --contract", () => {
  it("names every file that failed to load under that id, once each, and no other", async () => {
    project = createSyntheticProject()
    // Not JSON, so matched by its file name.
    writeContract("ghost.spec.json", "{ not json")
    // Declares the id, and fails the schema more than once.
    writeContract(
      "haunt.spec.json",
      JSON.stringify({ id: "ghost", title: 5, notAField: true }),
    )
    // Not JSON, and named for nothing asked about.
    writeContract("other.spec.json", "{ not json")

    const { code, stdout, stderr } = await audit([
      "--json",
      "--contract",
      "ghost",
    ])
    expect(code).toBe(1)
    expect(stdout).toBe("")
    const [first, ...rest] = stderr.trimEnd().split("\n")
    expect(first).toBe(
      'design-delta audit: contract "ghost" failed to load (specs/ghost.spec.json, specs/haunt.spec.json); loaded: badge, field',
    )
    expect(rest.length).toBeGreaterThanOrEqual(3)
    for (const line of rest)
      expect(line).toMatch(
        /^ {2}specs\/(ghost|haunt)\.spec\.json: \[[a-z-]+\] /,
      )
    expect(stderr).not.toContain("other.spec.json")
  })

  it("says none are loaded when no contract loaded at all", async () => {
    project = createSyntheticProject()
    rmSync(contractsDir(), { recursive: true, force: true })
    const { code, stderr } = await audit(["--contract", "badge"])
    expect(code).toBe(1)
    expect(stderr).toBe(
      'design-delta audit: no contract with id "badge"; loaded: none\n',
    )
  })
})

describe("the human report", () => {
  it("lists a diagnostic that names no file without a location", async () => {
    project = createSyntheticProject()
    unsupportedTypeScript()
    const { stdout } = await audit(["--components"])
    expect(stdout).toMatch(
      /\n\d+ diagnostic\(s\):\n(?:.*\n)* {2}\[typescript-unsupported-version\] typescript 1\.0\.0 is outside the supported range/,
    )
  })

  it("states token parity when the design token census ran", async () => {
    project = createSyntheticProject(PROVIDER)
    const json = JSON.parse((await audit(["--json"])).stdout)
    const parity = json.counts.tokenParity
    expect(parity).toBeDefined()
    const { stdout } = await audit([])
    expect(stdout).toContain(
      `\n  token parity: ${parity.matched} matched, ${parity.mismatched} mismatched, ${parity.ambiguous} ambiguous, ${parity.designOnly} design-only, ${parity.codeOnly} code-only\n`,
    )
  })
})

describe("a contract with no code sources", () => {
  it("is loaded and styles-checked without a style file to census", async () => {
    project = createSyntheticProject()
    writeContract(
      "plain.spec.json",
      JSON.stringify({ id: "plain", title: "Plain" }),
    )
    const { code, stdout } = await audit(["--styles", "--json"])
    const result = JSON.parse(stdout)
    expect(code).toBe(0)
    expect(result.counts.contracts).toBe(3)
    expect(result.counts.styleFiles).toBe(2)
    expect(result.diagnostics).toEqual([])
  })
})

describe("the design bindings comparison", () => {
  it("states a declared binding it did not compare, in --json and the human report", async () => {
    project = createSyntheticProject({
      ...PROVIDER,
      tokens: {
        acme: {
          space: {
            none: { $type: "dimension", $value: { value: 0, unit: "px" } },
          },
        },
      },
    })
    const file = project.paths.components.field.contract
    const contract = JSON.parse(readFileSync(file, "utf8"))
    contract.styles.root.base.gap = { token: "acme.space.none" }
    writeFileSync(file, JSON.stringify(contract))

    const expected =
      '1 declared binding(s) not compared — e.g. "acme.space.none" resolves to zero, and an unset value binds no variable in the design tool'
    const { stdout } = await audit(["--json"])
    expect(JSON.parse(stdout).skipped.designBindings).toBe(expected)
    expect((await audit([])).stdout).toContain(
      `\n  designBindings check skipped: ${expected}\n`,
    )
  })
})

describe("design-side diagnostics", () => {
  it("names the design components snapshot when it fails the provider's schema", async () => {
    project = createSyntheticProject(PROVIDER)
    writeFileSync(
      project.paths.designComponentsFile,
      JSON.stringify({ components: "not a list" }),
    )
    const { stdout } = await audit(["--json"])
    const diagnostic = JSON.parse(stdout).diagnostics.find(
      d => d.code === "design-snapshot-invalid",
    )
    expect(diagnostic).toEqual(
      expect.objectContaining({ file: "snap/design-components.json" }),
    )
    expect(diagnostic.message).toBeTruthy()
  })

  it("names the default config file for an unknown provider when no --config was given", async () => {
    project = createSyntheticProject({ design: { provider: "no-such-tool" } })
    const { stdout } = await audit(["--json"], { withGlobalOpts: false })
    expect(JSON.parse(stdout).diagnostics).toContainEqual(
      expect.objectContaining({
        code: "design-provider-invalid",
        file: "design-delta.json",
        message: expect.stringContaining(
          '"no-such-tool" is not a known provider',
        ),
      }),
    )
  })

  it("names the default config file for design options the provider rejects", async () => {
    project = createSyntheticProject({
      design: { ...PROVIDER.design, options: { notAnOption: true } },
    })
    const { stdout } = await audit(["--json"], { globalOpts: {} })
    expect(JSON.parse(stdout).diagnostics).toContainEqual(
      expect.objectContaining({
        code: "design-options-invalid",
        file: "design-delta.json",
      }),
    )
  })
})
