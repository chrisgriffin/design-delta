/**
 * unchecked-styling.test.js — a run never scores or passes over what it did
 * not check (issue #216): no contract means no score, a component whose
 * styling was not read says so, and one that sets no styling stays quiet.
 */

import { runMain } from "./helpers/cli-capture.mjs"
import { makeTempRoot, removeTempRoot } from "./helpers/temp-dir.mjs"
import { MISSING_TS_MODULE } from "./helpers/typescript-missing.mjs"
import { runUnreadStylingCheck } from "../src/modules/styles.mjs"
import { censusStyling } from "../src/sources/react/styling.mjs"

const RULE = "styles/styling-unread"

const contract = (id, code = {}, rest = {}) => ({
  schemaVersion: 1,
  id,
  title: id[0].toUpperCase() + id.slice(1),
  sources: { code: { path: `components/${id}.tsx`, ...code } },
  props: {},
  ...rest,
})

const component = (name, jsx, before = "") =>
  `${before}export function ${name}() { return ${jsx} }\n`

const TOKENS = { color: { $type: "color", ink: { $value: "#111111" } } }

let root
afterEach(() => {
  removeTempRoot(root)
})

const project = (files, config = {}) => {
  root = makeTempRoot("dd-unchecked-", {
    "design-delta.json": {
      paths: { contractsDir: "components", tokensFile: "tokens.json" },
      ...config,
    },
    ...files,
  })
}

const run = (command, ...flags) =>
  runMain([
    command,
    ...flags,
    "--quiet",
    "--config",
    `${root}/design-delta.json`,
  ])

const json = async (command, ...flags) =>
  JSON.parse((await run(command, "--json", ...flags)).stdout)

describe("a run with nothing to score has no score", () => {
  it("says why when no contract is loaded, tokens or not", async () => {
    project({
      "tokens.json": TOKENS,
      "components/tag.tsx": component("Tag", '<b className="p-4" />'),
    })
    const payload = await json("verify")
    expect(payload.healthScore).toBeNull()
    expect(payload.healthScoreReason).toBe("no contract loaded")
    expect(payload.healthScorePillars.valueDiscipline).toBeNull()

    const { stdout } = await run("verify")
    expect(stdout).toContain("health score: none (no contract loaded)")
    expect(stdout).not.toContain("100/100")
  })

  it("has none when the contracts name no stylesheet, and lists each component", async () => {
    project({
      "components/tag.tsx": component("Tag", '<b className="bg-[#f00]" />'),
      "components/tag.contract.json": contract("tag"),
    })
    const { code, stdout } = await run("verify")
    expect(code).toBe(0)
    expect(stdout).toContain(
      "health score: none (no style declaration was read)",
    )
    const { findings } = await json("audit", "--styles")
    expect(findings).toEqual([
      expect.objectContaining({
        ruleId: RULE,
        severity: "review",
        entity: "tag",
        message:
          'the styling of "tag" was not checked: its contract names no stylesheet, but the code sets class names',
      }),
    ])
  })

  it("fails --fail-below, even at 0 and with --allow-skipped", async () => {
    project({
      "components/tag.tsx": component("Tag", '<b className="p-4" />'),
      "components/tag.contract.json": contract("tag"),
    })
    const { code, stdout } = await run(
      "verify",
      "--allow-skipped",
      "--fail-below",
      "0",
    )
    expect(code).toBe(1)
    expect(stdout).toContain(
      "FAIL  no health score to compare with --fail-below 0",
    )
  })

  it("is said in the report too", async () => {
    project({ "components/tag.tsx": component("Tag", "<b />") })
    const { stdout } = await run("report", "--format", "terminal")
    expect(stdout).toContain("Health score: none (no contract loaded)")
  })

  it("scores the rest, naming the part it did not check, once styles are read", async () => {
    project({
      "components/tag.tsx": component(
        "Tag",
        "<b className={s.root} />",
        'import s from "./tag.module.css"\n',
      ),
      "components/tag.module.css": ".root { color: red }\n",
      "components/tag.contract.json": contract("tag", {
        styles: "components/tag.module.css",
      }),
    })
    const { stdout } = await run("verify")
    expect(stdout).toContain(
      "health score: 100/100 (value discipline 60/60, token health not checked, consistency not checked, critical issues 10/10)",
    )
    expect((await json("audit", "--styles")).findings).toEqual([])
  })
})

