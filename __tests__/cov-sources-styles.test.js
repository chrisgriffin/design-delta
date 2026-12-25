/**
 * cov-sources-styles.test.js — the stylesheet census's edges: text that is not
 * a declaration, an unclosed interpolation, a conditional shorthand, the
 * default options, and the uncensused-file report's empty inputs and order.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  censusStyleFile,
  censusStyles,
  censusStylesheetText,
  uncensusedStyleFiles,
} from "../src/sources/styles.mjs"

const props = entry => entry.declarations.map(d => d.property)

describe("censusStylesheetText edges", () => {
  it("ignores at-rule statements, stray text and empty halves", () => {
    const [entry] = censusStylesheetText(
      ".a { @include thing; stray; color: ; : red; width: 1px; }",
    )
    expect(entry.selector).toBe(".a")
    expect(props(entry)).toEqual(["width"])
  })

  it("stops at an interpolation that never closes", () => {
    expect(censusStylesheetText(".a { width: #{ $x")).toEqual([])
  })

  it("keeps an unconditional longhand a conditional shorthand would reset", () => {
    const [entry] = censusStylesheetText(
      ".a { background-color: red; } @media (min-width: 1px) { .a { background: blue; } }",
      { lineComments: false },
    )
    expect(entry.declarations).toEqual([
      { property: "background", kind: "literal", value: "blue" },
      { property: "background-color", kind: "literal", value: "red" },
    ])
  })
})

describe("censusStyleFile / censusStyles defaults", () => {
  let root
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "dd-cov-styles-"))
    writeFileSync(join(root, "sample.css"), ".a { color: red; }")
  })
  afterAll(() => rmSync(root, { recursive: true, force: true }))

  it("censuses a file with no options, labeled by its path", () => {
    const path = join(root, "sample.css")
    const result = censusStyleFile(path)
    expect(result.ok).toBe(true)
    expect(result.file.file).toBe(path)
    expect(result.file.selectors[0].selector).toBe(".a")
  })

  it("resolves relative paths against the working directory by default", () => {
    const cwd = process.cwd()
    process.chdir(root)
    try {
      const result = censusStyles(["sample.css"])
      expect(result.ok).toBe(true)
      expect(result.files.map(f => f.file)).toEqual(["sample.css"])
    } finally {
      process.chdir(cwd)
    }
  })

  it("treats no file list as empty", () => {
    expect(censusStyles(undefined, { root })).toEqual({
      ok: true,
      files: [],
      diagnostics: [],
    })
  })
})

describe("uncensusedStyleFiles", () => {
  it("treats a missing census and contract list as empty", () => {
    expect(uncensusedStyleFiles(undefined, undefined)).toEqual([])
    expect(uncensusedStyleFiles(undefined, {})).toEqual([])
  })

  it("orders by file, then by contract id, skipping unnamed diagnostics", () => {
    const contract = { sources: { code: { styles: "x.css" } } }
    const out = uncensusedStyleFiles(
      [
        { id: "b", file: "same.json", contract },
        { id: "a", file: "same.json", contract },
        { id: "c", file: "early.json", contract },
      ],
      { files: [], diagnostics: [{ code: "no-file" }] },
    )
    expect(out.map(d => [d.file, d.contractId])).toEqual([
      ["early.json", "c"],
      ["same.json", "a"],
      ["same.json", "b"],
    ])
  })
})
