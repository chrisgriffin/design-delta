/**
 * cov-core-config.test.js — the config paths the main suite leaves unpinned:
 * a generic schema message, a `required` error with no entity to name, a
 * read failure, an invalid config behind `--config`, and `lint` blocks that
 * skip their own optional fields.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  loadConfig,
  resolveConfig,
  resolveRunConfig,
  validateConfig,
} from "../src/core/config.mjs"

describe("core/config — validateConfig messages", () => {
  it("renders a type error as the path plus the schema's own message", () => {
    expect(validateConfig({ paths: 5 })).toEqual({
      valid: false,
      errors: ["paths must be object"],
    })
  })

  it("names no entity on a required error from an entry that has none", () => {
    const { valid, errors } = validateConfig({ lint: { vocabularies: [{}] } })
    expect(valid).toBe(false)
    expect(errors).toEqual([
      "lint.vocabularies[0] is missing required property 'paths'",
      "lint.vocabularies[0] is missing required property 'values'",
    ])
  })

  it("reports a failing oneOf once, by its own message", () => {
    const { errors } = validateConfig({ rules: { "a/b": "loud" } })
    expect(errors).toEqual([
      "rules.a/b must be one of: off, error, warn, review",
      "rules.a/b must match exactly one schema in oneOf",
    ])
  })
})

describe("core/config — loadConfig read failure", () => {
  it("wraps a read error with the path it could not read", () => {
    const fs = {
      existsSync: () => true,
      readFileSync: () => {
        throw new Error("EACCES: permission denied")
      },
    }
    expect(() => loadConfig("cfg.json", { fs })).toThrow(
      "could not read cfg.json: EACCES: permission denied",
    )
  })
})

describe("core/config — resolveRunConfig with an invalid explicit config", () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "dd-cov-config-"))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it("returns the loader's error instead of throwing", () => {
    const path = join(dir, "design-delta.json")
    writeFileSync(path, "{ not json")
    const result = resolveRunConfig(path)
    expect(Object.keys(result)).toEqual(["error"])
    expect(result.error).toMatch(/^invalid JSON in /)
  })
})

describe("core/config — resolveConfig lint entries missing their lists", () => {
  it("reads a vocabulary or enum vocabulary with no lists as empty ones", () => {
    const { lint } = resolveConfig({
      lint: {
        vocabularies: [{}],
        contracts: { enumVocabularies: [{}] },
      },
    })
    expect(lint.vocabularies).toEqual([{ paths: [], values: [] }])
    expect(lint.contracts).toEqual({
      enumVocabularies: [{ props: [], values: [] }],
    })
  })
})
