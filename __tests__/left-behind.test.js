/**
 * left-behind.test.js — what a rename or a deletion leaves behind, and the
 * imports a package makes of itself (issue #270).
 */

import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import { runLeftoverBindingsCheck } from "../src/modules/components.mjs"
import { runGoneTokensCheck } from "../src/modules/styles.mjs"
import { connectedComponents } from "../src/providers/figma/codegen.mjs"
import { createImportResolver } from "../src/sources/imports.mjs"
import { listExports } from "../src/sources/react/extract.mjs"
import { runMain } from "./helpers/cli-capture.mjs"
import { useTempRoot, writeJsonUnder } from "./helpers/temp-dir.mjs"

const temp = useTempRoot("dd-left-")
const write = files => {
  for (const [path, value] of Object.entries(files))
    writeJsonUnder(temp.root, path, value)
}
const run = (...argv) =>
  runMain([
    ...argv,
    "--quiet",
    "--config",
    join(temp.root, "design-delta.json"),
  ])
const audit = async (...argv) =>
  JSON.parse((await run("audit", ...argv, "--json")).stdout)
const found = async (ruleId, ...argv) =>
  (await audit(...argv)).findings.filter(finding => finding.ruleId === ruleId)

const component = name => `export function ${name}() { return <div /> }\n`
const contract = (id, title, more = {}) => ({
  id,
  title,
  sources: { code: { path: `ui/${id}.tsx` } },
  props: {},
  anatomy: { root: { type: "container", element: "div" } },
  ...more,
})

describe("an import by the package's own names (issue #270)", () => {
  const resolved = (specifier, from = "ui/page.tsx") => {
    const at = createImportResolver(
      join(temp.root, "ui"),
      { existsSync, readFileSync, statSync },
      temp.root,
    )(join(temp.root, from), specifier)
    return at && at.slice(temp.root.length + 1)
  }

  it("counts a component imported either way as used, in `audit` and `impact`", async () => {
    write({
      "design-delta.json": { paths: { componentsDir: "ui" } },
      "package.json": {
        name: "@acme/kit",
        imports: { "#ui/*": "./ui/*.tsx" },
        exports: { "./*": "./ui/*.tsx" },
      },
      "ui/card.tsx": component("Card"),
      "ui/badge.tsx": component("Badge"),
      "ui/lone.tsx": component("Lone"),
      "ui/page.tsx":
        'import { Card } from "#ui/card"\nimport { Badge } from "@acme/kit/badge"\n',
      "contracts/card.contract.json": contract("card", "Card"),
      "contracts/badge.contract.json": contract("badge", "Badge"),
      "contracts/lone.contract.json": contract("lone", "Lone"),
    })
    const unused = await found("components/unused-component")
    expect(unused.map(({ entity }) => entity)).toEqual(["lone"])
    expect((await run("impact", "Card")).stdout).toContain("ui/page.tsx:1")
  })

  it("takes the source among an entry's conditions, and skips other packages", () => {
    write({
      "package.json": {
        name: "kit",
        imports: {
          "#card": {
            types: "./dist/card.d.ts",
            default: ["./dist/card.js", "./ui/card.tsx"],
          },
          "#built": { default: "./dist/card.js" },
          "#dep": "lodash",
          "#none/*": null,
        },
        exports: "./ui/index.ts",
      },
      "dist/card.d.ts": "",
      "dist/card.js": "",
      "ui/card.tsx": "",
      "ui/index.ts": "",
    })
    expect(resolved("#card")).toBe("ui/card.tsx")
    expect(resolved("#built")).toBe("dist/card.js")
    expect(resolved("kit")).toBe("ui/index.ts")
    for (const none of ["#dep", "#none/x", "#gone", "kit/card", "kitten"])
      expect(resolved(none)).toBeNull()
  })

  it("opens every file of a package with no `exports`, by its nearest manifest", () => {
    write({
      "package.json": { name: "kit", main: "ui/main.js" },
      "ui/main.ts": "",
      "ui/card.tsx": "",
      "ui/inner/package.json": { name: "inner" },
      "ui/inner/index.ts": "",
    })
    expect(resolved("kit")).toBe("ui/main.ts")
    expect(resolved("kit/ui/card")).toBe("ui/card.tsx")
    expect(resolved("inner")).toBeNull()
    expect(resolved("inner", "ui/inner/a.ts")).toBe("ui/inner/index.ts")
    write({ "package.json": "[]" })
    expect(resolved("kit")).toBeNull()
  })
})

