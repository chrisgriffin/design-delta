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
  if (root) removeTempRoot(root)
  root = undefined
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
      "health score: none (no style was compared with a contract)",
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
      "components/tag.module.css": ".root { color: var(--color-ink) }\n",
      "components/tag.contract.json": contract(
        "tag",
        { styles: "components/tag.module.css" },
        {
          anatomy: { root: { type: "container", element: "b" } },
          styles: { root: { base: { color: { token: "color.ink" } } } },
        },
      ),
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
      'the styling of "a" was not checked: its contract declares styles but names no stylesheet',
    )
    expect(both.message).toBe(
      'the styling of "b" was not checked: its contract names no stylesheet, but the code sets class names and inline styles and imports ./b.module.css',
    )
  })

  it("checks nothing for a contract that names no code yet", () => {
    const styles = { root: { base: { color: { token: "color.ink" } } } }
    expect(
      runUnreadStylingCheck(
        [
          { id: "a", contract: { id: "a" } },
          { id: "b", contract: { id: "b", styles } },
        ],
        { files: [] },
      ),
    ).toEqual([])
  })

  it("reports a stylesheet whose contract declares no styles to compare", async () => {
    project({
      "components/tag.tsx": component("Tag", '<b data-slot="tag" />'),
      "components/tag.css": ".root { color: #ff0000; padding: 37px }\n",
      "components/tag.contract.json": contract("tag", {
        styles: "components/tag.css",
      }),
    })
    const { counts, findings } = await json("audit", "--styles")
    expect(counts).toMatchObject({ styleDeclarations: 2, styleBindings: 0 })
    expect(findings.map(f => f.message)).toEqual([
      'the styling of "tag" was not checked: its contract names "components/tag.css" but declares no styles to compare',
    ])
    expect((await json("verify")).healthScore).toBeNull()
  })

  it("reports a stylesheet the code imports and the contract does not name", async () => {
    project({
      "components/tag.tsx": component(
        "Tag",
        '<b data-slot="tag" />',
        'import "./tag.css"\n',
      ),
      "components/tag.contract.json": contract("tag"),
    })
    const { findings } = await json("audit", "--styles")
    expect(findings.map(f => f.message)).toEqual([
      'the styling of "tag" was not checked: its contract names no stylesheet, but the code imports ./tag.css',
    ])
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

    // Off, or with nothing to read, the check asks for no parser.
    project(
      {
        "node_modules/typescript/package.json": {
          name: "typescript",
          version: "4.0.0",
          main: "index.js",
        },
        "node_modules/typescript/index.js": 'module.exports.version = "4.0.0"',
        "components/tag.contract.json": contract("tag"),
      },
      { rules: { [RULE]: "off" } },
    )
    expect((await json("audit", "--styles")).skipped?.[RULE]).toBeUndefined()
  })
})

