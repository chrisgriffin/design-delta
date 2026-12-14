/**
 * scripts/write-or-check.mjs — the write-or-`--check` tail both doc
 * generators share. Driven against a temp file, never a committed doc.
 */
import { jest } from "@jest/globals"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { writeOrCheck } from "../scripts/write-or-check.mjs"

const LABELS = {
  doc: "docs/example.md",
  source: "the example source",
  script: "scripts/generate-example.mjs",
}

let dir
let log
let error
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "write-or-check-"))
  log = jest.spyOn(console, "log").mockImplementation(() => {})
  error = jest.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  log.mockRestore()
  error.mockRestore()
  rmSync(dir, { recursive: true, force: true })
})

describe("writeOrCheck", () => {
  it("writes the rendered doc without --check and returns 0", () => {
    const outPath = join(dir, "out.md")
    expect(writeOrCheck(["node", "x"], "# Doc\n", { outPath, ...LABELS })).toBe(
      0,
    )
    expect(readFileSync(outPath, "utf8")).toBe("# Doc\n")
    expect(log).toHaveBeenCalledWith(`Wrote ${outPath}`)
  })

  it("passes --check when the committed doc matches exactly", () => {
    const outPath = join(dir, "out.md")
    writeFileSync(outPath, "# Doc\n")
    expect(writeOrCheck(["--check"], "# Doc\n", { outPath, ...LABELS })).toBe(0)
    expect(log).toHaveBeenCalledWith("OK    docs/example.md is current")
    expect(error).not.toHaveBeenCalled()
  })

  it("fails --check on a differing doc, naming the source and the regenerate command, and writes nothing", () => {
    const outPath = join(dir, "out.md")
    writeFileSync(outPath, "# Old\n")
    expect(writeOrCheck(["--check"], "# New\n", { outPath, ...LABELS })).toBe(1)
    expect(error).toHaveBeenCalledWith(
      "FAIL  docs/example.md is stale relative to the example source.\n" +
        "      Run: node scripts/generate-example.mjs",
    )
    expect(readFileSync(outPath, "utf8")).toBe("# Old\n")
  })

  it("fails --check when the doc does not exist", () => {
    const outPath = join(dir, "missing.md")
    expect(writeOrCheck(["--check"], "# New\n", { outPath, ...LABELS })).toBe(1)
    expect(error).toHaveBeenCalledTimes(1)
  })
})
