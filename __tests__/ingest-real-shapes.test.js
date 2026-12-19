/**
 * ingest-real-shapes.test.js — issue #138: `ingest` reads the design tool's
 * responses as the tools actually return them. Five shapes the earlier
 * fixtures never carried, each driven through `main.mjs`'s `run` against the
 * synthetic project, plus the two plans that produce them:
 *
 *   1. a text style whose `lineHeight` is `{unit: "AUTO"}` (no value);
 *   2. a variables answer that is one page of several;
 *   3. a bindings result saved as `figma_execute` returns it
 *      (`{success, result, ...}`), and the plan's `timeout`/`fileKey`;
 *   4. bound ids the script could not resolve;
 *   5. malformed entries (`null`) among good ones.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { run } from "../src/cli/main.mjs"
import { serializeSnapshot } from "../src/cli/commands/ingest.mjs"
import {
  buildBindingsGatherPlan,
  buildTokenGatherPlan,
} from "../src/providers/figma/agent/plan.mjs"
import { validateDesignTokens } from "../src/providers/figma/normalize.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"

async function runCapture(argv) {
  const out = []
  const err = []
  const code = await run(argv, {
    stdout: { write: chunk => out.push(chunk) },
    stderr: { write: chunk => err.push(chunk) },
  })
  return { code, stdout: out.join(""), stderr: err.join("") }
}

async function withProject(fn) {
  const project = createSyntheticProject({ design: { provider: "figma" } })
  const originalCwd = process.cwd()
  process.chdir(project.root)
  try {
    return await fn(project)
  } finally {
    process.chdir(originalCwd)
    project.cleanup()
  }
}

function write(project, name, content) {
  writeFileSync(join(project.root, name), JSON.stringify(content))
  return name
}

function readSnapshot(project, result) {
  return readFileSync(join(project.root, result.snapshotPath), "utf8")
}

async function ingest(...args) {
  const { code, stdout, stderr } = await runCapture([
    "ingest",
    "--json",
    ...args,
  ])
  return { code, stderr, result: code === 0 ? JSON.parse(stdout) : null }
}

const COLLECTION = {
  id: "VariableCollectionId:1:1",
  name: "Semantic",
  defaultModeId: "1:0",
  modes: [{ modeId: "1:0", name: "Default" }],
}

const variable = (n, value) => ({
  id: `VariableID:1:${n}`,
  key: `k${n}`,
  name: `space/${n}`,
  resolvedType: "FLOAT",
  variableCollectionId: COLLECTION.id,
  valuesByMode: { "1:0": value },
})

// The tool's own answer to `format: "full", page, pageSize`: the data, and
// the page it is beside it.
const variablesPage = (currentPage, totalPages, variables) => ({
  provider: "figma",
  fileKey: "ACME123",
  tool: "figma_get_variables",
  gatheredAt: "2026-12-11T00:00:00.000Z",
  payload: {
    fileKey: "ACME123",
    source: "cache",
    format: "full",
    data: { variables, variableCollections: [COLLECTION] },
    pagination: {
      currentPage,
      pageSize: 2,
      totalVariables: totalPages * 2,
      totalPages,
      hasNextPage: currentPage < totalPages,
      hasPrevPage: currentPage > 1,
    },
  },
})

describe("ingest reads a non-finite value as absent (issue #138)", () => {
  it("omits a lineHeight of {unit: AUTO}, and the written file passes its own schema", async () => {
    await withProject(async project => {
      const rawPath = write(project, "styles.json", {
        provider: "figma",
        fileKey: "ACME123",
        tool: "figma_get_text_styles",
        payload: {
          styles: [
            {
              name: "Body",
              fontFamily: "Inter",
              fontStyle: "Regular",
              fontSize: 16,
              lineHeight: { unit: "AUTO" },
              letterSpacing: { value: 0, unit: "PIXELS" },
            },
          ],
        },
      })
      const { code, result } = await ingest("--tokens", rawPath)
      expect(code).toBe(0)
      const text = readSnapshot(project, result)
      expect(text).not.toContain("null")
      const snapshot = JSON.parse(text)
      expect(validateDesignTokens(snapshot).valid).toBe(true)
      const [body] = snapshot.tokens
      expect(body.style.lineHeight).toBeUndefined()
      expect(body.style.letterSpacing).toEqual({ value: 0, unit: "PIXELS" })
      expect(body.value).toContain("lineHeight: auto")
    })
  })

  it("validates the snapshot as written, so a NaN the object hides is caught", () => {
    const snapshot = {
      tokens: [{ name: "Body", value: "x", style: { fontSize: Number.NaN } }],
    }
    // The object itself passes: Ajv reads NaN as a number.
    expect(validateDesignTokens(snapshot).valid).toBe(true)
    const written = serializeSnapshot(snapshot, validateDesignTokens)
    expect(written.text).toContain('"fontSize": null')
    expect(written.valid).toBe(false)
    expect(written.errors.join("\n")).toContain("fontSize")
  })
})

describe("ingest reads a paged variables answer (issue #138)", () => {
  it("states the pages never gathered as a skip, and still ingests page 1", async () => {
    await withProject(async project => {
      const rawPath = write(
        project,
        "vars.json",
        variablesPage(1, 3, [variable(1, 4), variable(2, 8)]),
      )
      const { code, result } = await ingest("--tokens", rawPath)
      expect(code).toBe(0)
      expect(result.counts.tokens).toBe(2)
      const reasons = result.skipped.map(s => s.reason).join("\n")
      expect(reasons).toContain("page(s) 2, 3 of 3")
      expect(reasons).toContain("ACME123")
    })
  })

  it("joins every page of a file into one census, with no skip", async () => {
    await withProject(async project => {
      const aliasOnPage2 = {
        ...variable(3, { type: "VARIABLE_ALIAS", id: "VariableID:1:1" }),
        resolvedValuesByMode: { Default: { value: 4 } },
      }
      const p1 = write(
        project,
        "vars.json",
        variablesPage(1, 2, [variable(1, 4), variable(2, 8)]),
      )
      const p2 = write(
        project,
        "vars-page-2.json",
        variablesPage(2, 2, [aliasOnPage2]),
      )
      const { code, result } = await ingest("--tokens", p2, p1)
      expect(code).toBe(0)
      expect(result.skipped).toEqual([])
      expect(result.counts.filesIngested).toBe(2)
      const snapshot = JSON.parse(readSnapshot(project, result))
      expect(snapshot.tokens.map(t => t.name)).toEqual([
        "space/1",
        "space/2",
        "space/3",
      ])
      // A local alias into another page resolves to its name: the pages are
      // one file.
      const alias = snapshot.tokens.find(t => t.name === "space/3")
      expect(alias.aliasOf).toBe("space/1")
      expect(snapshot.provenance.files).toBe(2)
    })
  })

  it("asks for page 1 explicitly, then plans one target per page once it is saved", () => {
    const first = buildTokenGatherPlan(["ACME123:1:2"], "snap/raw")
    const variables = first.targets.filter(
      t => t.tool === "figma_get_variables",
    )
    expect(variables).toHaveLength(1)
    expect(variables[0].args).toMatchObject({ page: 1, pageSize: 100 })

    const saved = variablesPage(1, 3, [])
    const paged = buildTokenGatherPlan(["ACME123:1:2"], "snap/raw", {
      readRaw: path =>
        path === "snap/raw/ACME123-variables.json" ? saved : undefined,
    })
    const pages = paged.targets.filter(t => t.tool === "figma_get_variables")
    expect(pages.map(t => [t.args.page, t.outputPath])).toEqual([
      [1, "snap/raw/ACME123-variables.json"],
      [2, "snap/raw/ACME123-variables-page-2.json"],
      [3, "snap/raw/ACME123-variables-page-3.json"],
    ])
  })

  it("gather --tokens reads the saved page 1 and plans every page", async () => {
    await withProject(async project => {
      const before = JSON.parse(
        (await runCapture(["gather", "--tokens"])).stdout,
      )
      const first = before.targets.find(t => t.tool === "figma_get_variables")
      mkdirSync(dirname(join(project.root, first.outputPath)), {
        recursive: true,
      })
      writeFileSync(
        join(project.root, first.outputPath),
        JSON.stringify(variablesPage(1, 2, [])),
      )
      const after = JSON.parse(
        (await runCapture(["gather", "--tokens"])).stdout,
      )
      const pages = after.targets
        .filter(t => t.tool === "figma_get_variables")
        .map(t => t.args.page)
      expect(pages).toEqual([1, 2])
    })
  })
})

describe("ingest reads figma_execute's own answer (issue #138)", () => {
  const RESULT = {
    "10:20": {
      name: "Field",
      type: "COMPONENT",
      nodes: 3,
      usedVars: ["fg/default"],
      unresolved: [],
    },
  }

  it("unwraps {success, result, ...} and merges the result", async () => {
    await withProject(async project => {
      const rawPath = write(project, "bindings.json", {
        provider: "figma",
        fileKey: "ACME123",
        tool: "figma_execute",
        payload: {
          success: true,
          result: RESULT,
          timestamp: 1765411200000,
          fileContext: { fileName: "Library", fileKey: "ACME123" },
        },
      })
      const { code, result } = await ingest("--bindings", rawPath)
      expect(code).toBe(0)
      expect(result.skipped).toEqual([])
      expect(result.counts.components).toBe(1)
      const snapshot = JSON.parse(readSnapshot(project, result))
      const field = snapshot.components.find(c => c.nodeId === "10:20")
      expect(field.usedVars).toEqual(["fg/default"])
    })
  })

  it.each([
    [
      "with a null result",
      { success: false, result: null, error: "Execution timed out" },
    ],
    [
      "with no result key, as the tool returns it",
      { success: false, error: "Execution timed out" },
    ],
  ])(
    "a failed run is a stated skip naming the tool's error (%s)",
    async (_label, payload) => {
      await withProject(async project => {
        const rawPath = write(project, "bindings.json", {
          provider: "figma",
          fileKey: "ACME123",
          tool: "figma_execute",
          payload,
        })
        const { code, result } = await ingest("--bindings", rawPath)
        expect(code).toBe(0)
        expect(result.skipped.map(s => s.reason).join("\n")).toContain(
          "Execution timed out",
        )
      })
    },
  )

  it("the bindings plan passes timeout and fileKey", () => {
    const plan = buildBindingsGatherPlan(["ACME123:10:20"], "snap/raw")
    const [target] = plan.targets
    expect(target.args.fileKey).toBe("ACME123")
    expect(target.args.timeout).toBeGreaterThan(5000)
    expect(target.args.timeout).toBeLessThanOrEqual(300000)
  })
})

describe("ingest reports unresolved binding ids (issue #138)", () => {
  it("merges the resolved names and states the unresolved ids as a skip", async () => {
    await withProject(async project => {
      const rawPath = write(project, "bindings.json", {
        provider: "figma",
        fileKey: "ACME123",
        tool: "figma_execute",
        payload: {
          "10:20": {
            name: "Field",
            type: "COMPONENT",
            nodes: 3,
            usedVars: ["fg/default"],
            unresolved: ["VariableID:abc/5:6", "VariableID:abc/5:6"],
          },
        },
      })
      const { code, result } = await ingest("--bindings", rawPath)
      expect(code).toBe(0)
      expect(result.counts.components).toBe(1)
      const reasons = result.skipped.map(s => s.reason)
      expect(reasons).toHaveLength(1)
      expect(reasons[0]).toContain("ACME123:10:20")
      expect(reasons[0]).toContain("1 bound variable id(s)")
      expect(reasons[0]).toContain("VariableID:abc/5:6")
      const snapshot = JSON.parse(readSnapshot(project, result))
      expect(
        snapshot.components.find(c => c.nodeId === "10:20").usedVars,
      ).toEqual(["fg/default"])
    })
  })
})

describe("ingest skips a malformed entry and keeps the rest (issue #138)", () => {
  it("variables: [null], a null collection and a null mode", async () => {
    await withProject(async project => {
      const rawPath = write(project, "vars.json", {
        provider: "figma",
        fileKey: "ACME123",
        tool: "figma_get_variables",
        payload: {
          data: {
            variables: [null, variable(1, 4), "junk"],
            variableCollections: [
              null,
              { ...COLLECTION, modes: [null, ...COLLECTION.modes] },
            ],
          },
        },
      })
      const { code, result } = await ingest("--tokens", rawPath)
      expect(code).toBe(0)
      expect(result.counts.tokens).toBe(1)
      const reasons = result.skipped.map(s => s.reason)
      expect(reasons).toEqual([
        "variables[0]: not an object — skipped",
        "variables[2]: not an object — skipped",
      ])
    })
  })

  it("styles: [null]", async () => {
    await withProject(async project => {
      const rawPath = write(project, "styles.json", {
        provider: "figma",
        fileKey: "ACME123",
        tool: "figma_get_text_styles",
        payload: {
          styles: [
            null,
            {
              name: "Body",
              fontFamily: "Inter",
              fontStyle: "Regular",
              fontSize: 16,
            },
          ],
        },
      })
      const { code, result } = await ingest("--tokens", rawPath)
      expect(code).toBe(0)
      expect(result.counts.tokens).toBe(1)
      expect(result.skipped.map(s => s.reason)).toEqual([
        "styles[0]: not an object — skipped",
      ])
    })
  })

  it("a component whose VARIANT option list is not a list", async () => {
    await withProject(async project => {
      const good = {
        name: "Field",
        nodeId: "10:20",
        type: "COMPONENT",
        properties: {},
      }
      const bad = {
        name: "Badge",
        nodeId: "30:40",
        type: "COMPONENT_SET",
        properties: {
          size: {
            name: "size",
            type: "VARIANT",
            key: "size",
            variantOptions: 5,
          },
        },
      }
      const rawPath = write(project, "components.json", {
        provider: "figma",
        fileKey: "ACME123",
        payload: [bad, good],
      })
      const { code, result } = await ingest(rawPath)
      expect(code).toBe(0)
      expect(result.counts.components).toBe(1)
      // The project's earlier census bound Badge; the carry-forward skip that
      // says so is the existing #418 report, not this one.
      expect(result.skipped.map(s => s.reason)).toContain(
        '[0]: Badge (30:40): VARIANT property "size" has an option list that is not a list — skipped',
      )
    })
  })

  it("a VARIANT option list that is null reads as no options, as before", async () => {
    await withProject(async project => {
      const component = {
        name: "Badge",
        nodeId: "30:40",
        type: "COMPONENT_SET",
        properties: {
          size: {
            name: "size",
            type: "VARIANT",
            key: "size",
            variantOptions: null,
          },
        },
      }
      const rawPath = write(project, "components.json", {
        provider: "figma",
        fileKey: "ACME123",
        payload: [component],
      })
      const { code, result } = await ingest(rawPath)
      expect(code).toBe(0)
      expect(result.counts.components).toBe(1)
      expect(result.skipped.map(s => s.reason).join("\n")).not.toContain(
        "not a list",
      )
    })
  })

  it.each([
    ["a string", "sm"],
    ["an object", { a: 1 }],
  ])(
    "a VARIANT option list that is %s is still skipped",
    async (_label, variantOptions) => {
      await withProject(async project => {
        const component = {
          name: "Badge",
          nodeId: "30:40",
          type: "COMPONENT_SET",
          properties: {
            size: {
              name: "size",
              type: "VARIANT",
              key: "size",
              variantOptions,
            },
          },
        }
        const rawPath = write(project, "components.json", {
          provider: "figma",
          fileKey: "ACME123",
          payload: [component],
        })
        const { code, result } = await ingest(rawPath)
        expect(code).toBe(0)
        expect(result.skipped.map(s => s.reason).join("\n")).toContain(
          "has an option list that is not a list",
        )
      })
    },
  )
})
