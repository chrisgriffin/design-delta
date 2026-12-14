/**
 * walk-and-read.test.js — issue #135: file walks skip `node_modules` and
 * dot-directories, read failures become diagnostics, contract paths are
 * normalized at load, and a leading BOM is stripped from every JSON input.
 *
 * One case per reproduction in the issue. EACCES is driven through an
 * injected fs: a test run as root can read a mode-000 folder.
 */

import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import * as realFs from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { runAudit } from "../src/cli/commands/audit.mjs"
import { detectTokensFile } from "../src/cli/init-detect.mjs"
import { loadConfig } from "../src/core/config.mjs"
import {
  collectFilesSorted,
  normalizeRelativePath,
} from "../src/core/paths.mjs"
import { parseJson, stripBom } from "../src/core/text.mjs"
import { censusCssVars, censusTokens } from "../src/sources/code.mjs"
import { findComponentFiles } from "../src/sources/react/extract.mjs"
import { uncensusedStyleFiles } from "../src/sources/styles.mjs"
import { loadContracts } from "../src/spec/contracts.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"

const BOM = "﻿"

async function audit(project) {
  const out = []
  const err = []
  const io = {
    stdout: { write: c => (out.push(c), true) },
    stderr: { write: c => (err.push(c), true) },
  }
  const cwd = process.cwd()
  process.chdir(project.root)
  try {
    const code = await runAudit(["--json", "--code-only"], {
      io,
      globalOpts: { config: project.configPath },
      bus: null,
    })
    return {
      code,
      result: JSON.parse(out.join("") || "null"),
      stderr: err.join(""),
    }
  } finally {
    process.chdir(cwd)
  }
}

const ruleIds = result =>
  result.findings.map(f => `${f.ruleId} ${f.entity}`).sort()
const codes = result => result.diagnostics.map(d => d.code)

function editJson(path, edit) {
  const doc = JSON.parse(readFileSync(path, "utf8"))
  edit(doc)
  writeFileSync(path, JSON.stringify(doc, null, 2))
}

function prependBom(path) {
  writeFileSync(path, BOM + readFileSync(path, "utf8"))
}

describe("issue #135: one walker skips node_modules and dot-directories, and paths.ignore adds more", () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "dd-walk-"))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const touch = rel => {
    mkdirSync(join(dir, rel, ".."), { recursive: true })
    writeFileSync(join(dir, rel), "x")
  }
  const walk = (options = {}) =>
    collectFilesSorted(dir, [".tsx"], realFs, { root: dir, ...options }).map(
      f => f.slice(dir.length + 1),
    )

  it("never enters node_modules or a dot-directory", () => {
    touch("ui/button.tsx")
    touch("ui/node_modules/dep/dep.tsx")
    touch("node_modules/top.tsx")
    touch(".cache/cached.tsx")
    touch("ui/.hidden/inner.tsx")
    expect(walk()).toEqual(["ui/button.tsx"])
  })

  it("skips each paths.ignore entry, a directory or a file, in any spelling", () => {
    touch("ui/button.tsx")
    touch("ui/vendor/lib.tsx")
    touch("ui/legacy.tsx")
    expect(walk({ ignore: ["./ui/vendor/", "ui/legacy.tsx"] })).toEqual([
      "ui/button.tsx",
    ])
  })

  it("is the walk the React adapter discovers components with", () => {
    touch("src/ui/button/button.tsx")
    touch("src/ui/node_modules/dep/dep.tsx")
    touch("src/ui/vendor/lib.tsx")
    const { files, diagnostics } = findComponentFiles(
      { paths: { componentsDir: "src/ui", ignore: ["src/ui/vendor"] } },
      { root: dir },
    )
    expect(files.map(f => f.slice(dir.length + 1))).toEqual([
      "src/ui/button/button.tsx",
    ])
    expect(diagnostics).toEqual([])
  })

  it("a dependency under componentsDir/**/node_modules adds no finding to the audit", async () => {
    const project = createSyntheticProject()
    try {
      const before = await audit(project)
      const dep = join(project.root, "src/ui/node_modules/dep")
      mkdirSync(dep, { recursive: true })
      writeFileSync(
        join(dep, "dep.tsx"),
        "export function Dep() { return <div style={{ color: 'var(--acme-nope)' }} /> }\n",
      )
      writeFileSync(join(dep, "dep.styles.scss"), ".x { --acme-extra: 1px; }\n")
      const after = await audit(project)
      expect(ruleIds(after.result)).toEqual(ruleIds(before.result))
      expect(after.code).toBe(before.code)
    } finally {
      project.cleanup()
    }
  })

  it("an audit skips a component under paths.ignore", async () => {
    const project = createSyntheticProject()
    try {
      const before = await audit(project)
      const vendored = join(project.root, "src/ui/vendored")
      mkdirSync(vendored, { recursive: true })
      writeFileSync(
        join(vendored, "extra.tsx"),
        "export function Extra() { return <div /> }\n",
      )
      const after = await audit(project)
      expect(ruleIds(after.result)).toEqual(ruleIds(before.result))
    } finally {
      project.cleanup()
    }
  })
})

