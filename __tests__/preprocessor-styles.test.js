/**
 * preprocessor-styles.test.js — what a Sass, Less or Stylus stylesheet's text
 * does not say is not checked, and is said to be so (issue #161): a variable
 * is not a hardcoded value, and a mixin's styles are not missing.
 */

import { renderedProject, servePages } from "./helpers/rendered-pages.mjs"
import { makeTempRoot } from "./helpers/temp-dir.mjs"
import { draftStyleProperty } from "../src/spec/scaffold.mjs"
import { censusStylesheetText } from "../src/sources/styles.mjs"

const token = id => ({ token: id })
const TOKENS = {
  $type: "dimension",
  ...Object.fromEntries(
    ["primary", "ink", "space", "radius", "gap"].map((id, i) => [
      id,
      { $value: { value: i + 1, unit: "px" } },
    ]),
  ),
}

// One button in each language: two token variables, a mixin, a plain token and
// a height typed in.
const SOURCES = {
  scss: `$primary: var(--primary); $ink: var(--ink); // it's a comment
    @mixin pad { padding: var(--space); border-radius: var(--radius); }
    .button { @include pad; background-color: $primary; color: #{$ink};
      gap: var(--gap); &.small { @extend .tight; } }`,
  less: `@primary: var(--primary); @ink: var(--ink); // it's a comment
    .pad() { padding: var(--space); border-radius: var(--radius); }
    .button { .pad(); background-color: @primary; color: @{ink};
      gap: var(--gap); &.small { &:extend(.tight); } }`,
  sass: `$primary: var(--primary)
$ink: var(--ink) // it's a comment
.button
  padding: var(--space)
  border-radius: var(--radius)
  gap: var(--gap)`,
  styl: `primary = var(--primary)
ink = var(--ink) // it's a comment
.button
  padding var(--space)
  border-radius var(--radius)
  gap var(--gap)`,
}

// What the first two compile to.
const served = servePages((_, response) => {
  response.setHeader("content-type", "text/html")
  response.end(`<!doctype html><style>
    :root { --primary: red; --ink: blue; --space: 3px; --radius: 4px; --gap: 5px }
    .button { padding: var(--space); border-radius: var(--radius);
      background-color: var(--primary); color: var(--ink); gap: var(--gap) }
  </style><main><button class="button">Save</button></main>`)
})

let root
const { json, observed } = renderedProject(() => root)

const project = (ext, source, config = {}) => {
  root = makeTempRoot("dd-preprocessor-", {
    "design-delta.json": {
      paths: { contractsDir: "components", tokensFile: "tokens.json" },
      ...config,
    },
    "tokens.json": TOKENS,
    [`components/button.module.${ext}`]: source,
    "components/button.tsx": `import styles from "./button.module.${ext}"
      export function Button() { return <button className={styles.button} /> }`,
    "components/button.contract.json": {
      schemaVersion: 1,
      id: "button",
      title: "Button",
      sources: {
        code: {
          path: "components/button.tsx",
          styles: `components/button.module.${ext}`,
        },
      },
      anatomy: { root: { type: "container", element: "button" } },
      props: { size: { type: "enum", values: ["small"] } },
      styles: {
        root: {
          base: {
            background: token("primary"),
            color: token("ink"),
            padding: { all: token("space") },
            borderRadius: token("radius"),
            gap: token("gap"),
          },
          variants: [
            { when: { size: "small" }, padding: { all: token("gap") } },
          ],
        },
      },
    },
  })
}
const audit = async () => {
  const { findings, counts } = await json("audit")
  const of = surface => findings.filter(f => f.surface === surface)
  return { styles: of("styles"), tokens: of("tokens"), counts }
}
const unread = (ext, styles) =>
  `part of the styling of "button" was not checked: "components/button.module.${ext}" works out ${styles} when it is compiled. Name the component's page under \`rendered\` and run \`design-delta observe\` to check it`

