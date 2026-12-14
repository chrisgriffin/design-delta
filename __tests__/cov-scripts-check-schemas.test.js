/**
 * scripts/ci/check-schemas.mjs — every schema under a directory compiles and
 * every referenced schema exists. Driven against temp schema directories,
 * plus the real CLI against the repo's own schema/.
 */
import { jest } from "@jest/globals"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { checkSchemas } from "../scripts/ci/check-schemas.mjs"
import { runAsMain } from "./helpers/cov-scripts-run-as-main.mjs"

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "scripts",
  "ci",
  "check-schemas.mjs",
)
const VALID = JSON.stringify({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "object",
  properties: { when: { type: "string", format: "date-time" } },
})

let dir
let log
let error
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "check-schemas-"))
  log = jest.spyOn(console, "log").mockImplementation(() => {})
  error = jest.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  log.mockRestore()
  error.mockRestore()
  rmSync(dir, { recursive: true, force: true })
})

describe("checkSchemas", () => {
  it("passes when every schema compiles and every reference (compared by basename) exists", () => {
    writeFileSync(join(dir, "b.schema.json"), VALID)
    writeFileSync(join(dir, "a.schema.json"), VALID)
    writeFileSync(join(dir, "notes.txt"), "not a schema")
    expect(
      checkSchemas(dir, [
        "/pkg/schema/a.schema.json",
        "/elsewhere/a.schema.json",
      ]),
    ).toBe(0)
    expect(log.mock.calls.map(c => c[0])).toEqual([
      "OK    a.schema.json compiles",
      "OK    b.schema.json compiles",
      "OK    a.schema.json is referenced and present",
      "\nAll 2 schema(s) compile; all references resolve.",
    ])
    expect(error).not.toHaveBeenCalled()
  })

  it("fails on a schema that does not compile and on a referenced schema that is missing, counting both", () => {
    writeFileSync(join(dir, "bad.json"), JSON.stringify({ type: "nonsense" }))
    expect(checkSchemas(dir, ["/pkg/schema/gone.json"])).toBe(1)
    const errors = error.mock.calls.map(c => c[0])
    expect(errors[0]).toMatch(/^FAIL {2}bad\.json does not compile — /)
    expect(errors.slice(1)).toEqual([
      "FAIL  gone.json is referenced by the engine but missing from schema/",
      "\n2 schema check(s) failed.",
    ])
  })

  it("fails on a schema that is not even JSON", () => {
    writeFileSync(join(dir, "broken.json"), "{")
    expect(checkSchemas(dir, [])).toBe(1)
    expect(error.mock.calls[0][0]).toMatch(
      /^FAIL {2}broken\.json does not compile — /,
    )
  })

  it("fails on a directory with no .json files", () => {
    expect(checkSchemas(dir, [])).toBe(1)
    expect(error.mock.calls.map(c => c[0])).toEqual([
      "FAIL  schema/ contains no .json files — did the directory move?",
      "\n1 schema check(s) failed.",
    ])
  })
})

describe("CLI", () => {
  it("passes over the repo's own schema/ and every schema the engine references", async () => {
    expect(await runAsMain(SCRIPT)).toBe(0)
    expect(log.mock.calls.at(-1)[0]).toMatch(
      /^\nAll \d+ schema\(s\) compile; all references resolve\.$/,
    )
    expect(error).not.toHaveBeenCalled()
  })
})