describe("which components are reported", () => {
  it("reports declared styles no stylesheet was compared with, and names an imported one", () => {
    const styles = { root: { base: { color: { token: "color.ink" } } } }
    const [declared, both] = runUnreadStylingCheck(
      [
        { id: "a", contract: contract("a", {}, { styles }) },
        { id: "b", contract: contract("b", {}, { styles }) },
        { id: "c", contract: contract("c") },
      ],
      {
        files: [
          {
            file: "components/b.tsx",
            styling: ["class names", "inline styles"],
            stylesheets: ["./b.module.css"],
          },
        ],
      },
    )
    expect(declared.message).toBe(
      'the styling of "a" was not checked: its contract names no stylesheet, but the contract declares styles',
    )
    expect(both.message).toBe(
      'the styling of "b" was not checked: its contract names no stylesheet, but the code sets class names and inline styles and the contract declares styles; the code imports ./b.module.css',
    )
  })

  it("checks nothing for a contract that names no code", () => {
    expect(
      runUnreadStylingCheck([{ id: "a", contract: { id: "a" } }], {
        files: [],
      }),
    ).toEqual([])
  })

  it("states a skip without typescript, and calls no exemption on the rule stale", async () => {
    root = makeTempRoot("dd-unchecked-", { "a.tsx": component("A", "<b />") })
    expect(
      censusStyling(["a.tsx"], { root, tsModuleName: MISSING_TS_MODULE }),
    ).toEqual({
      skipped: expect.stringContaining("install typescript"),
      files: [],
    })
    removeTempRoot(root)

    // A project install outside the supported range is the same skip, end to
    // end: the project's own copy is tried first.
    project(
      {
        "node_modules/typescript/package.json": {
          name: "typescript",
          version: "4.0.0",
          main: "index.js",
        },
        "node_modules/typescript/index.js": 'module.exports.version = "4.0.0"',
        "components/tag.tsx": component("Tag", '<b className="p-4" />'),
        "components/tag.contract.json": contract("tag"),
      },
      {
        exemptions: { [RULE]: [{ entity: "tag", reason: "utility classes" }] },
      },
    )
    const payload = await json("audit", "--styles")
    expect(payload.skipped[RULE]).toContain("typescript 4.0.0")
    expect(payload.evaluatedRules).not.toContain(RULE)
    expect(payload.findings).toEqual([])
  })
})

describe("what counts as a component setting its own styling", () => {
  const stylingOf = source => {
    root = makeTempRoot("dd-unchecked-", { "a.tsx": source })
    return censusStyling(["a.tsx", "missing.tsx"], { root }).files
  }

  it.each([
    ['<b className="p-4" />', ["class names"]],
    ["<b className={`p-4`} />", ["class names"]],
    ['<b className={cn("p-4", className)} />', ["class names"]],
    ["<b className={cn(variants({ size }), className)} />", ["class names"]],
    ["<b className={active ? s.on : undefined} />", ["class names"]],
    ['<b className={className || "p-4"} />', ["class names"]],
    ["<b className={`p-4 ${className}`} />", ["class names"]],
    ["<b className={`${s.root}`} />", ["class names"]],
    ["<b className={variants()} />", ["class names"]],
    ["<b className={(s.root as string)!} />", ["class names"]],
    ['<Inner contentClassName="p-4" />', ["class names"]],
    ['<Inner {...merge({ className: "p-4" })} />', ["class names"]],
    ["<b style={{ height: 37 }} />", ["inline styles"]],
    ["<b style={{ ...style, height: 37 }} />", ["inline styles"]],
    ["<b css={{ height: 37 }} />", ["styles written in script"]],
    [
      '<b className="p-4" style={{ height: 37 }} />',
      ["class names", "inline styles"],
    ],
  ])("%s", (jsx, styling) => {
    expect(stylingOf(component("A", jsx))).toEqual([
      { file: "a.tsx", styling, stylesheets: [] },
    ])
  })

  it.each([
    "<b />",
    '<b className="" />',
    "<b className />",
    "<b className={className} />",
    "<b className={props.className} />",
    "<b className={cn(className)} style={style} />",
    "<b className={`${className}`} />",
    "<b className={null} />",
    "<b className={undefined} />",
    "<b className={active && className} />",
    "<b style={{ ...style }} />",
    "<b title={title} />",
    "<Inner {...merge({ className })} {...merge({ className: className })} />",
  ])("%s is only what the caller passed, or nothing", jsx => {
    expect(stylingOf(component("A", jsx))).toEqual([])
  })

  it("follows a name the file computes, and one it styles in script", () => {
    expect(
      stylingOf(
        component(
          "A",
          "<Root className={className} />",
          'const Root = styled.b`color: red`\nconst Two = styled(Root).attrs({})({})\nconst className = cn("p-4")\n',
        ),
      ),
    ).toEqual([
      {
        file: "a.tsx",
        styling: ["class names", "styles written in script"],
        stylesheets: [],
      },
    ])
  })

  it("carries the stylesheets the file imports", () => {
    const source = component(
      "A",
      "<b className={s.root} />",
      'import React from "react"\nimport s from "./a.module.scss"\nimport "./b.css"\n',
    )
    expect(stylingOf(source)[0].stylesheets).toEqual([
      "./a.module.scss",
      "./b.css",
    ])
  })

  it("reads neither an indirect tag nor a computed callee as script styling", () => {
    expect(
      stylingOf(component("A", "<b />", "const x = (0, f)`a`\nf()()\n")),
    ).toEqual([])
  })
})
