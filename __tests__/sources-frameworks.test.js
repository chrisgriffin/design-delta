/**
 * The framework-adapter change — `code.framework` selects the adapter; the
 * CLI never imports a framework by name. Pins the registry, the config
 * default, the loud error on an unknown name, and that `.tsx` file
 * conventions now belong to the adapter rather than core/.
 */
import { describe, expect, it } from "@jest/globals"
import { readFileSync, readdirSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import {
  FRAMEWORKS,
  DEFAULT_FRAMEWORK,
  resolveFramework,
} from "../src/sources/frameworks.mjs"
import * as config from "../src/core/config.mjs"

const { DEFAULT_CONVENTIONS, validateConfig } = config

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")

describe("sources/frameworks.mjs (the framework-adapter change)", () => {
  it("defaults to react and resolves it from config", () => {
    expect(DEFAULT_FRAMEWORK).toBe("react")
    expect(resolveFramework({}).name).toBe("react")
    expect(resolveFramework({ code: { framework: "react" } })).toBe(
      FRAMEWORKS.react,
    )
  })

  it("declares the framework default once, in sources/ (#204)", () => {
    expect(config).not.toHaveProperty("DEFAULT_CODE")
    expect(config).not.toHaveProperty("resolveCode")
  })

  it("exposes the whole adapter surface the CLI needs", () => {
    const a = resolveFramework({})
    for (const fn of [
      "extractComponent",
      "extractComponents",
      "findComponentFiles",
      "extractJsxComponent",
      "extractJsxComponents",
    ]) {
      expect(typeof a[fn]).toBe("function")
    }
    expect(a.conventions).toEqual({
      componentFileExtension: ".tsx",
      nonComponentFileSuffixes: [
        ".stories.tsx",
        ".story.tsx",
        ".test.tsx",
        ".spec.tsx",
      ],
    })
  })

  it("names the known adapters on an unknown framework instead of falling through to react", () => {
    expect(() => resolveFramework({ code: { framework: "angular" } })).toThrow(
      /code\.framework "angular" is not a known framework adapter \(known: react\)/,
    )
  })

  it("the schema accepts code.framework and rejects a name no adapter has", () => {
    expect(validateConfig({ code: { framework: "react" } }).valid).toBe(true)
    expect(validateConfig({ code: { framework: "angular" } }).valid).toBe(false)
    expect(validateConfig({ code: { frameworks: "react" } }).valid).toBe(false)
  })

  it("core/ ships no .tsx default — the adapter owns file conventions", () => {
    expect(DEFAULT_CONVENTIONS.nonComponentFileSuffixes).toBeUndefined()
  })

  it("no cli/ module imports sources/react by name", () => {
    const cli = join(ROOT, "src", "cli")
    const walk = d =>
      readdirSync(d, { withFileTypes: true }).flatMap(e =>
        e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
      )
    const offenders = walk(cli).filter(f =>
      /^import .*sources\/react\//m.test(readFileSync(f, "utf8")),
    )
    expect(offenders).toEqual([])
  })
})
