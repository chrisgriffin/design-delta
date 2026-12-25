/**
 * verify-checked-nothing.test.js — `verify` fails when it checked nothing
 * (issue #130).
 *
 * A CI gate that passes on an empty run hides every real failure behind it.
 * Each case below is one way `verify` used to exit 0 having compared nothing:
 * no contract loaded, a configured surface skipped, `paths.*` read from the
 * wrong folder, the engine's own `typescript` used in place of the project's,
 * a configured provider with no snapshot, and a blank `--fail-below`.
 */

import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"

import { runAudit } from "../src/cli/commands/audit.mjs"
import { runContracts } from "../src/cli/commands/contracts.mjs"
import { runVerify } from "../src/cli/commands/verify.mjs"
import { resolveRunConfig } from "../src/core/config.mjs"
import {
  extractComponents,
  loadTypeScript,
  resolveTypeScript,
} from "../src/sources/react/extract.mjs"
import { extractJsxComponents } from "../src/sources/react/jsx.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"
import { captureIo } from "./helpers/cli-capture.mjs"
import { installProjectTypeScript } from "./helpers/project-typescript.mjs"

async function run(command, cwd, argv, config) {
  const cap = captureIo()
  const before = process.cwd()
  process.chdir(cwd)
  try {
    const code = await command(argv, {
      io: cap.io,
      globalOpts: config === undefined ? {} : { config },
      bus: null,
    })
    return { code, stdout: cap.stdout(), stderr: cap.stderr() }
  } finally {
    process.chdir(before)
  }
}

// A `typescript` installed in the project itself, reporting `version`. The
// engine must load this one, not its own.
function installProjectCopy(root, version) {
  installProjectTypeScript(root, version, { projectCopy: true })
}

// `command` run from the project's own folder and from its parent, each
// naming the config relative to where it runs, with both JSON answers.
async function fromOwnAndParent(
  project,
  command,
  ownArgv,
  parentArgv = ownArgv,
) {
  const fromOwn = await run(command, project.root, ownArgv, "design-delta.json")
  const fromParent = await run(
    command,
    dirname(project.root),
    parentArgv,
    join(basename(project.root), "design-delta.json"),
  )
  return {
    fromOwn,
    fromParent,
    own: JSON.parse(fromOwn.stdout),
    fromAbove: JSON.parse(fromParent.stdout),
  }
}

