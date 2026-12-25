/**
 * cov-sources-code-scan.test.js — the code scans' defaults and edges: a bare
 * mention in a stylesheet, absolute and null roots, the working directory as
 * the default root, walk diagnostics tied on file, and an import target whose
 * stat or a file whose read fails.
 */

import * as realFs from "node:fs"
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  censusComponentUsage,
  censusCssVars,
  findStyleFiles,
  scanCustomProperties,
} from "../src/sources/code.mjs"

let root
let components
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "dd-cov-scan-"))
  components = join(root, "components")
  mkdirSync(components)
  writeFileSync(
    join(components, "card.module.css"),
    ".card { --ds-gap: 4px; margin: var(--ds-gap); }",
  )
  writeFileSync(join(components, "Card.tsx"), 'import { Icon } from "./Icon"\n')
  writeFileSync(join(components, "Icon.tsx"), "export const Icon = 1\n")
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

// Run `fn` with the working directory set to `root`.
function inRoot(fn) {
  const cwd = process.cwd()
  process.chdir(root)
  try {
    return fn()
  } finally {
    process.chdir(cwd)
  }
}

describe("scanCustomProperties", () => {
  it("reads a bare stylesheet name as a mention", () => {
    expect(
      scanCustomProperties(".a { x: foo(--y) }", {
        script: false,
        lineComments: false,
      }),
    ).toEqual([{ name: "--y", kind: "mentions", index: 12 }])
  })
})

describe("censusCssVars", () => {
  const config = {
    paths: { componentsDir: "components", styleRoots: null },
    conventions: { cssVarPrefix: "--ds-" },
  }

  it("defaults to the working directory and a null style-root list", () => {
    const result = inRoot(() => censusCssVars(config))
    expect(result.vars.map(v => v.name)).toEqual(["--ds-gap"])
    expect(result.emitted).toEqual([])
    expect(result.missingStyleRoots).toEqual([])
  })

  it("reads absolute roots and sorts walk diagnostics tied on file", () => {
    const shared = join(root, "shared")
    mkdirSync(shared)
    writeFileSync(join(shared, "tokens.css"), ":root { --ds-a: 1px; }")
    symlinkSync(join(shared, "missing.css"), join(shared, "dangling.css"))
    const result = censusCssVars(
      {
        paths: { componentsDir: shared, styleRoots: [shared] },
        conventions: { cssVarPrefix: "--ds-" },
      },
      { root },
    )
    expect(result.emitted).toEqual([
      {
        name: "--ds-a",
        value: "1px",
        file: "shared/tokens.css",
        selector: ":root",
      },
    ])
    expect(result.diagnostics.map(d => [d.file, d.key])).toEqual([
      ["shared/dangling.css", "paths.componentsDir"],
      ["shared/dangling.css", "paths.styleRoots"],
    ])
    expect(result.missingStyleRoots).toEqual([shared])
  })
})

describe("findStyleFiles", () => {
  it("defaults to the working directory and a null style-root list", () => {
    const files = inRoot(() =>
      findStyleFiles({
        paths: { componentsDir: "components", styleRoots: null },
        conventions: { stylesSuffix: ".module.css" },
      }),
    )
    expect(files).toEqual([
      join(realFs.realpathSync(root), "components", "card.module.css"),
    ])
  })

  it("reads an absolute root", () => {
    expect(
      findStyleFiles(
        {
          paths: { componentsDir: components },
          conventions: { stylesSuffix: ".module.css" },
        },
        { root },
      ),
    ).toEqual([join(components, "card.module.css")])
  })
})

describe("findStyleFiles — several suffixes (#223)", () => {
  it("lists a file on any configured suffix", () => {
    const dir = mkdtempSync(join(tmpdir(), "dd-cov-suffixes-"))
    try {
      mkdirSync(join(dir, "components"))
      for (const name of ["a.module.css", "b.module.scss", "c.css"])
        writeFileSync(join(dir, "components", name), ".x {}")
      expect(
        findStyleFiles(
          {
            paths: { componentsDir: "components" },
            conventions: { stylesSuffix: [".module.scss", ".module.css"] },
          },
          { root: dir },
        ),
      ).toEqual([
        join(dir, "components", "a.module.css"),
        join(dir, "components", "b.module.scss"),
      ])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("censusComponentUsage", () => {
  it("defaults to the working directory", () => {
    const result = inRoot(() =>
      censusComponentUsage({ paths: { componentsDir: "components" } }),
    )
    expect(result.usages).toEqual([
      {
        file: "components/Icon.tsx",
        usedBy: [{ file: "components/Card.tsx", line: 1 }],
      },
    ])
  })

  it("treats a target whose stat fails as missing and reports an unreadable file", () => {
    const fs = {
      ...realFs,
      statSync: (path, ...rest) => {
        if (path.endsWith("Icon.tsx")) throw new Error("stat failed")
        return realFs.statSync(path, ...rest)
      },
      readFileSync: (path, ...rest) => {
        if (path.endsWith(".css")) throw new Error("denied")
        return realFs.readFileSync(path, ...rest)
      },
    }
    const result = censusComponentUsage(
      { paths: { componentsDir: components } },
      { root, fs },
    )
    expect(result.usages).toEqual([])
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: "read-error",
        file: "components/card.module.css",
      }),
    ])
  })
})
