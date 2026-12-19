/**
 * cov-cli-mcp-server.test.js — `mcp-server.mjs` paths `cli-mcp.test.js`
 * leaves open: a `version` naming only the contract schema, the tokenizer
 * on no text, every paged tool refusing a bad `limit`, contract files that
 * fail before a contract id is known, a draft contract with no props, and
 * `get_coverage` over a skipped components census and over several
 * uncontracted components.
 *
 * The design provider is named through `listProviders()`, never spelled out
 * here: only a provider's own tests may name one.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { createMcpServer, words } from "../src/cli/mcp-server.mjs"
import { listProviders } from "../src/providers/index.mjs"
import { CONTRACT_SCHEMA_VERSION } from "../src/spec/contracts.mjs"
import {
  createSyntheticProject,
  SYNTHETIC_PATHS,
} from "./helpers/synthetic-project.mjs"

const PACKAGE_VERSION = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version

async function withProject(fn, overrides) {
  const project = createSyntheticProject(overrides)
  const cwd = process.cwd()
  process.chdir(project.root)
  try {
    return await fn(project)
  } finally {
    process.chdir(cwd)
    project.cleanup()
  }
}

function server(project) {
  return createMcpServer({
    config: project.config,
    root: project.root,
    packageVersion: PACKAGE_VERSION,
    globalOpts: { config: project.configPath },
  })
}

async function call(srv, name, args = {}) {
  const response = await srv.handle({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  })
  return {
    ...JSON.parse(response.result.content[0].text),
    isError: response.result.isError,
  }
}

const contractFile = (project, name) =>
  join(project.root, SYNTHETIC_PATHS.contractsDir, name)

describe("words", () => {
  it("reads no text as no words", () => {
    expect([...words(undefined)]).toEqual([])
    expect([...words("")]).toEqual([])
  })
})

describe("a `version` naming only the contract schema", () => {
  it("is answered when it matches, and refused when it does not", async () => {
    await withProject(async project => {
      const srv = server(project)
      const ok = await call(srv, "list_rules", {
        version: { contractSchema: CONTRACT_SCHEMA_VERSION },
        limit: 1,
      })
      expect(ok.isError).toBe(false)
      expect(ok.rules).toHaveLength(1)

      const refused = await srv.handle({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "list_rules",
          arguments: {
            version: { contractSchema: CONTRACT_SCHEMA_VERSION + 1 },
          },
        },
      })
      expect(refused.error.message).toContain("cannot be answered from it")
    })
  })
})

describe("every paged tool refuses a limit outside 1..1000", () => {
  it.each([
    ["list_components", {}],
    ["find_component", { description: "badge" }],
    ["find_token", { use: "color" }],
    ["get_coverage", {}],
    ["get_findings", {}],
    ["query_raw_values", {}],
    ["list_rules", {}],
  ])("%s", async (name, args) => {
    await withProject(async project => {
      const result = await call(server(project), name, { ...args, limit: 0 })
      expect(result.isError).toBe(true)
      expect(result.error).toBe("`limit` must be an integer from 1 to 1000")
    })
  })
})

describe("contract files that fail before an id is read from a diagnostic", () => {
  function writeBroken(project) {
    writeFileSync(contractFile(project, "broken.spec.json"), "{ not json")
    writeFileSync(contractFile(project, "listed.spec.json"), "[]\n")
    // An empty id fails the schema, and an empty id is never attached to a
    // diagnostic, so it is read back from the file itself.
    writeFileSync(
      contractFile(project, "unnamed.spec.json"),
      JSON.stringify({ id: "", title: "Unnamed" }),
    )
    // A valid draft: no code source and no props.
    writeFileSync(
      contractFile(project, "plain.spec.json"),
      JSON.stringify({ id: "plain", title: "Plain" }),
    )
  }

  it("list_components reports each by file, with an id only where the file declares one", async () => {
    await withProject(async project => {
      writeBroken(project)
      const result = await call(server(project), "list_components")
      expect(result.isError).toBe(false)
      expect(
        result.invalidContracts.map(({ file, id, diagnostics }) => ({
          file,
          id,
          codes: diagnostics.map(d => d.code),
        })),
      ).toEqual([
        {
          file: "specs/broken.spec.json",
          id: undefined,
          codes: ["invalid-json"],
        },
        {
          file: "specs/listed.spec.json",
          id: undefined,
          codes: ["invalid-contract-shape"],
        },
        {
          file: "specs/unnamed.spec.json",
          id: "",
          codes: expect.arrayContaining(["schema-violation"]),
        },
      ])
      for (const entry of result.invalidContracts.slice(0, 2))
        expect(entry).not.toHaveProperty("id")
      expect(result.components.find(c => c.id === "plain")).toEqual({
        id: "plain",
        title: "Plain",
        status: "published",
        props: [],
      })
    })
  })

  it("get_contract for an unknown id lists the invalid files beside the known ids", async () => {
    await withProject(async project => {
      writeBroken(project)
      const result = await call(server(project), "get_contract", {
        id: "nowhere",
      })
      expect(result.isError).toBe(true)
      expect(result.nothingFits).toBe(true)
      expect(result.knownIds).toEqual(["badge", "field", "plain"])
      expect(result.invalidContracts).toEqual([
        { file: "specs/broken.spec.json" },
        { file: "specs/listed.spec.json" },
        { file: "specs/unnamed.spec.json", id: "" },
      ])
    })
  })

  it("get_coverage gives a draft contract a row with no file", async () => {
    await withProject(async project => {
      writeBroken(project)
      const result = await call(server(project), "get_coverage")
      expect(result.components.find(row => row.id === "plain")).toEqual(
        expect.objectContaining({ file: null, draft: true, inCode: false }),
      )
    })
  })
})

describe("find_token", () => {
  it("says the description has no searchable words when it has none", async () => {
    await withProject(async project => {
      const result = await call(server(project), "find_token", { use: "a the" })
      expect(result).toEqual(
        expect.objectContaining({
          matches: [],
          nothingFits: true,
          reason: "the description has no searchable words",
        }),
      )
    })
  })
})

describe("get_coverage", () => {
  it("sorts several uncontracted components by file after the contracted ones", async () => {
    await withProject(async project => {
      for (const name of ["toolbar", "panel"])
        writeFileSync(
          join(project.paths.componentsDir, `${name}.tsx`),
          `export function X() {\n  return null\n}\n`,
        )
      const result = await call(server(project), "get_coverage")
      expect(result.components.map(row => row.id ?? row.file)).toEqual([
        "badge",
        "field",
        "src/ui/panel.tsx",
        "src/ui/toolbar.tsx",
      ])
    })
  })

  it("answers null counts, with the design provenance, when the components census was skipped", async () => {
    await withProject(
      async project => {
        // A project-local `typescript` outside the supported range: the
        // components census is skipped rather than run.
        const ts = join(project.root, "node_modules", "typescript")
        mkdirSync(ts, { recursive: true })
        writeFileSync(
          join(ts, "package.json"),
          JSON.stringify({
            name: "typescript",
            version: "1.0.0",
            main: "index.js",
          }),
        )
        writeFileSync(
          join(ts, "index.js"),
          'module.exports = { version: "1.0.0" }\n',
        )

        const result = await call(server(project), "get_coverage")
        expect(result.isError).toBe(false)
        expect(result.counts).toBeNull()
        expect(result.components).toBeNull()
        expect(result.skipped.components).toMatch(/typescript 1\.0\.0/)
        expect(result.provenance).toEqual(
          expect.objectContaining({ designComponents: expect.any(Object) }),
        )
      },
      { design: { provider: listProviders()[0] } },
    )
  })
})
