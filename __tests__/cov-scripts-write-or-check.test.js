/**
 * scripts/write-or-check.mjs — the write-or-`--check` tail both doc
 * generators share. Driven against a temp file, never a committed doc.
 */
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { writeOrCheck } from "../scripts/write-or-check.mjs"
import { useScriptSandbox } from "./helpers/script-sandbox.mjs"

const LABELS = {
  doc: "docs/example.md",
  source: "the example source",
  script: "scripts/generate-example.mjs",
}

const sandbox = useScriptSandbox("write-or-check-")

describe("writeOrCheck", () => {
  it("writes the rendered doc without --check and returns 0", () => {
    const outPath = join(sandbox.dir, "out.md")
    expect(writeOrCheck(["node", "x"], "# Doc\n", { outPath, ...LABELS })).toBe(
      0,
    )
    expect(readFileSync(outPath, "utf8")).toBe("# Doc\n")
    expect(sandbox.log).toHaveBeenCalledWith(`Wrote ${outPath}`)
  })

  it("passes --check when the committed doc matches exactly", () => {
    const outPath = join(sandbox.dir, "out.md")
    writeFileSync(outPath, "# Doc\n")
    expect(writeOrCheck(["--check"], "# Doc\n", { outPath, ...LABELS })).toBe(0)
    expect(sandbox.log).toHaveBeenCalledWith("OK    docs/example.md is current")
    expect(sandbox.error).not.toHaveBeenCalled()
  })

  it("fails --check on a differing doc, naming the source and the regenerate command, and writes nothing", () => {
    const outPath = join(sandbox.dir, "out.md")
    writeFileSync(outPath, "# Old\n")
    expect(writeOrCheck(["--check"], "# New\n", { outPath, ...LABELS })).toBe(1)
    expect(sandbox.error).toHaveBeenCalledWith(
      "FAIL  docs/example.md is stale relative to the example source.\n" +
        "      Run: node scripts/generate-example.mjs",
    )
    expect(readFileSync(outPath, "utf8")).toBe("# Old\n")
  })

  it("fails --check when the doc does not exist", () => {
    const outPath = join(sandbox.dir, "missing.md")
    expect(writeOrCheck(["--check"], "# New\n", { outPath, ...LABELS })).toBe(1)
    expect(sandbox.error).toHaveBeenCalledTimes(1)
  })
})