describe("a contract that binds a token that is gone (issue #270)", () => {
  const color = $value => ({ $type: "color", $value })
  const styled = (id, title, styles) => contract(id, title, { styles })
  const project = tokens =>
    write({
      "design-delta.json": { paths: { componentsDir: "ui" } },
      "tokens.json": tokens,
      "ui/card.tsx": component("Card"),
    })

  it("is reported with the token to bind now, or that there is none", async () => {
    project({
      color: {
        brand: color("#0000ff"),
        old: color("#ff0000"),
        kept: color("#00ff00"),
      },
    })
    write({
      "contracts/card.contract.json": styled("card", "Card", {
        root: {
          base: {
            background: { token: "color.brand" },
            color: { token: "color.old" },
            border: { color: { token: "color.kept" } },
            maxWidth: { token: "color.typo" },
          },
        },
      }),
    })
    await run("snapshot")
    expect(await found("styles/token-gone")).toEqual([])

    write({
      "tokens.json": {
        color: { accent: color("#0000ff"), kept: color("#00ff00") },
      },
    })
    const [renamed, removed, ...others] = await found("styles/token-gone")
    expect(others).toEqual([])
    expect(renamed).toMatchObject({
      severity: "warn",
      side: "spec",
      entity: "card",
      message:
        'contract "card" binds "root" to the token "color.brand", which the tokens file does not have — the token "color.brand" it named is gone since the last `design-delta snapshot`, and "color.accent" came in with its value: bind "color.accent"',
      data: {
        token: "color.brand",
        elements: ["root"],
        renamedTo: ["color.accent"],
        useInstead: ["color.accent"],
        subject: { token: "color.brand" },
      },
    })
    expect(removed.message).toMatch(
      /"color\.old" it named is gone since the last `design-delta snapshot`, and no new token has its value$/,
    )
    expect((await audit("--contract", "card")).findings).toContainEqual(renamed)
  })

  it("is not called fixed by a run that read no tokens", async () => {
    project({ color: { a: color("#0000ff") } })
    write({
      "design-delta.json": {
        paths: { componentsDir: "ui" },
        exemptions: {
          "styles/token-gone": [{ entity: "card", reason: "moving" }],
        },
      },
      "contracts/card.contract.json": contract("card", "Card"),
    })
    const stale = "coverage/stale-exemption"
    expect(await found(stale, "--styles")).toEqual([])
    expect(await found(stale, "--styles", "--tokens")).toHaveLength(1)
  })

  it("reads an id by its property: another spelling, a mode, a part", () => {
    const tokens = [
      { id: "set/light.fontWeight.bold", value: 700 },
      { id: "set/light.color.accent", value: "blue" },
      {
        id: "text",
        $type: "typography",
        value: { fontFamily: "Inter", fontSize: "14px" },
      },
    ]
    const styles = {
      label: {
        base: {
          color: { token: "set.color.brand" },
          background: { token: "set" },
          fontWeight: { token: "set.font-weight.bold" },
          fontSize: { token: "body.font-size" },
          lineHeight: { token: "broken" },
        },
      },
      icon: { base: { color: { token: "set.color.brand" } } },
    }
    const findings = runGoneTokensCheck(
      [{ id: "tag", contract: { styles } }],
      { tokens, excluded: ["broken"] },
      { conventions: { cssVarPrefix: "--set-" } },
      new Map([
        ["set/light.color.brand", ["set/light.color.accent"]],
        ["set/dark.color.brand", []],
        ["body", ["text"]],
        ["broken", []],
      ]),
    )
    expect(
      findings.map(({ data }) => [data.token, data.elements, data.useInstead]),
    ).toEqual([
      ["set.color.brand", ["icon", "label"], ["set.color.accent"]],
      ["body.font-size", ["label"], ["text.font-size"]],
    ])
    expect(findings[0].message).toContain('binds "icon" and "label" to')
  })
})

