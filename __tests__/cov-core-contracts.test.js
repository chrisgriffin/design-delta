/**
 * cov-core-contracts.test.js — contract loading and validation on the paths
 * the main suite leaves unpinned. `checkContractSemantics` runs on whatever
 * object it is handed, so the malformed-shape cases call it directly; the
 * schema, file and discovery cases go through `validateContract`,
 * `loadContract` and `loadContracts` with files in a temp dir.
 */

import fs, { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  CONTRACT_SCHEMA_VERSION,
  checkContractSemantics,
  contractApiView,
  findContractFiles,
  loadContract,
  loadContracts,
  validateContract,
} from "../src/spec/contracts.mjs"

describe("checkContractSemantics — shapes the schema would reject", () => {
  it("skips non-object variants, nodes, props, styles, variant entries, combinations and subcomponents", () => {
    const diagnostics = checkContractSemantics({
      id: "widget",
      props: { size: 5 },
      anatomy: {
        root: { type: "container", children: ["leaf"] },
        leaf: 5,
        $variants: { broken: 5 },
      },
      styles: {
        root: 5,
        leaf: { variants: [5, { when: 5 }] },
      },
      invalidVariantCombinations: [5],
      subcomponents: { Part: 5 },
    })
    expect(diagnostics).toEqual([])
  })

  it("reads a contract with no string id, and no file, with neither on its diagnostics", () => {
    const diagnostics = checkContractSemantics({
      id: 5,
      anatomy: { root: { children: ["ghost", "phantom"] } },
    })
    expect(diagnostics).toEqual([
      {
        code: "unknown-anatomy-child",
        path: "anatomy.root.children[0]",
        message:
          'anatomy node "root" lists child "ghost", which is not declared in anatomy (declared: root)',
      },
      {
        code: "unknown-anatomy-child",
        path: "anatomy.root.children[1]",
        message:
          'anatomy node "root" lists child "phantom", which is not declared in anatomy (declared: root)',
      },
    ])
  })

  it("leaves the declared list off when nothing is declared to name", () => {
    const diagnostics = checkContractSemantics(
      {
        id: "widget",
        anatomy: {
          root: { children: ["text"], presentIf: "shown" },
          text: { content: { $prop: "label" } },
        },
        styles: {
          panel: {},
        },
        invalidVariantCombinations: [{ tone: "loud" }],
      },
      { file: "w.contract.json" },
    )
    const messages = Object.fromEntries(
      diagnostics.map(d => [d.code, d.message]),
    )
    expect(messages["unknown-content-prop"]).toBe(
      'anatomy node "text" binds its content to prop "label", which is not declared in props',
    )
    expect(messages["unknown-present-if-prop"]).toBe(
      'anatomy node "root" is conditional on prop "shown", which is not declared in props',
    )
    expect(messages["unknown-style-element"]).toBe(
      'styles declares element "panel", which is not in anatomy (declared: root, text)',
    )
    expect(messages["unknown-variant-prop"]).toBe(
      'invalidVariantCombinations forbids "tone" = "loud", but "tone" is not a declared enum prop',
    )
    expect(diagnostics.every(d => d.file === "w.contract.json")).toBe(true)
  })

  it('says "anatomy is empty" for a style element when there is no anatomy', () => {
    const [diagnostic] = checkContractSemantics({
      id: "widget",
      styles: { root: {} },
    })
    expect(diagnostic.message).toBe(
      'styles declares element "root", which is not in anatomy (anatomy is empty)',
    )
  })

  it("leaves the declared list off a style variant's unknown prop when no prop is declared", () => {
    const [diagnostic] = checkContractSemantics({
      id: "widget",
      anatomy: { root: {} },
      styles: { root: { variants: [{ when: { tone: "loud" } }] } },
    })
    expect(diagnostic).toMatchObject({
      code: "unknown-variant-prop",
      message:
        'style variant for "root" applies when "tone" is "loud", but "tone" is not declared in props',
    })
  })

  it("names the declared subcomponents when an instance points at another", () => {
    const [diagnostic] = checkContractSemantics({
      id: "widget",
      anatomy: {
        root: { type: "instance", instanceOf: "#/subcomponents/Missing" },
      },
      subcomponents: { Header: {}, Footer: {} },
    })
    expect(diagnostic.message).toBe(
      'anatomy node "root" instantiates "#/subcomponents/Missing", but no subcomponent "Missing" is declared (declared: Footer, Header)',
    )
  })

  it("reports a cycle entered from outside it, starting at its smallest node", () => {
    const diagnostics = checkContractSemantics({
      id: "widget",
      anatomy: {
        root: { children: ["z"] },
        z: { children: ["y"] },
        y: { children: ["z"] },
      },
    })
    expect(diagnostics.map(d => d.message)).toContain(
      "anatomy has a cycle: y -> z -> y",
    )
  })
})

