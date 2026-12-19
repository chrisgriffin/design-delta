/**
 * scaffold-validates.test.js — issue #136: `scaffold` writes only contracts
 * that validate, and the contract schema accepts the prop names and token
 * ids real code uses.
 *
 * - scaffold validates the drafted contract with the loader's own checks
 *   before writing, and writes nothing when it fails
 * - a prop key may carry `-` and `_` after its first character
 * - a token ref is any non-empty dot path
 * - scaffold refuses an id or a code path another contract already holds,
 *   wherever that contract sits under the contracts directory
 */

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { runScaffold } from "../src/cli/commands/scaffold.mjs"
import { loadContract, validateContract } from "../src/spec/contracts.mjs"
import { CONTRACT_SCHEMA_VERSION } from "../src/spec/contracts.mjs"
import {
  createSyntheticProject,
  SYNTHETIC_PATHS,
} from "./helpers/synthetic-project.mjs"

function fakeStream() {
  const writes = []
  return { stream: { write: chunk => writes.push(chunk) }, writes }
}

async function runCapture(cmdArgv, { config }) {
  const { stream: stdout, writes: stdoutWrites } = fakeStream()
  const { stream: stderr, writes: stderrWrites } = fakeStream()
  const code = await runScaffold(cmdArgv, {
    globalOpts: { config },
    io: { stdout, stderr },
    bus: undefined,
  })
  return { code, stdout: stdoutWrites.join(""), stderr: stderrWrites.join("") }
}

// Awaiting `fn` inside `try` keeps the temp project alive until it settles.
async function withProject(components, fn) {
  const project = createSyntheticProject({ components })
  const originalCwd = process.cwd()
  process.chdir(project.root)
  try {
    return await fn(project)
  } finally {
    process.chdir(originalCwd)
    project.cleanup()
  }
}

const contractsDir = project => join(project.root, SYNTHETIC_PATHS.contractsDir)

function contractFiles(project) {
  const dir = contractsDir(project)
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter(file => file.endsWith(".spec.json"))
    .sort()
}

function minimalContract(overrides = {}) {
  return {
    schemaVersion: CONTRACT_SCHEMA_VERSION,
    id: "button",
    title: "Button",
    status: "draft",
    sources: { code: { path: "src/ui/elsewhere/elsewhere.tsx" } },
    props: {},
    ...overrides,
  }
}

const BUTTON_TSX = `export type ButtonProps = {
  label: string
  "aria-label"?: string
  "data-testid"?: string
  UNSAFE_className?: string
}

export function Button({ label }: ButtonProps) {
  return null
}
`

const LEGACY_TSX = `export type LegacyProps = {
  label: string
}

export function Legacy_Button({ label }: LegacyProps) {
  return null
}
`

const button = { name: "button", dir: "button", tsx: BUTTON_TSX }
const legacy = { name: "legacy-button", dir: "legacy", tsx: LEGACY_TSX }

describe("contract schema — names real code uses (#136)", () => {
  it.each(["aria-label", "data-testid", "UNSAFE_className", "on_change"])(
    "accepts the prop key %s",
    key => {
      const contract = minimalContract({
        props: { [key]: { type: "string", required: false } },
      })
      expect(validateContract(contract).diagnostics).toEqual([])
    },
  )

  it.each(["-label", "1label"])("still refuses the prop key %s", key => {
    const contract = minimalContract({
      props: { [key]: { type: "string", required: false } },
    })
    expect(validateContract(contract).ok).toBe(false)
  })

  const tokenContract = token =>
    minimalContract({
      sources: {
        code: {
          path: "src/ui/elsewhere/elsewhere.tsx",
          styles: "src/ui/elsewhere/elsewhere.styles.scss",
        },
      },
      anatomy: { root: { type: "container" } },
      styles: { root: { base: { color: { token } } } },
    })

  it.each(["brand", "color.text_primary", "color.fg.default", "space.2_5"])(
    "accepts the token ref %s",
    token => {
      expect(validateContract(tokenContract(token)).diagnostics).toEqual([])
    },
  )

  it.each(["", ".brand", "color..fg", "color."])(
    "still refuses the token ref %j",
    token => {
      const { diagnostics } = validateContract(tokenContract(token))
      expect(diagnostics.map(diag => diag.path)).toContain(
        "styles.root.base.color.token",
      )
    },
  )
})