describe("a binding left over for a component that is gone (issue #270)", () => {
  const connect = (name, from) =>
    `import figma from "@figma/code-connect"
import { ${name} } from "${from}"
figma.connect(${name}, "https://figma.com/design/a/B?node-id=1-2", {})
`
  const config = {
    paths: { componentsDir: "ui" },
    conventions: { codeConnectSuffix: ".figma.tsx" },
    design: { provider: "figma" },
  }
  const left = async (...argv) =>
    (await found("components/binding-left-over", ...argv)).map(
      ({ data }) => `${data.path} ${data.component}`,
    )

  it("is reported when no file has it, or its file no longer exports it", async () => {
    write({
      "design-delta.json": config,
      "tsconfig.json": {
        compilerOptions: {
          paths: { "@/*": ["./*"], "~/*": ["./*"], "@acme/*": ["./*"] },
        },
      },
      "node_modules/@acme/icons/package.json": {},
      "ui/card.tsx": component("Card"),
      "ui/card.figma.tsx": connect("Card", "./card"),
      "ui/gone.figma.tsx": `${connect("Gone", "./gone")}figma.connect(Gone, "https://figma.com/design/a/B?node-id=1-3", {})\n`,
      "ui/aliased.figma.tsx": connect("Aliased", "@/ui/aliased"),
      "ui/part.figma.tsx": connect("CardOld", "./card"),
      "ui/phone.native.tsx": component("Phone"),
      "ui/phone.figma.tsx": connect("Phone", "./phone"),
      "ui/tilde.figma.tsx": connect("Tilde", "~/ui/tilde"),
      "ui/icons.figma.tsx": connect("Icon", "@acme/icons"),
      "ui/other.figma.tsx": connect("Other", "@elsewhere/other/x"),
      // A contract still expects this one, and says so itself.
      "ui/planned.figma.tsx": connect("Planned", "./planned"),
      "contracts/planned.contract.json": contract("planned", "Planned"),
    })
    expect(await left()).toEqual([
      "ui/aliased.figma.tsx Aliased",
      "ui/gone.figma.tsx Gone",
      "ui/part.figma.tsx CardOld",
      "ui/tilde.figma.tsx Tilde",
    ])
    const [, gone, part] = await found("components/binding-left-over")
    expect(gone).toMatchObject({
      severity: "warn",
      side: "code",
      entity: "ui/gone.figma.tsx",
      message:
        '"ui/gone.figma.tsx" connects "Gone", which the code does not have: "./gone" leads to no file — delete the call, or the file when it holds no other, or point its import at where the component is now',
      data: { subject: { component: "Gone" } },
    })
    expect(part.message).toContain('"./card" does not export it')
    expect(await left("--code-only")).toEqual([])
  })

  it("follows what a barrel passes on, and says nothing past a package", async () => {
    write({
      "design-delta.json": config,
      "ui/card.tsx": `${component("Card")}export default Card\n`,
      "ui/index.ts": 'export * from "./card"\nexport * from "./loop"\n',
      "ui/loop.ts": 'export * from "./index"\n',
      "ui/open.ts": 'export * from "some-package"\n',
      "ui/common.js": "module.exports = {}\n",
      "ui/a.figma.tsx": connect("Card", "./index"),
      "ui/b.figma.tsx": connect("Gone", "./index"),
      "ui/c.figma.tsx": connect("default as Card", "./index").replace(
        "connect(default as Card",
        "connect(Card",
      ),
      "ui/d.figma.tsx": connect("Gone", "./open"),
      "ui/e.figma.tsx": connect("Gone", "./common"),
      "ui/draft.tsx": "export class {}\nexport const Other = 1\n",
      "ui/g.figma.tsx": connect("Draft", "./draft"),
      "ui/f.figma.tsx": connect("* as Kit", "./card")
        .replace("{ * as Kit }", "* as Kit")
        .replace("connect(* as Kit", "connect(Kit.Gone"),
    })
    expect(await left()).toEqual([
      "ui/b.figma.tsx Gone",
      "ui/c.figma.tsx Card",
      "ui/g.figma.tsx Draft",
    ])
  })

  it("reads only the staged binding files under --staged", async () => {
    write({
      "design-delta.json": config,
      "ui/a.figma.tsx": connect("A", "./a"),
      "ui/b.figma.tsx": connect("B", "./b"),
    })
    const git = (...args) => execFileSync("git", ["-C", temp.root, ...args])
    git("init", "-q")
    git("add", "ui/b.figma.tsx")
    expect(await left("--staged")).toEqual(["ui/b.figma.tsx B"])
  })

  it("needs a project that has binding files, and is a rule like any other", async () => {
    write({
      "design-delta.json": { ...config, conventions: {} },
      "ui/gone.figma.tsx": connect("Gone", "./gone"),
    })
    expect(await left()).toEqual([])
    expect(
      runLeftoverBindingsCheck(
        [{ file: "a", component: "B", specifier: "./b", fileFound: false }],
        { rules: { "components/binding-left-over": "off" } },
      ),
    ).toEqual([])
  })

  it("reads each call's component and where it is imported from", () => {
    const source = `import figma from "@figma/code-connect"
import "./side-effect"
import Card, { Item as Row } from "./card"
import * as Menu from "./menu"
const Local = () => null
figma.connect(Card, "u", {})
if (true) figma.connect(Row, "u")
figma.connect(Menu.Item.Label, "u")
figma.connect("u", {})
figma.connect(Local, "u")
figma.connect()
`
    expect(connectedComponents(source)).toEqual([
      { component: "Card", specifier: "./card", exportName: "default" },
      { component: "Row", specifier: "./card", exportName: "Item" },
      { component: "Menu.Item.Label", specifier: "./menu", exportName: null },
    ])
    expect(connectedComponents(source, { tsModuleName: "no-such" })).toEqual([])
    expect(connectedComponents(null)).toEqual([])
  })

  it("lists what a file exports, however it is written", () => {
    const names = text => {
      write({ "a.tsx": text })
      return listExports(join(temp.root, "a.tsx"), { root: temp.root })
    }
    expect(
      names(`export const { Root, parts: [, Item] } = make(), Solo = 1
export default function () {}
export class Box {}
export { a, b as c }
export * as All from "./x"
export * from "./y"
const hidden = 1
`),
    ).toEqual({
      names: ["Root", "Item", "Solo", "default", "Box", "a", "c", "All"],
      from: ["./y"],
    })
    expect(
      names("export class {}\nexport function () {}\nexport const A = 1"),
    ).toEqual({
      names: ["A"],
      from: [],
    })
    expect(names("export default 1")).toEqual({ names: ["default"], from: [] })
    expect(names("export = thing")).toBeNull()
    expect(names("module.exports = 1")).toBeNull()
    expect(
      listExports(join(temp.root, "none.tsx"), { root: temp.root }),
    ).toBeNull()
  })
})