describe("validateContract — schema diagnostics", () => {
  it("names an enum's allowed values, and puts no contractId on a contract without a string id", () => {
    const { ok, diagnostics } = validateContract({
      id: 5,
      title: "Widget",
      status: "bogus",
    })
    expect(ok).toBe(false)
    expect(diagnostics).toEqual([
      {
        code: "schema-violation",
        file: "<contract>",
        path: "id",
        message: "id must be string",
      },
      {
        code: "schema-violation",
        file: "<contract>",
        path: "status",
        message: "status must be one of: published, draft, deprecated",
      },
    ])
  })

  it("reports each distinct message once when several keys break one rule", () => {
    const { diagnostics } = validateContract({
      id: "widget",
      title: "Widget",
      anatomy: {
        root: {
          type: "container",
          attributes: { "1bad": "x", "2bad": "y" },
        },
      },
    })
    expect(diagnostics.map(d => d.message)).toEqual([
      "anatomy.root.attributes has an invalid key: property name must be valid",
      'anatomy.root.attributes must match pattern "^[A-Za-z][A-Za-z0-9:-]*$"',
    ])
  })

  it("orders two root-level errors, which carry an empty path, by message", () => {
    const { diagnostics } = validateContract({})
    expect(diagnostics.map(d => [d.path, d.message])).toEqual([
      ["", "contract is missing required property 'id'"],
      ["", "contract is missing required property 'title'"],
    ])
  })

  it("puts no contractId on a newer or outdated schema diagnostic without an id", () => {
    const newer = validateContract({
      schemaVersion: CONTRACT_SCHEMA_VERSION + 1,
    })
    expect(newer.diagnostics).toEqual([
      expect.not.objectContaining({ contractId: expect.anything() }),
    ])
    expect(newer.diagnostics[0].code).toBe("contract-schema-newer")

    const older = validateContract({ schemaVersion: 0, title: "Widget" })
    const outdated = older.diagnostics.find(
      d => d.code === "contract-schema-outdated",
    )
    expect(outdated).toBeDefined()
    expect(outdated.contractId).toBeUndefined()
  })
})

describe("contractApiView", () => {
  it("skips a prop that is not an object", () => {
    expect(contractApiView({ props: { a: 5, b: { type: "string" } } })).toEqual(
      { b: { type: "string", required: true } },
    )
  })
})

describe("loadContract / loadContracts — files", () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "dd-cov-contracts-"))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it("names null and a non-object scalar as the document's shape", () => {
    const nullFile = join(dir, "null.contract.json")
    const numberFile = join(dir, "number.contract.json")
    writeFileSync(nullFile, "null")
    writeFileSync(numberFile, "5")
    expect(loadContract(nullFile).diagnostics[0].message).toBe(
      `${nullFile} must contain a single contract object (got null)`,
    )
    expect(loadContract(numberFile).diagnostics[0].message).toBe(
      `${numberFile} must contain a single contract object (got number)`,
    )
  })

  it("finds contracts by a suffix written without .json", () => {
    writeFileSync(join(dir, "a.spec.json"), "{}")
    writeFileSync(join(dir, "b.txt"), "{}")
    const { files } = findContractFiles(
      {
        paths: { contractsDir: "." },
        conventions: { contractSuffix: ".spec" },
      },
      { root: dir },
    )
    expect(files).toEqual([join(dir, "a.spec.json")])
  })

  it("scans the root itself, labels a read error with its config key, and says so on the bus", () => {
    mkdirSync(join(dir, "ui"))
    const file = join(dir, "ui", "widget.contract.json")
    writeFileSync(file, "{}")
    const events = []
    const failingFs = {
      ...fs,
      readFileSync: () => {
        throw new Error("EIO")
      },
    }
    const result = loadContracts(
      { paths: { contractsDir: dir } },
      {
        root: dir,
        fs: failingFs,
        onProgress: {
          start: (...args) => events.push(["start", ...args]),
          skip: (...args) => events.push(["skip", ...args]),
        },
      },
    )
    expect(result.ok).toBe(false)
    expect(result.diagnostics).toEqual([
      {
        code: "read-error",
        file: "ui/widget.contract.json",
        message: `could not read ${file}: EIO`,
        key: "paths.contractsDir",
      },
    ])
    expect(events).toEqual([
      ["start", "contracts", `scanning ${dir}`],
      ["skip", "contracts", "1 diagnostic(s)"],
    ])
  })
})
