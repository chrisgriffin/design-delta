/**
 * mcp-registry.test.js (issue #149) — the metadata the official MCP registry
 * (https://registry.modelcontextprotocol.io) needs to list this package's
 * `design-delta mcp` server.
 *
 * - `server.json` is valid against the registry's own schema, vendored as
 *   `fixtures/mcp-server.schema.json` (the 2025-12-11 version its `$schema`
 *   names), and describes the npm package this repo publishes.
 * - `package.json`'s `mcpName` equals `server.json`'s `name`: the registry
 *   reads it from the published package to prove the publisher owns it.
 * - `server.json` carries the version twice, once for the server and once for
 *   its npm package, and the registry requires both. `release-pr.yml` runs
 *   `scripts/sync-server-json.mjs` after the bump, which sets both from
 *   `package.json`, so a release needs no hand bump.
 */
import { jest } from "@jest/globals"
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Ajv } from "ajv"
import addFormats from "ajv-formats"

import { syncServerJson } from "../scripts/sync-server-json.mjs"
import { runAsMain } from "./helpers/cov-scripts-run-as-main.mjs"

const ROOT = join(import.meta.dirname, "..")
const SCRIPT = join(ROOT, "scripts", "sync-server-json.mjs")
const read = file => readFileSync(join(ROOT, file), "utf8")
const pkg = JSON.parse(read("package.json"))
const server = JSON.parse(read("server.json"))
const schema = JSON.parse(read("__tests__/fixtures/mcp-server.schema.json"))

describe("server.json (#149)", () => {
  it("is valid against the MCP registry's server.json schema", () => {
    const ajv = new Ajv({ strict: false, allErrors: true })
    addFormats.default(ajv)
    const validate = ajv.compile(schema)
    expect(validate.errors).toBeNull()
    expect(validate(server) ? [] : validate.errors).toEqual([])
    expect(server.$schema).toBe(schema.$id)
  })

  it("names this repo's GitHub namespace, which the registry authenticates", () => {
    expect(server.name).toBe(`io.github.chrisgriffin/${pkg.name}`)
    expect(server.repository).toEqual({
      url: pkg.repository.url.replace(/^git\+/, "").replace(/\.git$/, ""),
      source: "github",
    })
  })

  it("installs the published npm package and runs its `mcp` subcommand over stdio", () => {
    expect(server.packages).toEqual([
      {
        registryType: "npm",
        registryBaseUrl: pkg.publishConfig.registry,
        identifier: pkg.name,
        version: pkg.version,
        transport: { type: "stdio" },
        packageArguments: [{ type: "positional", value: "mcp" }],
      },
    ])
    expect(read("src/cli/main.mjs")).toMatch(/\bmcp\b/)
  })
})

describe("package.json's mcpName (#149)", () => {
  it("equals server.json's name", () => {
    expect(pkg.mcpName).toBe(server.name)
  })
})

describe("server.json's version follows package.json's (#149)", () => {
  it("matches it now, for the server and its package", () => {
    expect(server.version).toBe(pkg.version)
    expect(server.packages.map(p => p.version)).toEqual([pkg.version])
  })

  it("is set by release-pr.yml's build step and committed with the release", () => {
    const stub = read(".github/workflows/release-pr.yml")
    expect(stub).toMatch(
      /^\s+extra_build_command: npm run release:sync-server-json$/m,
    )
    expect(stub).toMatch(/^\s+extra_add_paths: server\.json$/m)
    expect(pkg.scripts["release:sync-server-json"]).toBe(
      "node scripts/sync-server-json.mjs",
    )
  })

  it("is rewritten from a bumped package.json, every other byte kept", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dd-mcp-registry-"))
    const cwd = process.cwd()
    const log = jest.spyOn(console, "log").mockImplementation(() => {})
    try {
      cpSync(join(ROOT, "server.json"), join(dir, "server.json"))
      const before = readFileSync(join(dir, "server.json"), "utf8")
      writeFileSync(
        join(dir, "package.json"),
        JSON.stringify({ ...pkg, version: "9.8.7" }, null, 2),
      )
      process.chdir(dir)
      // As release-pr.yml runs it: `node scripts/sync-server-json.mjs` from the root.
      expect(await runAsMain(SCRIPT)).toBeUndefined()
      expect(log).toHaveBeenCalledWith("server.json set to 9.8.7")
      const after = readFileSync(join(dir, "server.json"), "utf8")
      const synced = JSON.parse(after)
      expect(synced.version).toBe("9.8.7")
      expect(synced.packages[0].version).toBe("9.8.7")
      expect(after.replaceAll('"9.8.7"', `"${pkg.version}"`)).toBe(before)
    } finally {
      process.chdir(cwd)
      log.mockRestore()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it.each([
    ["a version key is missing", ({ version: _drop, ...rest }) => rest, 1],
    ["the file has no version at all", () => ({ name: server.name }), 0],
  ])(
    "fails, naming the file, rather than releasing it stale, when %s",
    (_, edit, found) => {
      const dir = mkdtempSync(join(tmpdir(), "dd-mcp-registry-"))
      try {
        writeFileSync(
          join(dir, "server.json"),
          JSON.stringify(edit(server), null, 2),
        )
        writeFileSync(join(dir, "package.json"), JSON.stringify(pkg, null, 2))
        expect(() => syncServerJson(dir)).toThrow(
          `server.json: expected 2 "version" keys (the server's and its package's), found ${found}`,
        )
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
  )
})