describe("issue #135: every read or stat failure is a diagnostic naming the path and the config key", () => {
  let project
  beforeEach(() => {
    project = createSyntheticProject()
  })
  afterEach(() => project.cleanup())

  it("a dangling symlink", async () => {
    symlinkSync(
      join(project.root, "nowhere.tsx"),
      join(project.root, "src/ui/dangling.tsx"),
    )
    const { result } = await audit(project)
    expect(result.diagnostics).toContainEqual({
      code: "path-unreadable",
      file: "src/ui/dangling.tsx",
      key: "paths.componentsDir",
      message: expect.stringContaining("ENOENT"),
    })
  })

  it("a symlink to a directory (the pnpm shape) is reported and not followed", async () => {
    mkdirSync(join(project.root, "elsewhere"))
    writeFileSync(join(project.root, "elsewhere/x.tsx"), "export const x = 1\n")
    symlinkSync(
      join(project.root, "elsewhere"),
      join(project.root, "src/ui/linked.css"),
    )
    const { result } = await audit(project)
    const found = result.diagnostics.filter(d => d.code === "path-not-followed")
    expect(found).toEqual([
      {
        code: "path-not-followed",
        file: "src/ui/linked.css",
        key: "paths.componentsDir",
        message: expect.stringContaining("paths.ignore"),
      },
    ])
  })

  it("a paths.* key naming a file, and no token-unemitted for the root it could not see", async () => {
    editJson(project.configPath, config => {
      config.paths.styleRoots = ["src/ui/field/field.tsx"]
    })
    const { result } = await audit(project)
    expect(result.diagnostics).toContainEqual({
      code: "path-not-directory",
      file: "src/ui/field/field.tsx",
      key: "paths.styleRoots",
      message: expect.stringContaining("is a file, not a directory"),
    })
    expect(result.findings.map(f => f.ruleId)).not.toContain(
      "tokens/token-unemitted",
    )
  })

  it("an unreadable subfolder (EACCES)", () => {
    const fs = {
      ...realFs,
      readdirSync(path, options) {
        if (path.endsWith("field")) {
          const err = new Error(`EACCES: permission denied, scandir '${path}'`)
          err.code = "EACCES"
          throw err
        }
        return realFs.readdirSync(path, options)
      },
    }
    const { files, diagnostics } = findComponentFiles(
      loadConfig(project.configPath),
      { root: project.root, fs },
    )
    expect(files.map(f => f.slice(project.root.length + 1))).toEqual([
      "src/ui/badge/badge.tsx",
    ])
    expect(diagnostics).toEqual([
      {
        code: "path-unreadable",
        file: "src/ui/field",
        key: "paths.componentsDir",
        message: expect.stringContaining("EACCES"),
      },
    ])
  })

  it("an unreadable contracts folder fails the contract load, never the process", () => {
    const fs = {
      ...realFs,
      readdirSync(path, options) {
        if (path.endsWith("specs")) throw new Error("EACCES: permission denied")
        return realFs.readdirSync(path, options)
      },
    }
    const config = loadConfig(project.configPath)
    const loaded = loadContracts(config, { root: project.root, fs })
    expect(loaded.ok).toBe(false)
    expect(loaded.diagnostics).toEqual([
      expect.objectContaining({
        code: "path-unreadable",
        file: "specs",
        key: "paths.contractsDir",
      }),
    ])
  })

  it("a walked file that cannot be read", () => {
    const fs = {
      ...realFs,
      readFileSync(path, encoding) {
        if (String(path).endsWith("badge.tsx"))
          throw new Error("EACCES: permission denied")
        return realFs.readFileSync(path, encoding)
      },
    }
    const config = loadConfig(project.configPath)
    const census = censusCssVars(config, { root: project.root, fs })
    expect(census.diagnostics).toEqual([
      {
        code: "read-error",
        file: "src/ui/badge/badge.tsx",
        key: "paths.componentsDir",
        message: expect.stringContaining("EACCES"),
      },
    ])
    expect(census.vars.length).toBeGreaterThan(0)
  })
})

