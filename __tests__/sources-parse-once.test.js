/**
 * sources-parse-once.test.js — an audit parses each source file once, and
 * parses a changed one again (issue #217).
 *
 * The count comes from a real `audit` over a project whose own `typescript`
 * is the engine's, with `createSourceFile` logging each file it is given.
 */

import { readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"

import ts from "typescript"

import { extractComponent } from "../src/sources/react/extract.mjs"
import { extractJsxComponent } from "../src/sources/react/jsx.mjs"
import { createFileProgram } from "../src/sources/react/program.mjs"
import { runMain } from "./helpers/cli-capture.mjs"
import { makeTempRoot, removeTempRoot } from "./helpers/temp-dir.mjs"

const real = createRequire(import.meta.url).resolve("typescript")

let root
afterEach(() => {
  removeTempRoot(root)
})

const component = (name, type) =>
  `import type { ${type} } from "../types"\nexport function ${name}({ tone }: { tone: ${type} }) { return <b>{tone}</b> }\n`

const contract = id => ({
  schemaVersion: 1,
  id,
  title: id[0].toUpperCase() + id.slice(1),
  sources: { code: { path: `components/${id}.tsx` } },
  anatomy: { root: { type: "container", element: "b" } },
  props: { tone: { type: "enum", values: ["a", "b"], required: true } },
})

const auditProject = () => {
  root = makeTempRoot("dd-parse-once-", {
    "design-delta.json": {
      paths: { componentsDir: "components", contractsDir: "components" },
    },
    "node_modules/typescript/package.json": {
      name: "typescript",
      version: ts.version,
      main: "index.js",
    },
    "node_modules/typescript/index.js": `
      const real = require(${JSON.stringify(real)})
      const { appendFileSync } = require("node:fs")
      const { join } = require("node:path")
      module.exports = {
        ...real,
        createSourceFile(...args) {
          appendFileSync(join(__dirname, "parsed.log"), args[0] + "\\n")
          return real.createSourceFile(...args)
        },
      }`,
    "types.ts": 'export type Tone = "a" | "b"\n',
    "components/one.tsx": component("One", "Tone"),
    "components/two.tsx": component("Two", "Tone"),
    "components/one.contract.json": contract("one"),
    "components/two.contract.json": contract("two"),
  })
}

const audit = async () => {
  const log = join(root, "node_modules/typescript/parsed.log")
  writeFileSync(log, "")
  const { stdout } = await runMain([
    "audit",
    "--json",
    "--quiet",
    "--config",
    join(root, "design-delta.json"),
  ])
  return {
    ...JSON.parse(stdout),
    parsed: readFileSync(log, "utf8").split("\n").filter(Boolean).sort(),
  }
}

const mismatches = ({ findings }) =>
  findings
    .filter(f => f.ruleId === "components/enum-values-mismatch")
    .map(f => f.entity)

describe("one audit", () => {
  it("parses each file once, whoever imports it and whichever check reads it", async () => {
    auditProject()
    const { parsed, counts, findings } = await audit()

    expect(counts).toMatchObject({ components: 2, anatomyComponents: 2 })
    expect(findings.filter(f => f.severity === "error")).toEqual([])
    expect(parsed).toEqual([...new Set(parsed)])
    for (const file of ["components/one.tsx", "components/two.tsx", "types.ts"])
      expect(parsed.filter(path => path.endsWith(`/${file}`))).toHaveLength(1)
    // The type libraries, the expensive part.
    expect(parsed.some(path => /\/lib\.[^/]*d\.ts$/.test(path))).toBe(true)
  })

  it("reads a changed file again in the same process, and only that one", async () => {
    auditProject()
    expect(mismatches(await audit())).toEqual([])

    // Same length, so only the file's times say it changed.
    writeFileSync(join(root, "types.ts"), 'export type Tone = "a" | "c"\n')
    const changed = await audit()
    expect(mismatches(changed)).toEqual(["one", "two"])
    expect(changed.parsed.map(path => path.endsWith("/types.ts"))).toEqual([
      true,
    ])
  })
})

describe("createFileProgram", () => {
  const options = { target: ts.ScriptTarget.ES2022 }

  it("does not answer for a file that has since been deleted", () => {
    root = makeTempRoot("dd-parse-once-", { "a.ts": "export const a = 1\n" })
    const file = join(root, "a.ts")
    expect(
      createFileProgram(ts, file, options).getSourceFile(file),
    ).toBeTruthy()
    rmSync(file)
    expect(
      createFileProgram(ts, file, options).getSourceFile(file),
    ).toBeUndefined()
  })

  it("holds one project's files, parsed one way", () => {
    root = makeTempRoot("dd-parse-once-", { "a.ts": "export const a = 1\n" })
    const file = join(root, "a.ts")
    const read = (project, extra) =>
      createFileProgram(
        ts,
        file,
        { ...options, ...extra },
        project,
      ).getSourceFile(file)

    const first = read("one")
    expect(read("one", { noResolve: true })).toBe(first)
    expect(read("one", { target: ts.ScriptTarget.ES5 })).not.toBe(first)

    const again = read("one")
    expect(read("two")).not.toBe(again)
    expect(read("one")).not.toBe(again)
  })

  it("gives the props census the same answer after the structure census read the file", () => {
    root = makeTempRoot("dd-parse-once-", {
      "types.ts": 'export type Tone = "a" | "b"\n',
      "components/one.tsx": component("One", "Tone"),
      "components/two.tsx": component("One", "Tone"),
    })
    const one = join(root, "components/one.tsx")
    const two = join(root, "components/two.tsx")
    const structure = extractJsxComponent(one, { root, label: "x" })
    const after = extractComponent(one, { root, label: "x" })
    const first = extractComponent(two, { root, label: "x", title: "One" })

    expect(structure.component.root.tag).toBe("b")
    expect(after.component.props).toEqual([
      { name: "tone", type: "enum", values: ["a", "b"], required: true },
    ])
    expect(after.component.props).toEqual(first.component.props)
  })
})
