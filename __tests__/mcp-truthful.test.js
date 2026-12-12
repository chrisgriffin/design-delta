/**
 * mcp-truthful.test.js — the MCP server tells an agent the truth (issue #140):
 * it reads the config on every call, reports an invalid contract as invalid
 * rather than missing, refuses to serve a project with no config as an empty
 * one, pages its list results, survives a closed pipe and answers a malformed
 * request with -32600.
 */

import { EventEmitter } from "node:events"
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Readable } from "node:stream"

import { run } from "../src/cli/main.mjs"
import { createMcpServer } from "../src/cli/mcp-server.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"

async function inProject(fn) {
  const project = createSyntheticProject()
  const originalCwd = process.cwd()
  process.chdir(project.root)
  try {
    return await fn(project)
  } finally {
    process.chdir(originalCwd)
    project.cleanup()
  }
}

// A server built the way `design-delta mcp` builds it: no config handed in,
// only the `--config` flag to resolve on each call.
function liveServer(configPath) {
  return createMcpServer({
    packageVersion: "0.0.0-test",
    globalOpts: configPath === undefined ? {} : { config: configPath },
  })
}

async function call(srv, name, args = {}) {
  const response = await srv.handle({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  })
  if (response.error) return { rpcError: response.error }
  return {
    ...JSON.parse(response.result.content[0].text),
    isError: response.result.isError,
  }
}