describe("issue #135: contract paths are normalized at load, and a declared style file with no census entry is a diagnostic", () => {
  it("normalizes one spelling of a path", () => {
    expect(normalizeRelativePath("./ui/button/button.css")).toBe(
      "ui/button/button.css",
    )
    expect(normalizeRelativePath("ui//button/./button.css")).toBe(
      "ui/button/button.css",
    )
    expect(normalizeRelativePath("ui\\button\\button.css")).toBe(
      "ui/button/button.css",
    )
    expect(normalizeRelativePath("/repo/ui/button.css", "/repo")).toBe(
      "ui/button.css",
    )
    expect(normalizeRelativePath("/elsewhere/button.css", "/repo")).toBe(
      "/elsewhere/button.css",
    )
  })

  it("a ./-prefixed sources.code.styles still runs the styles check", async () => {
    const project = createSyntheticProject()
    try {
      const styles = join(project.root, "src/ui/field/field.styles.scss")
      writeFileSync(
        styles,
        readFileSync(styles, "utf8").replace("var(--acme-color-fg)", "#123456"),
      )
      const plain = await audit(project)
      editJson(join(project.root, "specs/field.spec.json"), contract => {
        contract.sources.code.styles = "./src/ui/field/field.styles.scss"
        contract.sources.code.path = "./src/ui/field/field.tsx"
      })
      const dotted = await audit(project)
      expect(ruleIds(plain.result)).toContain("styles/raw-value field.root")
      expect(ruleIds(dotted.result)).toEqual(ruleIds(plain.result))
      expect(codes(dotted.result)).not.toContain("style-file-uncensused")
    } finally {
      project.cleanup()
    }
  })

  it("loadContracts hands back the normalized paths", () => {
    const project = createSyntheticProject()
    try {
      editJson(join(project.root, "specs/field.spec.json"), contract => {
        contract.sources.code.styles = "./src/ui/field/field.styles.scss"
      })
      const loaded = loadContracts(loadConfig(project.configPath), {
        root: project.root,
      })
      const field = loaded.contracts.find(c => c.id === "field")
      expect(field.contract.sources.code.styles).toBe(
        "src/ui/field/field.styles.scss",
      )
    } finally {
      project.cleanup()
    }
  })

  it.each([".", "./", ".//"])(
    "a root-equivalent sources.code path %j is still declared, and reported (#172)",
    async written => {
      const project = createSyntheticProject()
      try {
        editJson(join(project.root, "specs/field.spec.json"), contract => {
          contract.sources.code.path = written
          contract.sources.code.styles = written
        })
        const loaded = loadContracts(loadConfig(project.configPath), {
          root: project.root,
        })
        const field = loaded.contracts.find(c => c.id === "field")
        expect(field.contract.sources.code.path).toBe(".")
        expect(field.contract.sources.code.styles).toBe(".")
        const { result } = await audit(project)
        expect(ruleIds(result)).toContain("coverage/contract-only field")
        expect(codes(result)).toContain("style-file-uncensused")
      } finally {
        project.cleanup()
      }
    },
  )

  it("a declared style file the census has no entry for, and no diagnostic for, is style-file-uncensused", () => {
    const contracts = [
      {
        id: "field",
        file: "specs/field.spec.json",
        contract: { sources: { code: { styles: "ui/field.css" } } },
      },
      {
        id: "badge",
        file: "specs/badge.spec.json",
        contract: { sources: { code: { styles: "ui/badge.css" } } },
      },
      {
        id: "card",
        file: "specs/card.spec.json",
        contract: { sources: { code: { styles: "ui/card.css" } } },
      },
    ]
    const census = {
      files: [{ file: "ui/badge.css", selectors: [] }],
      diagnostics: [{ code: "missing-style-file", file: "ui/card.css" }],
    }
    expect(uncensusedStyleFiles(contracts, census)).toEqual([
      {
        code: "style-file-uncensused",
        file: "specs/field.spec.json",
        contractId: "field",
        key: "sources.code.styles",
        message: expect.stringContaining("ui/field.css"),
      },
    ])
  })
})

