/**
 * read-share.test.js — `npm run public-systems`: the independent count of
 * what a file exports, and one whole run over a small repository made here, so
 * nothing in the suite needs the network.
 */

import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { countableExports } from "../scripts/public-systems/count-exports.mjs"
import {
  compare,
  measure,
  readOf,
  runPublicSystems,
} from "../scripts/public-systems/run.mjs"

import { runAsMain } from "./helpers/cov-scripts-run-as-main.mjs"
import { useScriptSandbox } from "./helpers/script-sandbox.mjs"
import { writeUnder } from "./helpers/temp-dir.mjs"

const sandbox = useScriptSandbox("public-systems-")

describe("countableExports", () => {
  const count = (text, file = "x.tsx") => [
    ...countableExports(file, text).keys(),
  ]

  it("counts every way a component is exported, once each", () => {
    expect(
      count(`
        export function Card() {}
        export const Chip = forwardRef(() => null), { rest } = parts
        const Cell = make("div"), size = 1
        function Tag() {}
        export { Cell, Cell as Box, Tag as Root, size, size as Size }
        export default Chip`),
    ).toEqual(["Card", "Chip", "Cell", "Tag"])
  })

  it("counts a class, however it is exported", () => {
    expect(
      count(`
        export class Tooltip extends React.Component {}
        class Foo {}
        class Bar {}
        export abstract class Base {}
        export { Foo }
        export default Bar`),
    ).toEqual(["Tooltip", "Base", "Foo", "Bar"])
    expect(count("export default class extends Component {}")).toEqual([
      "default",
    ])
    expect(count("export default class Panel {}")).toEqual(["Panel"])
  })

  it("knows each by every name it could be drafted under", () => {
    const names = (text, file) =>
      Object.fromEntries(
        [...countableExports(file, text)].map(([local, all]) => [
          local,
          [...all],
        ]),
      )
    expect(
      names(
        `const Cell = make("td")
        function Tag() {}
        export { Cell, Cell as Box, Tag as Root }
        export default function () {}`,
        "ui/date-picker.tsx",
      ),
    ).toEqual({
      Cell: ["Cell", "DatePickerCell", "Box", "DatePickerBox"],
      Tag: ["Tag", "Root", "DatePickerRoot"],
      default: ["default", "DatePicker"],
    })
  })

  it("knows a part by the name of a file that has more than one word", () => {
    const [names] = countableExports(
      "ui/tab-list.primitive.tsx",
      "export function Item() {}",
    ).values()
    expect([...names]).toEqual(["Item", "TabListPrimitiveItem"])
  })

  it("counts a default export with no name, and one named default", () => {
    expect(count("export default function () {}")).toEqual(["default"])
    expect(count("export default memo(() => null)")).toEqual(["default"])
    expect(count("const Tag = () => null\nexport { Tag as default }")).toEqual([
      "Tag",
    ])
    expect(count("const use = () => 1\nexport { use as default }")).toEqual([])
  })

  it("leaves out what is plainly not one", () => {
    expect(
      count(`
        import { Other } from "./other"
        export type T = string
        export interface I {}
        export const useThing = () => 1
        export const SIZES = make()
        export const Sizes = { sm: 1 } as const
        export const List = [1] satisfies number[]
        export const Label = "x"
        export const Cache = new Map()
        export const Ctx = React.createContext(null)
        export declare const Later
        export { type T as U, Other }
        export type { I as J }
        export * from "./other"
        export default { a: 1 }`),
    ).toEqual([])
  })
})

describe("readOf", () => {
  const exported = new Map([
    ["ui/item.tsx", [new Set(["Item"])]],
    ["ui/cell.tsx", [new Set(["Cell", "Box"]), new Set(["Row"])]],
    ["ui/pick.tsx", [new Set(["default", "Pick"])]],
  ])

  it("credits only a component drafted under one of its names", () => {
    expect(
      readOf(exported, [
        { file: "ui/item.tsx", title: "Root" },
        { file: "ui/cell.tsx", title: "Box" },
        { file: "ui/cell.tsx", title: "Cell" },
        { file: "ui/pick.tsx", title: "Pick" },
        { file: "ui/other.tsx", title: "Item" },
      ]),
    ).toBe(2)
  })
})

describe("compare", () => {
  const before = { components: 9, read: 5, structure: 4, errors: 1 }

  it.each([
    ["the same", {}, false, "as the baseline"],
    ["more read", { read: 6 }, false, "read was 5"],
    ["fewer read", { read: 4 }, true, "read was 5"],
    ["fewer errors", { errors: 0 }, false, "errors was 1"],
    [
      "more errors, though more was read",
      { read: 6, errors: 2 },
      true,
      "read was 5, errors was 1",
    ],
  ])("%s", (_what, change, worse, note) => {
    expect(compare({ ...before, ...change }, before)).toEqual({ worse, note })
  })

  it("has nothing to say about a system with no baseline", () => {
    expect(compare(before, undefined)).toEqual({
      worse: false,
      note: "not in the baseline",
    })
  })
})