describe("what counts as a component setting its own styling", () => {
  const IMPORTS =
    'import s from "s"\nimport { cn, variants } from "lib"\nimport * as utils from "utils"\n'
  const read = source => {
    root = makeTempRoot("dd-unchecked-", { "a.tsx": source })
    return censusStyling(["a.tsx", "missing.tsx"], { root }).files
  }
  const styling = (jsx, { params = "props", body = "", before = "" } = {}) =>
    read(
      `${IMPORTS}${before}\nexport function A(${params}) { ${body}\nreturn ${jsx} }\n`,
    )[0]?.styling ?? []

  const CLASSES = ["class names"]
  const INLINE = ["inline styles"]
  const SCRIPT = ["styles written in script"]
  const className = {
    params: "{ className, style, active, size, wrapperClass }",
  }

  it.each([
    ['<b className="p-4" />', CLASSES],
    ["<b className={`p-4`} />", CLASSES],
    ['<b className={cn("p-4", className)} />', CLASSES, className],
    ["<b className={cn(variants({ size }), className)} />", CLASSES, className],
    ["<b className={variants({})} />", CLASSES],
    ["<b className={variants()} />", CLASSES],
    ["<b className={variants(size)} />", CLASSES, className],
    ["<b className={active ? s.on : undefined} />", CLASSES, className],
    ["<b className={s[size]} />", CLASSES, className],
    ['<b className={className || "p-4"} />', CLASSES, className],
    ["<b className={`p-4 ${className}`} />", CLASSES, className],
    ["<b className={`${s.root}`} />", CLASSES],
    ["<b className={(s.root as string)!} />", CLASSES],
    ['<b className={["p-4", className].join(" ")} />', CLASSES, className],
    [
      '<b className={["p-4", className].filter(Boolean).join(" ")} />',
      CLASSES,
      className,
    ],
    ['<b className={"p-4 ".concat(className)} />', CLASSES, className],
    ['<Inner contentClassName="p-4" />', CLASSES],
    ['<Inner {...merge({ className: "p-4" })} />', CLASSES],
    ["<b style={{ height: 37 }} />", INLINE],
    ["<b style={{ ...style, height: 37 }} />", INLINE, className],
    ["<b css={{ height: 37 }} />", SCRIPT],
    ["<b {...stylex.props(s.root)} />", SCRIPT],
    ['cloneElement(<b />, { style: { color: "red" } })', INLINE],
    ['React.createElement("b", { style: { color: "red" } })', INLINE],
    ['<b className="p-4" style={{ height: 37 }} />', [...CLASSES, ...INLINE]],
    // A name the file gives a value to, wherever it is bound.
    [
      "<b className={className} />",
      CLASSES,
      { params: '{ className = "p-4" }' },
    ],
    ["<b className={x} />", CLASSES, { body: 'const x = cn("p-4")' }],
    ["<b className={x} />", CLASSES, { body: 'let x; if (props.a) x = "p-4"' }],
    ["<b className={x} />", CLASSES, { body: 'let x = ""; x += "p-4"' }],
    ["<b className={x} />", CLASSES, { body: "const { x } = s" }],
    ["<b className={x} />", CLASSES, { body: "const [, x] = useState(s.a)" }],
    [
      "<b className={x} />",
      CLASSES,
      { body: 'const x = useMemo(() => { return cn("p-4") }, [])' },
    ],
    [
      "<Inner {...{ className }} />",
      CLASSES,
      { body: "const className = s.a" },
    ],
    [
      "<b className={own()} />",
      CLASSES,
      { before: 'function own() { return "p" }' },
    ],
    [
      "<b>{LIST.map(i => <i className={i.c} />)}</b>",
      CLASSES,
      { before: "const LIST = [s]" },
    ],
    ["<b />", CLASSES, { body: "for (const c of [s.a]) <i className={c} />" }],
    // A helper the file declares is read from its body, whatever its name: `cx`
    // here is not the pass-through export it is spelled like.
    [
      "<b className={cx(className)} />",
      CLASSES,
      {
        ...className,
        before: 'function cx(c) { return "p-4 " + c }',
      },
    ],
    [
      "<b className={cx(className)} />",
      CLASSES,
      { ...className, before: "const cx = c => `p-4 ${c}`" },
    ],
    [
      "<b className={merge(className)} />",
      CLASSES,
      { ...className, before: 'import merge from "merge"' },
    ],
    [
      "<b className={Size.sm} />",
      CLASSES,
      {
        before:
          'enum Size { sm = "p-2" }\nexport default class {}\nexport default function () {}',
      },
    ],
    ["<b className={variants.cn(className)} />", CLASSES, className],
    ["<Root />", SCRIPT, { before: "const Root = styled.b`color: red`" }],
    ["<Root />", SCRIPT, { before: "const Root = styled(Link).attrs({})({})" }],
  ])("%s sets %j", (jsx, expected, options = {}) => {
    expect(styling(jsx, options)).toEqual(expected)
  })

  it.each([
    ["<b />"],
    ['<b className="" />'],
    ["<b className />"],
    ["<b className={null} />"],
    ["<b className={undefined} />"],
    ["<b className={props.className} />"],
    ["<b title={s.title} />"],
    ["<b className={className} />", className],
    ["<b className={wrapperClass} />", className],
    ["<b className={cn(className)} style={style} />", className],
    ["<b className={utils.cn(className)} />", className],
    ["<b className={cn([className])} />", className],
    ["<b className={className?.trim()} />", className],
    ["<b className={active && className} />", className],
    ["<b className={`${className}`} />", className],
    ["<b style={{ ...style }} />", className],
    ["<Inner {...merge({ className })} />", className],
    ["<b className={x} />", { body: "const x = props.className" }],
    ["<b className={x} />", { body: "const { className: x } = props" }],
    ["<b className={x} />", { body: "let x = props.className; x = cn(x)" }],
    ["<b>{props.items.map(i => <i className={i.c} />)}</b>"],
    // A map callback's item is the list's, wherever the list is passed.
    [
      "<b>{Children.map(children, c => cloneElement(c, { className: c.props.className }))}</b>",
      { params: "{ children }", before: 'import { Children } from "react"' },
    ],
    [
      "<b>{React.Children.map(children, c => cloneElement(c, { className: c.props.className }))}</b>",
      { params: "{ children }", before: 'import React from "react"' },
    ],
    ["<b className={map(c => c)} />", className],
    ["<b className={pick()(className)} />", className],
    ["<b className={props.fns.cn(className)} />", className],
    [
      "<b className={React.useMemo(() => className, [])} />",
      { ...className, before: 'import React from "react"' },
    ],
    // A pass-through export binds by the name it is exported under.
    [
      "<b className={merge(className)} />",
      {
        ...className,
        before: 'import { twMerge as merge } from "tailwind-merge"',
      },
    ],
    [
      "<b className={cx(className)} />",
      { ...className, before: 'import cx from "classnames"' },
    ],
    [
      "<b className={cn(className)} />",
      {
        ...className,
        before:
          'import { twMerge } from "tailwind-merge"\nfunction cn(...inputs) { return twMerge(inputs) }',
      },
    ],
    ["<b>{format(1, { style: 'percent' })}</b>"],
    ["cloneElement(<b />, { [key]: 1 })"],
    ["<b>{format(1, { 'a-b': 1 })}</b>"],
    // Another component's own class, under the same name.
    [
      "<b className={className} />",
      {
        ...className,
        before: "const B = () => { const className = s.a; return className }",
      },
    ],
  ])("%s is only what the caller passed, or nothing", (jsx, options = {}) => {
    expect(styling(jsx, options)).toEqual([])
  })

  it("skips a file it cannot stat, as one it cannot find, and reads the rest", () => {
    root = makeTempRoot("dd-unchecked-", {
      "a.tsx": 'import "./a.css"\nexport const A = () => <b />\n',
    })
    const unreadable = `${"x".repeat(300)}/b.tsx` // ENAMETOOLONG, even as root
    expect(censusStyling([unreadable, "a.tsx"], { root }).files).toEqual([
      { file: "a.tsx", styling: [], stylesheets: ["./a.css"] },
    ])
  })

  it("carries the stylesheets the file imports", () => {
    expect(
      read(
        'import React from "react"\nimport s from "./a.module.scss"\nimport "./b.css"\nexport const A = () => <b className={s.root} />\n',
      ),
    ).toEqual([
      {
        file: "a.tsx",
        styling: CLASSES,
        stylesheets: ["./a.module.scss", "./b.css"],
      },
    ])
  })

  it("reads neither an indirect tag nor a computed callee as script styling", () => {
    expect(styling("<b />", { before: "const x = (0, f)`a`\nf()()" })).toEqual(
      [],
    )
  })
})