describe("issue #135: a leading BOM is stripped from every JSON input", () => {
  it("parseJson reads a BOM-led document", () => {
    expect(parseJson(`${BOM}{"a":1}`)).toEqual({ a: 1 })
    expect(stripBom(`${BOM}x`)).toBe("x")
    expect(stripBom("x")).toBe("x")
  })

  it("an audit reads a BOM-led config, contract, tokens file and resolved tokens file", async () => {
    const project = createSyntheticProject()
    try {
      const before = await audit(project)
      const config = loadConfig(project.configPath)
      prependBom(project.configPath)
      prependBom(join(project.root, "specs/field.spec.json"))
      prependBom(join(project.root, config.paths.tokensFile))
      prependBom(join(project.root, config.paths.resolvedTokensFile))
      const after = await audit(project)
      expect(after.stderr).toBe("")
      expect(after.result.diagnostics).toEqual(before.result.diagnostics)
      expect(ruleIds(after.result)).toEqual(ruleIds(before.result))
    } finally {
      project.cleanup()
    }
  })

  it("a tokens directory whose files carry a BOM", async () => {
    const project = createSyntheticProject()
    try {
      const before = await audit(project)
      const config = loadConfig(project.configPath)
      const tokens = readFileSync(
        join(project.root, config.paths.tokensFile),
        "utf8",
      )
      mkdirSync(join(project.root, "design/tokens"), { recursive: true })
      writeFileSync(join(project.root, "design/tokens/all.json"), BOM + tokens)
      editJson(project.configPath, c => {
        c.paths.tokensFile = "design/tokens"
      })
      const after = await audit(project)
      expect(codes(after.result)).not.toContain("invalid-json")
      expect(ruleIds(after.result)).toEqual(ruleIds(before.result))
    } finally {
      project.cleanup()
    }
  })
})