describe("MCP server is truthful (issue #140)", () => {
  it("resolves the config per call: an edited config changes every tool's answer in the same session", async () => {
    await inProject(async project => {
      const srv = liveServer(project.configPath)
      const before = await call(srv, "list_rules", { surface: "coverage" })
      const rule = before.rules.find(r => r.id === "coverage/contract-only")
      expect(rule.severity).not.toBe("off")

      writeFileSync(
        project.configPath,
        JSON.stringify({
          ...project.config,
          rules: { "coverage/contract-only": "off" },
        }),
      )
      const after = await call(srv, "list_rules", { surface: "coverage" })
      expect(
        after.rules.find(r => r.id === "coverage/contract-only").severity,
      ).toBe("off")

      // The contract tools follow the edit too: point contractsDir somewhere
      // empty and the components are gone.
      writeFileSync(
        project.configPath,
        JSON.stringify({
          ...project.config,
          paths: { ...project.config.paths, contractsDir: "nowhere" },
        }),
      )
      const listed = await call(srv, "list_components")
      expect(listed.components).toEqual([])
    })
  })

  it("returns an invalid contract with its file and diagnostics, never as missing", async () => {
    await inProject(async project => {
      // The project's own contract suffix, read off a contract it has.
      const [first] = readdirSync(project.paths.contractsDir)
      const suffix = first.slice(first.indexOf("."))
      writeFileSync(
        join(project.paths.contractsDir, `broken${suffix}`),
        JSON.stringify({ id: "broken", props: "not an object" }),
      )
      const srv = liveServer(project.configPath)

      const got = await call(srv, "get_contract", { id: "broken" })
      expect(got.isError).toBe(true)
      expect(got.nothingFits).toBeUndefined()
      expect(got.error).toMatch(/contract "broken" is invalid/)
      expect(got.file).toBe(
        `${project.config.paths.contractsDir}/broken${suffix}`,
      )
      expect(got.diagnostics.length).toBeGreaterThan(0)
      expect(got.diagnostics.every(d => d.message)).toBe(true)

      const listed = await call(srv, "list_components")
      expect(listed.invalidContracts).toEqual([
        expect.objectContaining({
          file: got.file,
          id: "broken",
          diagnostics: got.diagnostics,
        }),
      ])
    })
  })

  it("returns a duplicate-id contract as invalid, from every owning file, never as valid", async () => {
    await inProject(async project => {
      const [first] = readdirSync(project.paths.contractsDir)
      const suffix = first.slice(first.indexOf("."))
      const body = readFileSync(join(project.paths.contractsDir, first), "utf8")
      const { id } = JSON.parse(body)
      writeFileSync(join(project.paths.contractsDir, `zz-copy${suffix}`), body)
      const srv = liveServer(project.configPath)

      const listed = await call(srv, "list_components")
      expect(listed.components.map(c => c.id)).not.toContain(id)
      const flagged = listed.invalidContracts.filter(entry => entry.id === id)
      expect(flagged).toHaveLength(2)

      const got = await call(srv, "get_contract", { id })
      expect(got.isError).toBe(true)
      expect(got.contract).toBeUndefined()
      expect(got.error).toMatch(new RegExp(`contract "${id}" is invalid`))
      expect(got.files).toEqual(flagged.map(entry => entry.file))
      expect(got.file).toBe(got.files[0])
      expect(got.diagnostics.map(d => d.code)).toEqual([
        "duplicate-contract-id",
        "duplicate-contract-id",
      ])

      const found = await call(srv, "find_component", { description: id })
      expect((found.matches ?? []).map(m => m.id)).not.toContain(id)
    })
  })

  it("with no config, every tool call is an error result naming the missing file", async () => {
    const empty = mkdtempSync(join(tmpdir(), "dd-mcp-noconfig-"))
    const originalCwd = process.cwd()
    process.chdir(empty)
    try {
      const srv = liveServer()
      for (const name of ["list_components", "list_tokens", "list_rules"]) {
        const result = await call(srv, name)
        expect(result.isError).toBe(true)
        expect(result.error).toMatch(/no config at .*design-delta\.json/)
        expect(result.components).toBeUndefined()
      }
      // And the stdio command starts anyway, so the agent hears why.
      const out = []
      const code = await run(["mcp"], {
        stdin: Readable.from([
          '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_components","arguments":{}}}\n',
        ]),
        stdout: { write: chunk => out.push(String(chunk)) },
        stderr: { write: () => {} },
      })
      expect(code).toBe(0)
      const response = JSON.parse(out.join(""))
      expect(response.result.isError).toBe(true)
      expect(JSON.parse(response.result.content[0].text).error).toMatch(
        /no config at .*design-delta\.json/,
      )
    } finally {
      process.chdir(originalCwd)
      rmSync(empty, { recursive: true, force: true })
    }
  })

  it("pages list results with a limit and a cursor", async () => {
    await inProject(async project => {
      const srv = liveServer(project.configPath)
      const all = await call(srv, "list_tokens")
      expect(all.total).toBe(all.tokens.length)
      expect(all.total).toBeGreaterThan(2)
      expect(all.nextCursor).toBeUndefined()

      const seen = []
      let cursor
      do {
        const page = await call(srv, "list_tokens", {
          limit: 2,
          ...(cursor ? { cursor } : {}),
        })
        expect(page.tokens.length).toBeLessThanOrEqual(2)
        expect(page.total).toBe(all.total)
        seen.push(...page.tokens)
        cursor = page.nextCursor
      } while (cursor)
      expect(seen).toEqual(all.tokens)

      for (const name of [
        "list_components",
        "list_rules",
        "get_findings",
        "get_coverage",
        "query_raw_values",
        "get_movers",
      ]) {
        const page = await call(srv, name, { limit: 1 })
        expect(page.isError).toBe(false)
        expect(page.total).toEqual(expect.any(Number))
        expect(page.limit).toBe(1)
      }

      // get_impact pages `usedBy` with the same cursor walk.
      const impact = await call(srv, "get_impact", { entity: "Badge" })
      expect(impact.isError).toBe(false)
      expect(impact.total).toBe(impact.usedBy.length)
      const walked = []
      cursor = undefined
      do {
        const page = await call(srv, "get_impact", {
          entity: "Badge",
          limit: 1,
          ...(cursor ? { cursor } : {}),
        })
        expect(page.usedBy.length).toBeLessThanOrEqual(1)
        expect(page.limit).toBe(1)
        walked.push(...page.usedBy)
        cursor = page.nextCursor
      } while (cursor)
      expect(walked).toEqual(impact.usedBy)

      for (const name of ["get_impact", "get_movers"]) {
        const result = await call(srv, name, { entity: "Badge", limit: 0 })
        expect(result.isError).toBe(true)
        expect(result.error).toMatch(/limit/)
      }

      for (const bad of [{ limit: 0 }, { limit: "5" }, { cursor: "nope" }]) {
        const result = await call(srv, "list_tokens", bad)
        expect(result.isError).toBe(true)
        expect(result.error).toMatch(/limit|cursor/)
      }
    })
  })

  it("caps an unpaged result by default instead of returning everything", async () => {
    await inProject(async project => {
      const tokens = JSON.parse(readFileSync(project.paths.tokensFile, "utf8"))
      tokens.bulk = Object.fromEntries(
        Array.from({ length: 150 }, (_, i) => [
          `t${i}`,
          { $type: "number", $value: i },
        ]),
      )
      writeFileSync(project.paths.tokensFile, JSON.stringify(tokens))
      const srv = liveServer(project.configPath)
      const listed = await call(srv, "list_tokens")
      expect(listed.isError).toBe(false)
      expect(listed.total).toBeGreaterThan(150)
      expect(listed.tokens.length).toBe(100)
      expect(listed.nextCursor).toBe("100")
    })
  })

  it("answers a batch or a non-object request with -32600", async () => {
    await inProject(async project => {
      const srv = liveServer(project.configPath)
      for (const message of [[], [{ jsonrpc: "2.0", id: 1 }], 42, "x", null]) {
        expect(await srv.handle(message)).toEqual({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: expect.any(String) },
        })
      }
      expect(await srv.handle({ jsonrpc: "2.0", id: 7 })).toEqual({
        jsonrpc: "2.0",
        id: 7,
        error: { code: -32600, message: expect.stringMatching(/method/) },
      })
    })
  })

  it("handles EPIPE on stdout: no unhandled error, the run settles with exit 1", async () => {
    await inProject(async project => {
      const stdout = new EventEmitter()
      stdout.write = () => {
        const err = Object.assign(new Error("write EPIPE"), { code: "EPIPE" })
        process.nextTick(() => stdout.emit("error", err))
        return false
      }
      const err = []
      const stdin = new Readable({ read() {} })
      const settled = run(["mcp", "--config", project.configPath], {
        stdin,
        stdout,
        stderr: { write: chunk => err.push(String(chunk)) },
      })
      stdin.push('{"jsonrpc":"2.0","id":1,"method":"ping"}\n')
      // stdin stays open: the broken pipe alone must end the run.
      const code = await settled
      expect(code).toBe(1)
      expect(err.join("")).toMatch(/EPIPE/)
      stdin.destroy()
    })
  })
})