describe("verify fails when it checked nothing (#130)", () => {
  let project
  let empty
  afterEach(() => {
    project?.cleanup()
    project = null
    if (empty) rmSync(empty, { recursive: true, force: true })
    empty = null
  })

  describe("1. no contract loaded, or a configured surface skipped, fails", () => {
    it("fails in an empty folder, even with --fail-on review --fail-below 100", async () => {
      empty = mkdtempSync(join(tmpdir(), "design-delta-empty-"))
      const { code, stdout } = await run(runVerify, empty, [
        "--fail-on",
        "review",
        "--fail-below",
        "100",
      ])
      expect(code).toBe(1)
      expect(stdout).toContain(
        "FAIL  contracts not checked: no contract loaded",
      )
      expect(stdout).toContain("verify FAILED")
    })

    it("passes the same empty run under --allow-skipped, still naming the skip", async () => {
      empty = mkdtempSync(join(tmpdir(), "design-delta-empty-"))
      const { code, stdout } = await run(runVerify, empty, [
        "--allow-skipped",
        "--json",
      ])
      expect(code).toBe(0)
      const result = JSON.parse(stdout)
      expect(result.ok).toBe(true)
      expect(result.allowSkipped).toBe(true)
      expect(result.unchecked.map(u => u.surface)).toEqual(["contracts"])
    })

    it("does not report an unchecked surface on a run that checked everything", async () => {
      project = createSyntheticProject({
        rules: { "components/enum-values-mismatch": "off" },
      })
      const { code, stdout } = await run(
        runVerify,
        project.root,
        ["--json"],
        project.configPath,
      )
      expect(JSON.parse(stdout).unchecked).toEqual([])
      expect(code).toBe(0)
    })
  })

  describe("2. paths.* resolve from the config file's folder", () => {
    it("reads the same project from a parent folder as from its own", async () => {
      project = createSyntheticProject()
      const { fromParent, own, fromAbove } = await fromOwnAndParent(
        project,
        runVerify,
        ["--json"],
      )
      expect(own.contracts.checked).toBeGreaterThan(0)
      expect(fromAbove.contracts.checked).toBe(own.contracts.checked)
      expect(fromAbove.findings).toEqual(own.findings)
      expect(fromAbove.unchecked).toEqual([])
      // The synthetic project carries one error-severity drift, so the run
      // from above fails for the real reason, not an empty one.
      expect(fromParent.code).toBe(1)
    })

    it("contracts reads the configured folder from a parent folder as from its own", async () => {
      project = createSyntheticProject()
      const { fromOwn, fromParent, own, fromAbove } = await fromOwnAndParent(
        project,
        runContracts,
        ["--json"],
      )
      expect(own.counts.files).toBeGreaterThan(0)
      expect(fromAbove).toEqual(own)
      expect(fromParent.code).toBe(fromOwn.code)
    })

    it("contracts resolves a typed --dir against the working directory, not the config's folder", async () => {
      project = createSyntheticProject()
      const { fromOwn, fromParent, own, fromAbove } = await fromOwnAndParent(
        project,
        runContracts,
        ["--json", "--dir", "specs"],
        ["--json", "--dir", join(basename(project.root), "specs")],
      )
      expect(own.counts.files).toBeGreaterThan(0)
      expect(fromAbove.contracts).toEqual(own.contracts)
      expect(fromParent.code).toBe(fromOwn.code)
    })

    it("roots the run at the config's folder, or the working directory with none", () => {
      project = createSyntheticProject()
      expect(resolveRunConfig(project.configPath).root).toBe(project.root)
    })
  })

  describe("3. typescript resolves from the project first", () => {
    it("loads the project's own typescript before the engine's", () => {
      project = createSyntheticProject()
      installProjectCopy(project.root, "6.0.0")
      expect(
        loadTypeScript(undefined, { root: project.root }).projectCopy,
      ).toBe(true)
      // With nothing in the project, the engine's own install is the fallback.
      empty = mkdtempSync(join(tmpdir(), "design-delta-empty-"))
      const fallback = loadTypeScript(undefined, { root: empty })
      expect(fallback.projectCopy).toBeUndefined()
      expect(typeof fallback.createProgram).toBe("function")
    })

    it("states a major outside the peer range as a skip", () => {
      project = createSyntheticProject()
      installProjectCopy(project.root, "7.0.2")
      const loaded = resolveTypeScript({ root: project.root })
      expect(loaded.ts).toBeNull()
      expect(loaded.code).toBe("typescript-unsupported-version")
      expect(loaded.message).toContain("typescript 7.0.2")
    })

    it("fails verify on that skip, naming components and anatomy", async () => {
      project = createSyntheticProject({
        rules: { "components/enum-values-mismatch": "off" },
      })
      installProjectCopy(project.root, "7.0.2")
      const { code, stdout } = await run(
        runVerify,
        project.root,
        [],
        project.configPath,
      )
      expect(code).toBe(1)
      expect(stdout).toMatch(
        /FAIL {2}components not checked: typescript 7\.0\.2 is outside the supported range/,
      )
      expect(stdout).toMatch(/FAIL {2}anatomy not checked: typescript 7\.0\.2/)
    })

    it("does not skip either extractor on an empty file list, whatever typescript is", () => {
      project = createSyntheticProject()
      installProjectCopy(project.root, "7.0.2")
      const components = extractComponents([], { root: project.root })
      expect(components.skipped).toBe(false)
      expect(components.ok).toBe(true)
      expect(components.components).toEqual([])
      const anatomy = extractJsxComponents([], { root: project.root })
      expect(anatomy.skipped).toBe(false)
      expect(anatomy.ok).toBe(true)
      expect(anatomy.components).toEqual([])
      // The same with no typescript the engine can find at all.
      const none = { root: project.root, tsModuleName: "no-such-typescript" }
      expect(extractComponents([], none).skipped).toBe(false)
      expect(extractJsxComponents([], none).skipped).toBe(false)
    })

    it("does not fail verify on a typescript skip when there is no component file", async () => {
      project = createSyntheticProject({
        rules: { "components/enum-values-mismatch": "off" },
      })
      installProjectCopy(project.root, "7.0.2")
      const componentsDir = join(
        project.root,
        project.config.paths.componentsDir,
      )
      for (const entry of readdirSync(componentsDir, { recursive: true }))
        if (String(entry).endsWith(".tsx"))
          rmSync(join(componentsDir, String(entry)))
      const { stdout } = await run(
        runVerify,
        project.root,
        ["--json"],
        project.configPath,
      )
      const surfaces = JSON.parse(stdout).unchecked.map(u => u.surface)
      expect(surfaces).not.toContain("components")
      expect(surfaces).not.toContain("anatomy")
    })
  })

  describe("4. a provider with a missing snapshot is a diagnostic", () => {
    it("reports the missing snapshot and fails verify on it", async () => {
      project = createSyntheticProject({
        design: { provider: "figma" },
        rules: { "components/enum-values-mismatch": "off" },
      })
      rmSync(project.paths.designComponentsFile)
      rmSync(project.paths.designTokensFile)

      const audit = await run(
        runAudit,
        project.root,
        ["--json"],
        project.configPath,
      )
      const codes = JSON.parse(audit.stdout).diagnostics.map(d => d.code)
      expect(codes).toContain("design-snapshot-missing")
      expect(codes).toContain("design-token-snapshot-missing")

      const verify = await run(runVerify, project.root, [], project.configPath)
      expect(verify.code).toBe(1)
      expect(verify.stdout).toMatch(
        /FAIL {2}design \(components\) not checked: no design-components\.json/,
      )
      expect(verify.stdout).toMatch(
        /FAIL {2}design \(tokens\) not checked: no design-tokens\.json/,
      )
      expect(verify.stdout).toContain(
        "run `design-delta gather` then `design-delta ingest` to write it",
      )
      expect(verify.stdout).toContain(
        "run `design-delta gather --tokens` then `design-delta ingest --tokens` to write it",
      )
    })

    // The smallest case of issue #227: a provider, `files` as given, one
    // contract with `sources.design` as given (none by default).
    function providerWithFiles(
      files,
      { design, command = runVerify, argv = [] } = {},
    ) {
      empty = mkdtempSync(join(tmpdir(), "design-delta-nofile-"))
      const write = (path, body) => {
        mkdirSync(dirname(join(empty, path)), { recursive: true })
        writeFileSync(join(empty, path), body)
      }
      write(
        "design-delta.json",
        JSON.stringify({
          design: { provider: "figma", files },
          paths: { componentsDir: "components", contractsDir: "components" },
        }),
      )
      write("components/box/box.tsx", "export const Box = () => <div />\n")
      write(
        "components/box/box.contract.json",
        JSON.stringify({
          id: "box",
          title: "Box",
          status: "published",
          sources: {
            code: { path: "components/box/box.tsx" },
            ...(design === undefined ? {} : { design }),
          },
          props: {},
        }),
      )
      return run(command, empty, argv, "design-delta.json")
    }

    it("a provider with no design file says to name one, never to gather (#227)", async () => {
      const verify = await providerWithFiles([])
      expect(verify.code).toBe(1)
      expect(verify.stdout).not.toContain("design-delta gather")
      expect(verify.stdout).not.toContain("design-delta ingest")
      for (const surface of ["components", "tokens"])
        expect(verify.stdout).toContain(
          `FAIL  design (${surface}) not checked: no design file to gather:`,
        )
      expect(verify.stdout).toContain(
        "name one in `design.files` or a contract's `sources.design`, or remove the `design` block",
      )
    })

    it("a provider with no design file in a contract but one in design.files keeps the gather advice (#227)", async () => {
      const verify = await providerWithFiles(["FILEKEY"])
      expect(verify.code).toBe(1)
      expect(verify.stdout).toContain(
        "run `design-delta gather` then `design-delta ingest` to write it",
      )
      expect(verify.stdout).not.toContain("no design file to gather")
    })

    it("a tokens-only audit reads the contracts' design files too (#227)", async () => {
      const audit = await providerWithFiles([], {
        design: { fileKey: "K", nodeId: "1:2" },
        command: runAudit,
        argv: ["--tokens"],
      })
      const out = audit.stdout + audit.stderr
      expect(out).toContain(
        "run `design-delta gather --tokens` then `design-delta ingest --tokens` to write it",
      )
      expect(out).not.toContain("no design file to gather")
    })

    it("a tokens-only audit with no design file anywhere says to name one (#227)", async () => {
      const audit = await providerWithFiles([], {
        command: runAudit,
        argv: ["--tokens"],
      })
      const out = audit.stdout + audit.stderr
      expect(out).toContain("no design file to gather")
      expect(out).not.toContain("design-delta gather --tokens")
    })

    it("stays silent when no provider is configured", async () => {
      project = createSyntheticProject()
      rmSync(project.paths.designComponentsFile)
      const audit = await run(
        runAudit,
        project.root,
        ["--json"],
        project.configPath,
      )
      const codes = JSON.parse(audit.stdout).diagnostics.map(d => d.code)
      expect(codes).not.toContain("design-snapshot-missing")
    })
  })

  describe("5. --fail-below accepts only an integer from 0 to 100", () => {
    it.each(["", " ", "1e2", "50.0", "-1", "101", "abc"])(
      "rejects %j",
      async value => {
        empty = mkdtempSync(join(tmpdir(), "design-delta-empty-"))
        const { code, stderr } = await run(runVerify, empty, [
          "--fail-below",
          value,
        ])
        expect(code).toBe(1)
        expect(stderr).toContain("invalid --fail-below")
      },
    )
  })
})
