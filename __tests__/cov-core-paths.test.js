/**
 * cov-core-paths.test.js — path spelling and the census walk on the inputs
 * the main suite leaves unpinned: non-string and absolute paths, a root the
 * walk cannot stat, and links it skips without a word.
 */

import fs, {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  collectFilesSorted,
  normalizeRelativePath,
} from "../src/core/paths.mjs"

describe("normalizeRelativePath — inputs it passes through", () => {
  it("returns a non-string or empty value unchanged", () => {
    expect(normalizeRelativePath(undefined)).toBeUndefined()
    expect(normalizeRelativePath("")).toBe("")
    expect(normalizeRelativePath(5)).toBe(5)
  })

  it("keeps an absolute path when there is no root", () => {
    expect(normalizeRelativePath("/abs/ui/button.css")).toBe(
      "/abs/ui/button.css",
    )
  })

  it("reads `.` as the empty path", () => {
    expect(normalizeRelativePath(".")).toBe("")
  })

  it("reads `./` as the same empty path as `.` (#172)", () => {
    expect(normalizeRelativePath("./")).toBe("")
    expect(normalizeRelativePath("./")).toBe(normalizeRelativePath("."))
  })
})

describe("collectFilesSorted — edge cases", () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "dd-cov-paths-"))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it("reports a root it cannot stat, naming the absolute path with no root", () => {
    const diagnostics = []
    const files = collectFilesSorted(
      "/scan",
      [".css"],
      {
        existsSync: () => true,
        readdirSync: () => [],
        statSync: () => {
          throw new Error("EACCES")
        },
      },
      { diagnostics, key: "paths.componentsDir" },
    )
    expect(files).toEqual([])
    expect(diagnostics).toEqual([
      {
        code: "path-unreadable",
        file: "/scan",
        key: "paths.componentsDir",
        message: "could not read /scan (paths.componentsDir): EACCES",
      },
    ])
  })

  it("skips a link it does not want without statting it, when the fs cannot stat", () => {
    const link = name => ({
      name,
      isDirectory: () => false,
      isSymbolicLink: () => true,
      isFile: () => false,
    })
    const files = collectFilesSorted("/scan", [".css"], {
      existsSync: () => true,
      readdirSync: () => [link("a.css"), link("notes.txt")],
    })
    expect(files).toEqual([join("/scan", "a.css")])
  })

  it("passes over unwanted dangling links, linked dot-directories, and links to unwanted files silently", () => {
    mkdirSync(join(dir, "src"))
    mkdirSync(join(dir, "real"))
    writeFileSync(join(dir, "src", "a.css"), "")
    writeFileSync(join(dir, "src", "notes.txt"), "")
    symlinkSync(join(dir, "missing"), join(dir, "src", "lock.txt"))
    symlinkSync(join(dir, "real"), join(dir, "src", ".cache"))
    symlinkSync(join(dir, "src", "notes.txt"), join(dir, "src", "link.txt"))
    const diagnostics = []
    const files = collectFilesSorted(join(dir, "src"), [".css"], fs, {
      root: dir,
      diagnostics,
    })
    expect(files).toEqual([join(dir, "src", "a.css")])
    expect(diagnostics).toEqual([])
  })

  it("skips a link with a wanted name whose target is not a file", () => {
    const entry = {
      name: "pipe.css",
      isDirectory: () => false,
      isSymbolicLink: () => true,
    }
    const files = collectFilesSorted("/scan", [".css"], {
      existsSync: () => true,
      readdirSync: () => [entry],
      statSync: path =>
        path === "/scan"
          ? { isDirectory: () => true }
          : { isDirectory: () => false, isFile: () => false },
    })
    expect(files).toEqual([])
  })
})