describe("scaffold — writes only contracts that validate (#136)", () => {
  it("drafts aria-label, data-testid and UNSAFE_className props into a contract the loader accepts", async () => {
    await withProject([button], async project => {
      const { code, stderr } = await runCapture(["Button"], {
        config: project.configPath,
      })
      expect(stderr).toBe("")
      expect(code).toBe(0)
      const file = join(contractsDir(project), "button.spec.json")
      const loaded = loadContract(file)
      expect(loaded.diagnostics).toEqual([])
      expect(Object.keys(loaded.contract.props).sort()).toEqual([
        "UNSAFE_className",
        "aria-label",
        "data-testid",
        "label",
      ])
    })
  })

  it("refuses a component whose drafted contract fails validation, names why, and writes nothing", async () => {
    await withProject([legacy], async project => {
      const { code, stdout, stderr } = await runCapture(["--uncontracted"], {
        config: project.configPath,
      })
      expect(code).toBe(0)
      expect(stdout).not.toMatch(/wrote/)
      expect(stderr).toMatch(
        /skipping "Legacy_Button" — the drafted contract does not validate/,
      )
      expect(contractFiles(project)).toEqual([])
    })
  })

  it("a rerun after a refusal refuses the same way instead of saying a file already exists", async () => {
    await withProject([legacy], async project => {
      await runCapture(["--uncontracted"], { config: project.configPath })
      const { stderr } = await runCapture(["--uncontracted"], {
        config: project.configPath,
      })
      expect(stderr).not.toMatch(/already exists/)
      expect(stderr).toMatch(/does not validate/)
    })
  })
})

describe("scaffold — refuses an id or code path another contract holds (#136)", () => {
  it("refuses a title whose id a contract in a subfolder already declares", async () => {
    await withProject([button], async project => {
      const nested = join(contractsDir(project), "nested")
      mkdirSync(nested, { recursive: true })
      writeFileSync(
        join(nested, "button.spec.json"),
        JSON.stringify(minimalContract()),
      )
      const { code, stderr } = await runCapture(["Button"], {
        config: project.configPath,
      })
      expect(code).toBe(1)
      expect(stderr).toMatch(/id "button" is already declared by .*nested/)
      expect(contractFiles(project)).toEqual([
        join("nested", "button.spec.json"),
      ])
    })
  })

  it("refuses a component whose code path another contract already claims", async () => {
    await withProject([button], async project => {
      mkdirSync(contractsDir(project), { recursive: true })
      writeFileSync(
        join(contractsDir(project), "primary-button.spec.json"),
        JSON.stringify(
          minimalContract({
            id: "primary-button",
            title: "PrimaryButton",
            sources: { code: { path: "src/ui/button/button.tsx" } },
          }),
        ),
      )
      const { code, stderr } = await runCapture(["Button"], {
        config: project.configPath,
      })
      expect(code).toBe(1)
      expect(stderr).toMatch(
        /src\/ui\/button\/button\.tsx is already claimed by .*primary-button\.spec\.json/,
      )
      expect(contractFiles(project)).toEqual(["primary-button.spec.json"])
    })
  })

  it("refuses an id a contract that fails to load still declares", async () => {
    await withProject([button], async project => {
      const nested = join(contractsDir(project), "nested")
      mkdirSync(nested, { recursive: true })
      // Valid id, invalid otherwise: the id is still taken.
      writeFileSync(
        join(nested, "button.spec.json"),
        JSON.stringify(minimalContract({ status: "not-a-status" })),
      )
      const { code, stderr } = await runCapture(["Button"], {
        config: project.configPath,
      })
      expect(code).toBe(1)
      expect(stderr).toMatch(/id "button" is already declared/)
    })
  })
})