describe("one finding says what the text does not", () => {
  it.each(["scss", "less"])(
    "for a variable and a mixin, and checks the rest (.%s)",
    async ext => {
      project(ext, SOURCES[ext])
      const { styles, counts } = await audit()
      expect(styles.map(f => [f.ruleId, f.severity, f.message])).toEqual([
        [
          "styles/styling-unread",
          "review",
          unread(
            ext,
            "root.background, root.borderRadius, root.color and root.padding",
          ),
        ],
      ])
      // Only the gap was compared.
      expect(counts.styleBindings).toBe(1)
    },
  )

  it.each(["sass", "styl"])(
    "for a whole stylesheet with no braces (.%s)",
    async ext => {
      project(ext, SOURCES[ext])
      const { styles, counts } = await audit()
      expect(styles.map(f => f.message)).toEqual([
        unread(
          ext,
          "root.background, root.borderRadius, root.color, root.gap and root.padding",
        ),
      ])
      expect(counts.styleBindings).toBe(0)
    },
  )

  it.each([
    ["scss", "@include pad { color: var(--ink) }", "root.padding"],
    ["less", ".pad({ color: var(--ink) });", "root.color and root.padding"],
  ])("for a mixin called with a block (.%s)", async (ext, call, unchecked) => {
    project(
      ext,
      `.button { ${call}; background-color: var(--primary);
        border-radius: var(--radius); gap: var(--gap);
        &.small { padding: var(--gap) } }`,
    )
    const { styles } = await audit()
    expect(styles.map(f => [f.ruleId, f.message])).toEqual([
      ["styles/styling-unread", unread(ext, unchecked)],
    ])
  })

  it.each(["scss", "less"])(
    "and a value typed in plainly, or a style nothing brings in, is still one (.%s)",
    async ext => {
      project(
        ext,
        `.button { background-color: red; color: var(--ink);
          padding: var(--space); gap: var(--gap);
          &.small { padding: 4px } }`,
      )
      const { styles } = await audit()
      expect(styles.map(f => f.ruleId)).toEqual([
        "styles/binding-missing",
        "styles/raw-value",
        "styles/raw-value",
      ])
    },
  )
})

it.each(Object.keys(SOURCES))(
  "counts a token only a .%s file uses as used",
  async ext => {
    project(ext, SOURCES[ext])
    expect((await audit()).tokens).toEqual([])
  },
)

it.each(Object.keys(SOURCES))(
  "leaves it to the page once that is read (.%s)",
  async ext => {
    const button = { url: "/", elements: { root: ".button" } }
    project(ext, SOURCES[ext], {
      rendered: { baseUrl: served.url, components: { button } },
    })
    expect((await audit()).styles.map(f => f.ruleId)).toContain(
      "styles/styling-unread",
    )
    expect(await observed()).toEqual([])
    expect((await audit()).styles).toEqual([])
  },
  60000,
)

it("leaves such a value for a human when a contract is drafted", () => {
  const slots = { _value: { kind: "unresolved", raw: "$ink" } }
  const def = { key: "color", finestSlots: ["_value"] }
  expect(draftStyleProperty(def, slots, () => [])).toMatchObject({
    value: undefined,
    todo: "color ($ink) is a variable of the stylesheet's own language — fill in by hand",
  })
})

describe("the census of a stylesheet's text", () => {
  const declared = (text, options) =>
    Object.fromEntries(
      censusStylesheetText(text, options).flatMap(entry =>
        entry.declarations.map(({ property, kind }) => [property, kind]),
      ),
    )

  it("marks a value written with the language's own variable", () => {
    expect(
      declared(`.a { @w: 4px; width: $w; height: @h; top: theme.$t; left: #{$l};
        right: @{r}; bottom: math.div($a, 2); gap: calc(var(--a) * $n);
        content: "$5 @home"; margin: 4px; --size: #{$s} }`),
    ).toEqual({
      width: "unresolved",
      height: "unresolved",
      top: "unresolved",
      left: "unresolved",
      right: "unresolved",
      bottom: "unresolved",
      gap: "compound",
      content: "literal",
      margin: "literal",
      "--size": "unresolved",
    })
  })

  it("takes a Less mixin for no selector of its own", () => {
    expect(
      censusStylesheetText(".pad(@x) { gap: @x } .a:is(.b) { gap: 1px }").map(
        ({ selector }) => selector,
      ),
    ).toEqual([".a:is(.b)"])
  })

  it("marks a selector that takes declarations from elsewhere", () => {
    const mixes = text =>
      censusStylesheetText(text)
        .filter(entry => entry.mixes)
        .map(entry => entry.selector)
    expect(
      mixes(`.a { @include pad; } .b { @extend .a; } .c { .pad(); }
        .d { #ns.pad() } .e { &:extend(.a); } .f { color: red; }
        .g { @include sm { color: red; } } .h { @media print { @include pad; } }
        .i { @include mq.md($x) { color: red; } } .j { .m({ color: red; }); }
        .k, .l { @include pad { color: red; } } .m { @media print { color: red; } }`),
    ).toEqual([
      ".a",
      ".b",
      ".c",
      ".d",
      ".e",
      ".g",
      ".h",
      ".i",
      ".j",
      ".k",
      ".l",
    ])
  })
})