describe("runPublicSystems", () => {
  const git = (...args) =>
    execFileSync("git", ["-C", join(sandbox.dir, "repo"), ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()

  // A library of three components, one of which nothing says is one.
  function library(config = {}) {
    const files = {
      "lib/ui/card.tsx":
        "export function Card({ title }: { title: string }) { return <div>{title}</div> }\n" +
        'export const Cell = tableElement("td")\n',
      "lib/ui/chip.tsx": "export function Chip() { return <b /> }\n",
      "lib/ui/chip.stories.tsx": "export function Basic() { return <b /> }\n",
      "lib/ui/old/tag.tsx": "export function Tag() { return <b /> }\n",
      "lib/ui/sizes.ts": "export const Sizes = make()\n",
      "lib/ui/none.tsx": "export const none = 1\n",
      "docs/page.tsx": "export function Page() { return <b /> }\n",
    }
    for (const [path, text] of Object.entries(files))
      writeUnder(join(sandbox.dir, "repo"), path, text)
    git("init", "-q")
    git("add", ".")
    git(
      ...["-c", "user.name=t", "-c", "user.email=t@example.com"],
      ...["-c", "commit.gpgsign=false", "commit", "-qm", "x"],
    )
    return {
      name: "tiny",
      repo: join(sandbox.dir, "repo"),
      commit: git("rev-parse", "HEAD"),
      root: "lib",
      sparse: ["lib"],
      config: {
        paths: { componentsDir: "ui", ignore: ["ui/old"] },
        ...config,
      },
    }
  }

  const options = system => ({
    systems: [system],
    baselinePath: join(sandbox.dir, "baseline.json"),
    cacheDir: join(sandbox.dir, "cache"),
  })
  const printed = () => sandbox.log.mock.calls.flat().join("\n")

  it("writes a baseline, then holds later runs to it", async () => {
    const run = options(library())
    expect(await runPublicSystems(["--update"], run)).toBe(0)
    expect(printed()).toContain(
      "OK    tiny: 2 of 3 components read (66%), structure of 2, 0 errors — not in the baseline",
    )
    const baseline = JSON.parse(readFileSync(run.baselinePath, "utf8"))
    expect(baseline).toEqual({
      tiny: { components: 3, read: 2, structure: 2, errors: 0 },
    })

    expect(await runPublicSystems(["tiny"], run)).toBe(0)
    expect(printed()).toContain("— as the baseline")

    baseline.tiny.read = 3
    writeFileSync(run.baselinePath, JSON.stringify(baseline))
    expect(await runPublicSystems([], run)).toBe(1)
    expect(printed()).toContain("WORSE tiny: 2 of 3 components read (66%)")
  }, 60_000)

  it("fetches only the folders it reads, and undoes an edit to them", async () => {
    const system = library({ paths: { componentsDir: "ui" } })
    const { cacheDir } = options(system)
    const first = await measure(system, cacheDir)
    expect(first).toMatchObject({ components: 4, read: 3 })
    const dir = join(cacheDir, `tiny-${system.commit.slice(0, 12)}`)
    expect(existsSync(join(dir, "docs"))).toBe(false)
    expect(existsSync(join(dir, "lib/.design-delta-contracts"))).toBe(false)

    writeFileSync(join(dir, "lib/ui/chip.tsx"), "")
    expect(await measure(system, cacheDir)).toEqual(first)
  }, 60_000)

  it("stops when the engine cannot run, and says why", async () => {
    const system = library({ paths: { componentsDir: "ui" }, nonsense: true })
    const run = options(system)
    await expect(runPublicSystems([], run)).rejects.toThrow(
      /^design-delta scaffold failed: .*nonsense/s,
    )
  }, 60_000)

  it("names the systems there are when it is given another", async () => {
    const run = { systems: [{ name: "tiny" }], baselinePath: "", cacheDir: "" }
    expect(await runPublicSystems(["huge"], run)).toBe(1)
    expect(sandbox.error).toHaveBeenCalledWith(
      "No system named huge. There are: tiny.",
    )
  })

  // Run as `npm run public-systems` runs it, with a name it does not have so
  // that nothing is fetched.
  it("reads its own list and arguments when run as a script", async () => {
    const script = fileURLToPath(
      new URL("../scripts/public-systems/run.mjs", import.meta.url),
    )
    expect(await runAsMain(script, ["huge"])).toBe(1)
    expect(sandbox.error.mock.calls.flat().join()).toContain("mantine")
  })
})
