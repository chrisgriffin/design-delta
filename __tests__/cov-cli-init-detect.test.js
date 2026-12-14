/**
 * cov-cli-init-detect.test.js — `init-detect.mjs` paths
 * `cli-init-detect.test.js` leaves open: an array where a DTCG group would
 * be, a candidate path that exists as a file rather than a directory, a
 * style file that cannot be read, and an injected fs whose directory listing
 * is plain names rather than entries.
 */

import * as realFs from "node:fs"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import {
  detectComponentsDir,
  detectCssVarPrefix,
  detectTokensFile,
} from "../src/cli/init-detect.mjs"

let root
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "design-delta-cov-detect-"))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

function write(rel, content) {
  const abs = join(root, rel)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, content)
}

describe("detectTokensFile", () => {
  it("does not read a token leaf inside an array as DTCG", () => {
    write("tokens.json", JSON.stringify({ acme: [{ $value: "#111111" }] }))
    write("design-tokens.json", JSON.stringify([{ $value: "#111111" }]))
    expect(detectTokensFile(root)).toBeNull()

    write("src/tokens.json", JSON.stringify({ acme: { $value: "#111111" } }))
    expect(detectTokensFile(root)).toBe("src/tokens.json")
  })

  it("skips a directory candidate an injected fs cannot list as entries", () => {
    const tokensDir = join(root, "tokens")
    const fs = {
      existsSync: path => path === tokensDir,
      readFileSync: () => {
        throw new Error("never read")
      },
      // Plain names, as `readdirSync` without `withFileTypes` returns.
      readdirSync: () => ["a.json", "b.json"],
    }
    expect(detectTokensFile(root, fs)).toBeNull()
  })
})

describe("detectComponentsDir", () => {
  it("skips a candidate that exists as a file, and takes the next one", () => {
    write("components", "not a directory\n")
    write("src/components/button/button.tsx", "export {}\n")
    expect(detectComponentsDir(root)).toBe("src/components")
  })
})

describe("detectCssVarPrefix", () => {
  // The prefix is measured on token paths (#147), so each case needs tokens
  // whose paths the declared names end on.
  const writeTokens = () =>
    write(
      "tokens.json",
      JSON.stringify({
        a: { $value: "1" },
        b: { $value: "2" },
        c: { $value: "3" },
        // Not token groups: walked past, never read as tokens.
        list: ["x"],
        none: null,
      }),
    )

  it("skips a style-root candidate that exists as a file", () => {
    write("styles", "not a directory\n")
    write("css/tokens.css", ":root { --acme-a: 1; --acme-b: 2; }\n")
    writeTokens()
    expect(detectCssVarPrefix(root, null, "tokens.json")).toBe("--acme-")
  })

  it("skips a style file it cannot read, sampling the rest", () => {
    write("ui/a.css", ":root { --acme-a: 1; --acme-b: 2; }\n")
    write(
      "ui/broken.css",
      ":root { --other-a: 1; --other-b: 2; --other-c: 3; }\n",
    )
    writeTokens()
    const broken = join(root, "ui/broken.css")
    const fs = {
      ...realFs,
      readFileSync: (path, encoding) => {
        if (path === broken) throw new Error("EACCES")
        return realFs.readFileSync(path, encoding)
      },
    }
    // Read, the three `--other-` declarations would outvote `--acme-`.
    expect(detectCssVarPrefix(root, "ui", "tokens.json")).toBe("--other-")
    expect(detectCssVarPrefix(root, "ui", "tokens.json", fs)).toBe("--acme-")
  })

  it("breaks a tie between equal-length prefixes by name", () => {
    writeTokens()
    write(
      "ui/a.css",
      ":root { --beta-a: 1; --beta-b: 2; --acme-a: 1; --acme-b: 2; }\n",
    )
    expect(detectCssVarPrefix(root, "ui", "tokens.json")).toBe("--acme-")
  })
})