describe("issue #135: a style root the census saw only part of is unseen, as a missing one is", () => {
  let project
  beforeEach(() => {
    project = createSyntheticProject()
    mkdirSync(join(project.root, "src/theme/sub"), { recursive: true })
    writeFileSync(
      join(project.root, "src/theme/tokens.css"),
      ":root { --x-a: 1px; }\n",
    )
    writeFileSync(
      join(project.root, "src/theme/sub/more.css"),
      ":root { --x-b: 1px; }\n",
    )
  })
  afterEach(() => project.cleanup())

  const census = fs =>
    censusCssVars(loadConfig(project.configPath), { root: project.root, fs })

  it("a fully read root is seen", () => {
    expect(census(realFs).missingStyleRoots).toEqual([])
  })

  it("a stylesheet under it that cannot be read", () => {
    const fs = {
      ...realFs,
      readFileSync(path, encoding) {
        if (String(path).endsWith("tokens.css"))
          throw new Error("EACCES: permission denied")
        return realFs.readFileSync(path, encoding)
      },
    }
    const result = census(fs)
    expect(result.missingStyleRoots).toEqual(["src/theme"])
    expect(codes(result)).toEqual(["read-error"])
  })

  it("a subfolder under it that cannot be listed", () => {
    const fs = {
      ...realFs,
      readdirSync(path, options) {
        if (String(path).endsWith("sub"))
          throw new Error("EACCES: permission denied")
        return realFs.readdirSync(path, options)
      },
    }
    const result = census(fs)
    expect(result.missingStyleRoots).toEqual(["src/theme"])
    expect(codes(result)).toEqual(["path-unreadable"])
  })

  it("a link under it to a directory", () => {
    symlinkSync(
      join(project.root, "src/theme/sub"),
      join(project.root, "src/theme/linked"),
    )
    const result = census(realFs)
    expect(result.missingStyleRoots).toEqual(["src/theme"])
    expect(codes(result)).toEqual(["path-not-followed"])
  })

  it("a componentsDir walk problem leaves the style roots seen", () => {
    const fs = {
      ...realFs,
      readFileSync(path, encoding) {
        if (String(path).endsWith("badge.tsx"))
          throw new Error("EACCES: permission denied")
        return realFs.readFileSync(path, encoding)
      },
    }
    expect(census(fs).missingStyleRoots).toEqual([])
  })
})

describe("issue #135: a tokens folder that looks empty because of a walk problem names that problem", () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "dd-tokens-walk-"))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const census = fs =>
    censusTokens({ paths: { tokensFile: "tokens" } }, { root: dir, fs })

  it("a link to a directory", async () => {
    mkdirSync(join(dir, "real"))
    writeFileSync(join(dir, "real/a.json"), "{}")
    mkdirSync(join(dir, "tokens"))
    symlinkSync(join(dir, "real"), join(dir, "tokens/linked"))
    const result = await census(realFs)
    expect(result.ok).toBe(false)
    expect(result.diagnostics[0]).toMatchObject({
      code: "path-not-followed",
      file: "tokens/linked",
      key: "paths.tokensFile",
    })
  })

  it("a subfolder it cannot read", async () => {
    mkdirSync(join(dir, "tokens/sub"), { recursive: true })
    writeFileSync(join(dir, "tokens/sub/a.json"), "{}")
    const fs = {
      ...realFs,
      readdirSync(path, options) {
        if (String(path).endsWith("sub"))
          throw new Error("EACCES: permission denied")
        return realFs.readdirSync(path, options)
      },
    }
    const result = await census(fs)
    expect(result.diagnostics[0]).toMatchObject({
      code: "path-unreadable",
      file: "tokens/sub",
      key: "paths.tokensFile",
      message: expect.stringContaining("EACCES"),
    })
  })
})

describe("issue #135: a link to a file is followed with or without an fs that can stat", () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "dd-link-"))
    mkdirSync(join(dir, "real"))
    writeFileSync(
      join(dir, "real/a.json"),
      JSON.stringify({ size: { $type: "number", $value: 1 } }),
    )
    mkdirSync(join(dir, "tokens/json"), { recursive: true })
    symlinkSync(join(dir, "real/a.json"), join(dir, "tokens/json/a.json"))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it("init proposes a folder of linked token files", () => {
    expect(detectTokensFile(dir)).toBe("tokens/json")
  })

  it("an injected fs with no statSync still takes a linked file", () => {
    const { existsSync, readdirSync } = realFs
    expect(
      collectFilesSorted(join(dir, "tokens"), [".json"], {
        existsSync,
        readdirSync,
      }),
    ).toEqual([join(dir, "tokens/json/a.json")])
  })
})
