/**
 * public-systems.test.js — what running the engine on public design systems
 * got wrong (issue #243), each reproduced in a small project.
 * `rendered-styles.test.js` holds the one that needs a page.
 */

import { existsSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import ts from "typescript"

import { runInit } from "../src/cli/commands/init.mjs"
import { censusComponentUsage } from "../src/sources/code.mjs"
import { createImportResolver, importsIn } from "../src/sources/imports.mjs"
import { compilerOptions } from "../src/sources/react/extract.mjs"
import { captureIo, inProject, runMain } from "./helpers/cli-capture.mjs"
import { useTempRoot, writeJsonUnder } from "./helpers/temp-dir.mjs"

const temp = useTempRoot("dd-public-")
const write = files => {
  for (const [path, value] of Object.entries(files))
    writeJsonUnder(temp.root, path, value)
}
const fs = { existsSync, readFileSync, statSync }

const config = { paths: { componentsDir: "ui" } }
const usedFiles = () =>
  censusComponentUsage(config, { root: temp.root }).usages.map(
    ({ file, usedBy }) => [file, usedBy.map(use => `${use.file}:${use.line}`)],
  )

describe("a component imported in the ways real libraries write it (issue #243)", () => {
  const button = "export const Button = () => <button />\n"

  it("counts an import through a path alias as used", () => {
    write({
      // Comments and trailing commas, as tsconfig allows; `//` and `,}` in a
      // string are not either.
      "tsconfig.json": `{
        // the alias
        "compilerOptions": {
          /* from the root */ "paths": { "@/*": ["./missing/*", "./*"], },
          "outDir": "http://x,}",
        },
      }`,
      "ui/button.tsx": button,
      "ui/dialog.tsx": `import * as React from "react"
import type { Props } from "@/ui/types"
import { Button } from "@/ui/button"
`,
      "ui/types.ts": "export type Props = {}",
    })
    expect(usedFiles()).toEqual([["ui/button.tsx", ["ui/dialog.tsx:3"]]])
  })

  it("counts an import by the extension the build emits as used", () => {
    write({
      "ui/button.tsx": button,
      "ui/real.js": "export const real = 1",
      "ui/real.tsx": "export const Real = () => null",
      "ui/dialog.tsx": `import { Button } from "./button.js"
import { real } from "./real.js"
`,
    })
    expect(usedFiles()).toEqual([
      ["ui/button.tsx", ["ui/dialog.tsx:1"]],
      ["ui/real.js", ["ui/dialog.tsx:2"]],
    ])
  })

  it("answers `impact` with them", async () => {
    write({
      "design-delta.json": config,
      "tsconfig.json": { compilerOptions: { baseUrl: "." } },
      "ui/button.tsx": button,
      "ui/dialog.tsx": 'import { Button } from "ui/button"',
    })
    const { stdout } = await inProject({ root: temp.root }, () =>
      runMain(["--quiet", "impact", "Button"]),
    )
    expect(stdout).toContain("ui/dialog.tsx:1")
  })

  it("reads each statement on its own", () => {
    expect(
      importsIn(`import "./reset.css"
import type { A } from "./a"
import {
  B, // don't stop here
} from "./b"
export * from './c'
const D = lazy(() => import("./d"))
const text = "taken from " + "./e"
`).map(({ specifier }) => specifier),
    ).toEqual(["./b", "./c", "./d"])
  })
})

describe("the path aliases a project declares", () => {
  const resolved = (specifier, from = "ui", root = temp.root) => {
    const path = createImportResolver(
      join(temp.root, from),
      fs,
      root,
    )(join(temp.root, from, "x.tsx"), specifier)
    return path && path.slice(temp.root.length + 1)
  }

  it("come from the config it extends, relative to where they are written", () => {
    write({
      "base/tsconfig.json": { compilerOptions: { paths: { "#ui": "./ui" } } },
      "base/ui/index.ts": "",
      "app/tsconfig.json": { extends: ["../base", "../none", 3] },
      "app/ui/x.tsx": "",
    })
    expect(resolved("#ui", "app/ui")).toBe("base/ui/index.ts")
    expect(resolved("react", "app/ui")).toBeNull()
  })

  it("come from a project it references when it holds none itself", () => {
    write({
      "tsconfig.json": {
        references: [{ path: "./tsconfig.node.json" }, { path: "./app" }, null],
      },
      "tsconfig.node.json": { references: [{ path: "." }] },
      "app/tsconfig.json": {
        compilerOptions: { baseUrl: "..", paths: { "@/*": ["ui/*"] } },
      },
      "ui/a.tsx": "",
    })
    expect(resolved("@/a")).toBe("ui/a.tsx")
    expect(resolved("ui/a")).toBe("ui/a.tsx")
    expect(resolved("@/none")).toBeNull()
  })

  it("prefer an exact name, then the longest match", () => {
    write({
      "jsconfig.json": {
        compilerOptions: {
          paths: {
            "@/*": ["any/*"],
            "@/ui/*": ["ui/*"],
            "@/ui/a": ["exact/a"],
            "@/b*.js": ["ui/b*"],
          },
        },
      },
      "any/ui/a.ts": "",
      "exact/a.ts": "",
      "ui/a.ts": "",
      "ui/b.ts": "",
      "ui/b1.ts": "",
    })
    expect(resolved("@/ui/a")).toBe("exact/a.ts")
    expect(resolved("@/ui/b")).toBe("ui/b.ts")
    expect(resolved("@/b1.js")).toBe("ui/b1.ts")
    expect(resolved("..")).toBeNull()
  })

  it("come only from the nearest config, even one that sets none", () => {
    write({
      "tsconfig.json": { compilerOptions: { paths: { "@/*": ["web/*"] } } },
      "web/a.ts": "",
      "ui/tsconfig.json": { compilerOptions: { strict: true } },
      "ui/a.ts": "",
      "lib/jsconfig.json": {},
    })
    expect(resolved("@/a")).toBeNull()
    expect(resolved("@/a", "lib")).toBeNull()
    expect(resolved("@/a", "app")).toBe("web/a.ts")
    expect(censusComponentUsage(config, { root: temp.root }).usages).toEqual([])
  })

  it("never come from a config above the project root", () => {
    write({
      "tsconfig.json": { compilerOptions: { paths: { "@/*": ["web/*"] } } },
      "web/a.ts": "",
    })
    expect(resolved("@/a", "app/ui", join(temp.root, "app"))).toBeNull()
    expect(resolved("@/a", "app/ui", "/elsewhere")).toBe("web/a.ts")
  })

  it("skip a target that is not a string, and paths that are not an object", () => {
    write({
      "tsconfig.json": {
        compilerOptions: {
          paths: { "@/*": [null, 3, {}, "ui/*"], "#x": 3, "#y": [null] },
        },
      },
      "ui/a.ts": "",
    })
    expect(resolved("@/a")).toBe("ui/a.ts")
    expect(resolved("#x")).toBeNull()
    expect(resolved("#y")).toBeNull()
    for (const paths of [["ui/*"], "ui/*", 3]) {
      write({ "tsconfig.json": { compilerOptions: { paths } } })
      expect(resolved("ui/a")).toBeNull()
    }
  })

  it("are none when the config cannot be read", () => {
    write({ "tsconfig.json": "{ not json", "ui/a.ts": "" })
    expect(resolved("@/a")).toBeNull()
    write({ "tsconfig.json": "null" })
    expect(resolved("./a")).toBe("ui/a.ts")
  })
})

describe("a prop named with a leading underscore (issue #243)", () => {
  const box = `type Props = { size: string; __size?: string }
export const Box = ({ __size, size }: Props) => <div title={size}>{__size}</div>
`

  it("is not drafted by scaffold, and not reported as undeclared", async () => {
    write({
      "design-delta.json": {
        paths: { componentsDir: "ui", contractsDir: "ui" },
      },
      "ui/box.tsx": box,
    })
    await inProject({ root: temp.root }, async () => {
      const scaffold = await runMain(["scaffold", "Box", "--json"])
      expect(JSON.parse(scaffold.stdout).propCount).toBe(1)
      const contract = JSON.parse(
        readFileSync(join(temp.root, "ui/box.contract.json"), "utf8"),
      )
      expect(Object.keys(contract.props)).toEqual(["size"])
      const audit = await runMain(["audit", "--components", "--json"])
      expect(
        JSON.parse(audit.stdout).findings.map(finding => finding.ruleId),
      ).not.toContain("components/prop-unexpected")
    })
  })
})

describe("a project's TypeScript config (issue #243)", () => {
  it("is read without listing the project's files", () => {
    write({
      "tsconfig.json": { compilerOptions: { paths: { "@/*": ["./*"] } } },
    })
    const listed = []
    const watched = {
      ...ts,
      sys: { ...ts.sys, readDirectory: dir => listed.push(dir) && [] },
    }
    expect(compilerOptions(watched, temp.root).paths).toEqual({
      "@/*": ["./*"],
    })
    expect(listed).toEqual([])
  })
})

describe("init on a config with nothing to add (issue #243)", () => {
  it("says so at the end of the wizard too", async () => {
    write({ "design-delta.json": { $schema: "x", paths: { a: 1 } } })
    const outros = []
    const prompts = {
      intro: () => {},
      outro: text => outros.push(text),
      isCancel: () => false,
      text: ({ initialValue }) => initialValue,
      select: ({ initialValue }) => initialValue,
    }
    const { io } = captureIo()
    expect(
      await runInit([], {
        globalOpts: {},
        io,
        root: temp.root,
        isTTY: true,
        prompts,
      }),
    ).toBe(0)
    expect(outros[0]).toMatch(/^Nothing to change in .*design-delta\.json\n/)
  })

  it("leaves the file's bytes alone and says so", async () => {
    const own = `{ "$schema": "./node_modules/design-delta/schema/config.schema.json",
  "paths": { "styleRoots": ["css"], "componentsDir": "ui" } }`
    write({ "design-delta.json": own, "ui/box.tsx": "" })
    const { code, stdout } = await inProject({ root: temp.root }, () =>
      runMain(["init", "--yes"]),
    )
    expect(code).toBe(0)
    expect(stdout).toMatch(
      /^design-delta init: up-to-date .*design-delta\.json/,
    )
    expect(readFileSync(join(temp.root, "design-delta.json"), "utf8")).toBe(own)
  })
})
