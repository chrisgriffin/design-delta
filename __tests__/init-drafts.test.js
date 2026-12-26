/**
 * init-drafts.test.js — the second half of `design-delta init`: it offers to
 * draft a contract for every component that has none, and says what it could
 * and could not read. Real files on both sides; the prompts are a fake that
 * takes every default and gives `draft` to the one yes/no question.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

import { runInit } from "../src/cli/commands/init.mjs"
import { renderDraftSummary } from "../src/cli/draft-summary.mjs"

import { captureIo } from "./helpers/cli-capture.mjs"
import { useTempRoot, writeJsonUnder } from "./helpers/temp-dir.mjs"

const temp = useTempRoot("design-delta-init-drafts-")

const CONFIG = {
  paths: { componentsDir: "ui", contractsDir: "contracts" },
}
const BUTTON =
  'export function Button({ size }: { size: "sm" | "lg" }) { return <button data-size={size} /> }'
const CARD =
  "export function Card({ title }: { title: string }) { return <div>{title}</div> }\n" +
  "export function CardHeader({ title }: { title: string }) { return <h2>{title}</h2> }"

function setUp(files) {
  for (const [path, value] of Object.entries(files))
    writeJsonUnder(temp.root, path, value)
}

function fakePrompts(draft) {
  const asked = []
  const cancelled = []
  return {
    asked,
    cancelled,
    prompts: {
      intro: () => {},
      outro: () => {},
      cancel: message => cancelled.push(message),
      isCancel: value => value === "CANCEL",
      text: async ({ initialValue }) => initialValue ?? "",
      select: async ({ initialValue }) => initialValue,
      confirm: async opts => {
        asked.push(opts)
        return draft
      },
    },
  }
}

async function init(argv, ctx = {}) {
  const { io, stdout, stderr } = captureIo()
  const code = await runInit(argv, {
    io,
    root: temp.root,
    isTTY: true,
    ...ctx,
  })
  return { code, out: stdout(), err: stderr() }
}

const contracts = (dir = "contracts") => {
  const path = join(temp.root, dir)
  return existsSync(path) ? readdirSync(path).sort() : []
}

describe("init — offering the drafts", () => {
  it("asks once, with the count, and drafts every component on yes", async () => {
    setUp({
      "design-delta.json": CONFIG,
      "ui/button.tsx": BUTTON,
      "ui/card.tsx": CARD,
    })
    const { prompts, asked } = fakePrompts(true)
    const { code, out } = await init([], { prompts })
    expect(code).toBe(0)
    expect(asked).toHaveLength(1)
    expect(asked[0].message).toBe(
      "3 components in ui have no contract. Draft one for each from the code as it is today, in contracts?",
    )
    expect(contracts()).toEqual([
      "button.contract.json",
      "card-header.contract.json",
      "card.contract.json",
    ])
    expect(out).toContain("Read 2 files and drafted 3 contracts.")
  })

  it("drafts nothing on no, and says how to later", async () => {
    setUp({ "design-delta.json": CONFIG, "ui/button.tsx": BUTTON })
    const { prompts, asked } = fakePrompts(false)
    const { code, out } = await init([], { prompts })
    expect(code).toBe(0)
    expect(asked[0].message).toContain("1 component in ui has no contract.")
    expect(contracts()).toEqual([])
    expect(out).toContain("No contract yet: 1 component in ui.")
    expect(out).toContain("design-delta scaffold --uncontracted")
  })

  it("writes nothing at all when the question is cancelled", async () => {
    setUp({ "ui/button.tsx": BUTTON, "components/card.tsx": CARD })
    const { prompts, cancelled } = fakePrompts("CANCEL")
    const { code } = await init([], { prompts })
    expect(code).toBe(1)
    expect(cancelled).toEqual(["Cancelled — nothing was written."])
    expect(existsSync(join(temp.root, "design-delta.json"))).toBe(false)
    expect(existsSync(join(temp.root, ".claude"))).toBe(false)
  })

  it("does not ask when --draft already answered", async () => {
    setUp({ "design-delta.json": CONFIG, "ui/button.tsx": BUTTON })
    const { prompts, asked } = fakePrompts(false)
    await init(["--draft"], { prompts })
    expect(asked).toEqual([])
    expect(contracts()).toEqual(["button.contract.json"])
  })

  it("--yes alone adds no contract: it also refreshes a set-up project", async () => {
    setUp({ "design-delta.json": CONFIG, "ui/button.tsx": BUTTON })
    const { code, out } = await init(["--yes"])
    expect(code).toBe(0)
    expect(contracts()).toEqual([])
    expect(out).toContain("No contract yet: 1 component in ui.")
  })

  it("--yes --draft drafts with no terminal", async () => {
    setUp({ "design-delta.json": CONFIG, "ui/button.tsx": BUTTON })
    const { code } = await init(["--yes", "--draft"], { isTTY: false })
    expect(code).toBe(0)
    const drafted = JSON.parse(
      readFileSync(join(temp.root, "contracts/button.contract.json"), "utf8"),
    )
    expect(drafted.props.size).toMatchObject({ values: ["sm", "lg"] })
  })
})

describe("init — nothing to draft", () => {
  it("says every component has a contract, and does not ask", async () => {
    setUp({ "design-delta.json": CONFIG, "ui/button.tsx": BUTTON })
    await init(["--yes", "--draft"])
    const { prompts, asked } = fakePrompts(true)
    const { out } = await init([], { prompts })
    expect(asked).toEqual([])
    expect(out).toContain("Every component in ui has a contract.")
  })

  it("says so when the directory holds no component", async () => {
    setUp({
      "design-delta.json": CONFIG,
      "ui/tokens.tsx": "export const size = 4",
    })
    const { out } = await init(["--yes", "--draft"])
    expect(out).toContain(
      "No component found in ui (1 file read), so no contract was drafted.",
    )
  })

  it("names the problem when the config is not valid", async () => {
    setUp({
      "design-delta.json": { ...CONFIG, rules: { "tokens/x": 7 } },
      "ui/button.tsx": BUTTON,
    })
    const { code, out } = await init(["--yes", "--draft"])
    expect(code).toBe(0)
    expect(out).toContain("No component was read: the config is not valid: ")
    expect(contracts()).toEqual([])
  })
})

it("reads the project from the config's own folder, as every other command does", async () => {
  setUp({
    "app/components/button.tsx": BUTTON,
    "components/other.tsx": CARD,
    "tokens.json": { a: { $value: "1px" } },
  })
  await init(["--yes", "--draft"], {
    globalOpts: { config: "app/design-delta.json" },
  })
  const config = JSON.parse(
    readFileSync(join(temp.root, "app/design-delta.json"), "utf8"),
  )
  expect(config.paths).toEqual({ componentsDir: "components" })
  expect(contracts("app/contracts")).toEqual(["button.contract.json"])
  expect(contracts()).toEqual([])
})

it.each([
  ["beside it", "design-delta.json", "", "./"],
  ["in a folder above it", "packages/app/design-delta.json", "", "../../"],
  [
    "in its own folder before one above",
    "packages/app/design-delta.json",
    "packages/app/",
    "./",
  ],
  ["nowhere yet", "packages/app/design-delta.json", null, "./"],
])(
  "points $schema at the installed schema %s",
  async (_where, config, installed, prefix) => {
    const SCHEMA = "node_modules/design-delta/schema/config.schema.json"
    setUp({
      "package.json": {},
      ...(installed === null ? {} : { [SCHEMA]: {} }),
      ...(installed ? { [installed + SCHEMA]: {} } : {}),
    })
    await init(["--yes"], { globalOpts: { config } })
    const written = JSON.parse(readFileSync(join(temp.root, config), "utf8"))
    expect(written.$schema).toBe(prefix + SCHEMA)
  },
)

describe("init — what it could and could not read", () => {
  it("names each component it could not draft, and each file with none", async () => {
    setUp({
      "design-delta.json": CONFIG,
      "ui/button.tsx": BUTTON,
      "ui/loose.tsx":
        "export function Loose(props) { return <i {...props} /> }",
      "ui/helpers.tsx": "export const size = 4",
      "contracts/other.contract.json": { id: "button", title: "Other" },
    })
    const { out } = await init(["--yes", "--draft"])
    expect(out).toContain("Read 3 files and drafted 0 contracts.")
    expect(out).toContain("2 components got no contract:")
    expect(out).toMatch(/Button \(ui\/button\.tsx\): id "button" is already/)
    expect(out).toMatch(/Loose \(ui\/loose\.tsx\): .+/)
    expect(out).toContain(
      "1 file had no component design-delta could find:\n    ui/helpers.tsx",
    )
    expect(out).not.toContain("Drafted in part:")
    expect(out).not.toContain("Each draft records")
  })

  it("says which contracts lack anatomy or styles, and which carry notes", () => {
    const drafted = (title, contract) => ({
      record: { title, output: `contracts/${title}.contract.json` },
      contract,
    })
    const text = renderDraftSummary(
      { files: ["/p/ui/a.tsx"], exported: [{ file: "ui/a.tsx" }] },
      {
        drafted: [
          drafted("Whole", { anatomy: { root: {} }, styles: { root: {} } }),
          drafted("Bare", {}),
          drafted("Noted", {
            anatomy: { root: { _scaffold: { todo: "x" }, a: null } },
            styles: { root: { variants: [{ _scaffold: { todo: "y" } }] } },
          }),
        ],
        refused: [],
      },
      {
        config: { conventions: { stylesSuffix: ".module.css" } },
        root: "/p",
      },
    )
    expect(text).not.toContain("Could not read:")
    expect(text).toMatch(/1 contract without anatomy, .+\n {4}Bare\n/)
    expect(text).toMatch(/1 contract without styles, .+\n {4}Bare\n/)
    expect(text).toContain("    contracts/Noted.contract.json: 2 notes")
  })

  it("says once that no style suffix is set, and shortens a long list", () => {
    const files = Array.from({ length: 12 }, (_, i) => `/p/ui/f${i}.tsx`)
    const text = renderDraftSummary(
      { files, exported: [] },
      {
        drafted: [
          {
            record: { title: "A", output: "a.contract.json" },
            contract: { anatomy: { root: {} } },
          },
        ],
        refused: [],
      },
      { config: {}, root: "/p" },
    )
    expect(text).toContain(
      "Every contract is without styles: `conventions.stylesSuffix` is not set",
    )
    expect(text).toContain("    ui/f9.tsx\n    and 2 more\n")
    expect(text).not.toContain("ui/f10.tsx")
  })
})
