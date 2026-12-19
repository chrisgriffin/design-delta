/**
 * css-tokenizer.test.js — issue #133: one CSS tokenizer under both CSS
 * readers (`sources/styles.mjs`'s selector census and `sources/code.mjs`'s
 * custom-property census), so neither gives a false `styles/*` or `tokens/*`
 * finding on valid CSS. One `describe` per `Done means` item.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { runTokensCheck } from "../src/modules/tokens.mjs"
import { censusCssVars, scanCustomProperties } from "../src/sources/code.mjs"
import { maskCss, maskScriptComments } from "../src/sources/css-tokenizer.mjs"
import {
  censusStyleFile,
  censusStylesheetText,
  classifyDeclarationValue,
} from "../src/sources/styles.mjs"

const css = text => censusStylesheetText(text, { lineComments: false })
const scss = text => censusStylesheetText(text, { lineComments: true })
const declarationsOf = (selectors, selector) =>
  Object.fromEntries(
    (selectors.find(s => s.selector === selector)?.declarations || []).map(
      d => [d.property, d.kind === "var" ? d.varName : (d.value ?? d.raw)],
    ),
  )
const kinds = (text, kind) =>
  scanCustomProperties(text, kind).map(o =>
    o.fallback ? `${o.kind} ${o.name} fallback` : `${o.kind} ${o.name}`,
  )
const STYLE = { script: false, lineComments: false }
const SCSS = { script: false, lineComments: true }
const SCRIPT = { script: true, lineComments: false }

// A throwaway project: files under `ui/`, the census over them, and the
// token rules run against `tokens` (ids) with the `--ds-` prefix.
function auditVars(files, tokenIds = []) {
  const root = mkdtempSync(join(tmpdir(), "css-tokenizer-"))
  try {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, "ui", path)), { recursive: true })
      writeFileSync(join(root, "ui", path), content)
    }
    const config = {
      paths: { componentsDir: "ui" },
      conventions: { cssVarPrefix: "--ds-" },
    }
    const census = censusCssVars(config, { root })
    const findings = runTokensCheck(
      { ok: true, tokens: tokenIds.map(id => ({ id })) },
      census,
      config,
    )
    return {
      census,
      findings: findings.map(f => `${f.ruleId} ${f.entity}`).sort(),
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

describe("issue #133, Done 1: nothing inside a string, url() or comment is structure", () => {
  it("masks to the same length and keeps line breaks", () => {
    const text = `a { b: "x;}\ny"; /* {\n} */ c: url(d;e) }`
    const { masked, clean } = maskCss(text)
    expect(masked).toHaveLength(text.length)
    expect(clean).toHaveLength(text.length)
    expect(masked.split("\n")).toHaveLength(text.split("\n").length)
    expect(masked).not.toMatch(/[;}]\s*y|d;e|\{\s*\n\}/)
  })

  it("an @import url() with // does not swallow the first rule", () => {
    const selectors = css(
      `@import url("https://cdn.test/a.css");\n.btn { color: var(--c); }`,
    )
    expect(declarationsOf(selectors, ".btn")).toEqual({ color: "--c" })
  })

  it("a semicolon inside an unquoted data-URI does not end the declaration", () => {
    const selectors = css(
      `.btn { background-image: url(data:image/svg+xml;utf8,<svg/>); color: var(--c); }`,
    )
    expect(declarationsOf(selectors, ".btn")).toEqual({
      "background-image": "url(data:image/svg+xml;utf8,<svg/>)",
      color: "--c",
    })
  })

  it('content: "}" does not close the rule, and a braced comment is not a block', () => {
    const selectors = css(
      `.btn { content: "}"; /* } { */ color: var(--c); }\n.next { top: 0; }`,
    )
    expect(declarationsOf(selectors, ".btn")).toEqual({
      content: '"}"',
      color: "--c",
    })
    expect(declarationsOf(selectors, ".next")).toEqual({ top: "0" })
  })

  it("a var( inside a string is a literal, not a binding", () => {
    expect(classifyDeclarationValue('"var(--c)"')).toEqual({
      kind: "literal",
      value: '"var(--c)"',
    })
  })

  it("// starts a comment only in .scss", () => {
    const text = `.a {\n  --x: a//b;\n}`
    expect(declarationsOf(css(text), ".a")).toEqual({ "--x": "a//b" })
    expect(declarationsOf(scss(text), ".a")).toEqual({ "--x": "a" })
    // The file reader picks the mode from the extension.
    const fs = name => ({
      existsSync: () => true,
      readFileSync: () => text,
      name,
    })
    const read = name =>
      declarationsOf(
        censusStyleFile(name, { fs: fs(name) }).file.selectors,
        ".a",
      )
    expect(read("a.css")).toEqual({ "--x": "a//b" })
    expect(read("a.scss")).toEqual({ "--x": "a" })
  })

  it("the var census reads no name inside a comment or a stylesheet string", () => {
    const text = `/* var(--ds-a) */ .x { content: "var(--ds-b) --ds-c"; color: var(--ds-d); }`
    expect(kinds(text, STYLE)).toEqual(["usages --ds-d"])
    expect(kinds(`// var(--ds-a)\n.x { color: var(--ds-d); }`, SCSS)).toEqual([
      "usages --ds-d",
    ])
    expect(
      kinds(`// var(--ds-a)\nconst x = "var(--ds-d) // kept"`, SCRIPT),
    ).toEqual(["usages --ds-d"])
    expect(maskScriptComments("a /* b */ c")).toBe("a         c")
  })
})

describe("issue #133, Done 2: @layer and @scope are transparent, @keyframes and :export skipped", () => {
  it("an @media override does not displace a rule inside @layer", () => {
    const selectors = css(
      `@layer components { .btn { color: var(--a); } }\n@media (min-width: 1px) { .btn { color: var(--b); } }`,
    )
    expect(declarationsOf(selectors, ".btn")).toEqual({ color: "--a" })
  })

  it("an @media override does not displace a rule inside @scope", () => {
    const selectors = css(
      `@scope (.card) { .btn { color: var(--a); } }\n@media (min-width: 1px) { .btn { color: var(--b); } }`,
    )
    expect(declarationsOf(selectors, ".btn")).toEqual({ color: "--a" })
  })

  it("@keyframes steps and :export keys are not selectors", () => {
    const selectors = css(
      `@keyframes spin { from { opacity: 0 } 50% { opacity: .5 } to { opacity: 1 } }\n@-webkit-keyframes x { to { top: 0 } }\n:export { brand: red; }\n.a { top: 0; }`,
    )
    expect(selectors.map(s => s.selector)).toEqual([".a"])
  })
})

describe("issue #133, Done 3: names follow the identifier grammar, keep case, need a boundary", () => {
  it("var(--a, 8px) var(--b, 16px) is two references, not one binding", () => {
    expect(classifyDeclarationValue("var(--a, 8px) var(--b, 16px)")).toEqual({
      kind: "compound",
      varNames: ["--a", "--b"],
      raw: "var(--a, 8px) var(--b, 16px)",
    })
    expect(classifyDeclarationValue("var(--a, var(--b))")).toEqual({
      kind: "var",
      varName: "--a",
      raw: "var(--a, var(--b))",
    })
  })

  it("an underscore, an escape and case are part of the name", () => {
    const text = String.raw`.x { --ds-color_primary: red; --ds-space-0\.5: 2px; --ds-Brand: blue; margin: var(--ds-space-0\.5); }`
    expect(kinds(text, STYLE)).toEqual([
      "declarations --ds-color_primary",
      String.raw`declarations --ds-space-0\.5`,
      "declarations --ds-Brand",
      String.raw`usages --ds-space-0\.5`,
    ])
    expect(declarationsOf(css(text), ".x")).toMatchObject({
      "--ds-Brand": "blue",
      "--ds-color_primary": "red",
    })
  })

  it(".btn--ds-primary is a class, not a custom property", () => {
    expect(
      kinds(`.btn--ds-primary:hover { color: var(--ds-c); }`, STYLE),
    ).toEqual(["usages --ds-c"])
    expect(kinds(`el.className = "btn--ds-primary"`, SCRIPT)).toEqual([])
  })

  it("a name followed by a colon is a declaration only at a declaration boundary", () => {
    expect(kinds(`.a { top: 0 } .b { --ds-x: 1; }`, STYLE)).toEqual([
      "declarations --ds-x",
    ])
    expect(kinds(`--ds-x: 1;`, STYLE)).toEqual(["declarations --ds-x"])
  })
})

describe("issue #133, Done 4: fallbacks, @property and script declarations never give var-unresolved", () => {
  it("a usage with a fallback is not unresolved; the innermost one without is", () => {
    const { findings, census } = auditVars({
      "a.css": `.a { color: var(--ds-x, var(--ds-y)); padding: var(--ds-p, 8px); }`,
    })
    expect(findings).toEqual([
      "tokens/var-fallback-only --ds-p",
      "tokens/var-fallback-only --ds-x",
      "tokens/var-unresolved --ds-y",
    ])
    expect(census.vars.find(v => v.name === "--ds-x").usages).toEqual([
      { file: "ui/a.css", line: 1, fallback: true },
    ])
  })

  it("a var used only with a fallback and declared nowhere is a var-fallback-only warning", () => {
    const { findings } = auditVars({
      "a.css": `.a { color: var(--ds-colr-primary, #000); }`,
    })
    expect(findings).toEqual(["tokens/var-fallback-only --ds-colr-primary"])
  })

  it("var-fallback-only stays silent when the var is declared or a token accounts for it", () => {
    expect(
      auditVars({
        "a.css": `:root { --ds-gap: 4px; } .a { gap: var(--ds-gap, 8px); }`,
      }).findings.filter(f => f.startsWith("tokens/var-fallback-only")),
    ).toEqual([])
    expect(
      auditVars({ "a.css": `.a { gap: var(--ds-gap, 8px); }` }, [
        "ds.gap",
      ]).findings.filter(f => f.startsWith("tokens/var-fallback-only")),
    ).toEqual([])
  })

  it("a var used both with and without a fallback is var-unresolved only", () => {
    const { findings } = auditVars({
      "a.css": `.a { gap: var(--ds-gap, 8px); } .b { gap: var(--ds-gap); }`,
    })
    expect(findings).toEqual(["tokens/var-unresolved --ds-gap"])
  })

  it("@property, a quoted style key and setProperty declare the var", () => {
    const { findings } = auditVars({
      "a.css": `@property --ds-angle { syntax: "<angle>"; inherits: false; initial-value: 0deg; }\n.a { rotate: var(--ds-angle); color: var(--ds-tone); width: var(--ds-w); }`,
      "a.tsx": `export const A = () => <div style={{ "--ds-tone": "red" }} />\nel.style.setProperty('--ds-w', "1px")\n`,
    })
    expect(findings.filter(f => f.startsWith("tokens/var-unresolved"))).toEqual(
      [],
    )
  })

  it("commented-out code gives nothing", () => {
    const { findings } = auditVars({
      "a.scss": `.a {\n  // color: var(--ds-gone);\n  /* top: var(--ds-gone2); */\n}`,
      "a.ts": `// const x = "var(--ds-gone3)"\n/* "var(--ds-gone4)" */\n`,
    })
    expect(findings).toEqual([])
  })
})

describe("issue #133, Done 5: any exact occurrence of a var counts for *-unreferenced", () => {
  it.each([
    ['<div className="gap-(--ds-component-card-gap)" />'],
    ['<div className="rounded-[--ds-component-card-gap]" />'],
    ['getComputedStyle(el).getPropertyValue("--ds-component-card-gap")'],
  ])("%s references the token", usage => {
    const { findings } = auditVars({ "card.tsx": `${usage}\n` }, [
      "component.card.gap",
    ])
    expect(findings).toEqual([])
  })

  it("a longer name or one in a comment is not the token's", () => {
    const { findings } = auditVars(
      {
        "card.tsx": `<div className="gap-(--ds-component-card-gap-lg)" /> // --ds-component-card-gap\n`,
      },
      ["component.card.gap"],
    )
    expect(findings).toEqual([
      "tokens/component-token-unreferenced component.card.gap",
    ])
  })
})

describe("issue #133: a declaration boundary is the nearest real character, not a fixed window", () => {
  const pad = "x".repeat(250)

  it("a declaration after a long comment stays a declaration", () => {
    expect(kinds(`:root {\n  /* ${pad} */\n  --a-x: 1;\n}`, STYLE)).toEqual([
      "declarations --a-x",
    ])
    expect(
      kinds(
        `:root {\n${"  // " + pad + "\n"}${"  // " + pad + "\n"}  --a-x: 1;\n}`,
        SCSS,
      ),
    ).toEqual(["declarations --a-x"])
    expect(kinds(`/* ${pad} */\n--a-x: 1;`, STYLE)).toEqual([
      "declarations --a-x",
    ])
    expect(kinds(`.a { color: var(/* ${pad} */ --a-x); }`, STYLE)).toEqual([
      "usages --a-x",
    ])
    expect(
      kinds(`@property /* ${pad} */ --a-x { syntax: "*"; }`, STYLE),
    ).toEqual(["declarations --a-x"])
  })

  it("an SCSS map key is a declaration; the same text in CSS is not", () => {
    expect(kinds(`$m: (\n  --a-x: 1,\n  --a-y: 2\n);`, SCSS)).toEqual([
      "declarations --a-x",
      "declarations --a-y",
    ])
    expect(kinds(`$m: (--a-x: 1, /* ${pad} */ --a-y: 2);`, SCSS)).toEqual([
      "declarations --a-x",
      "declarations --a-y",
    ])
  })

  it("a name after a string escape in a script is read", () => {
    expect(
      kinds(String.raw`el.style.cssText = "--a-x: 1;\n--a-y: 2"`, SCRIPT),
    ).toEqual(["declarations --a-x", "declarations --a-y"])
    expect(kinds(String.raw`s = '--a-x: 1;\t--a-y: 2'`, SCRIPT)).toEqual([
      "declarations --a-x",
      "declarations --a-y",
    ])
    // An escaped backslash ends the escape: the n is an identifier character.
    expect(kinds(String.raw`s = "a\\n--a-y: 2"`, SCRIPT)).toEqual([])
  })

  it("a quoted name is a declaration only as an object key", () => {
    for (const q of [`"`, "'", "`"])
      expect(
        kinds(`const k = big ? ${q}--a-big${q} : ${q}--a-small${q}`, SCRIPT),
      ).toEqual(["mentions --a-big", "mentions --a-small"])
    expect(kinds(`switch (n) { case "--a-x": break }`, SCRIPT)).toEqual([
      "mentions --a-x",
    ])
    expect(
      kinds(`const s = { a: 1, "--a-x": 2, /* ${pad} */ '--a-y': 3 }`, SCRIPT),
    ).toEqual(["declarations --a-x", "declarations --a-y"])
  })
})

describe("issue #133: a regex literal in a script is neither a comment nor a string", () => {
  it("a /* or // inside a regex does not blank the rest of the file", () => {
    const after =
      '\nconst B = styled.div`color: var(--a-fg);`\nconst s = { "--a-gap": v }\n'
    for (const re of [
      String.raw`/\/*$/`,
      String.raw`/https?:\/\//g`,
      String.raw`/[/*]/`,
      String.raw`/"/`,
      String.raw`/'/`,
      "/`/",
    ])
      for (const lead of [
        `path.replace(${re}, "")`,
        `const r = ${re}`,
        `x = a || ${re}.test(s)`,
        `const f = () => ${re}`,
        `return ${re}`,
        re,
      ])
        expect(kinds(lead + after, SCRIPT)).toEqual([
          "usages --a-fg",
          "declarations --a-gap",
        ])
  })

  it("a division, a closing tag and a self-closing tag are not regexes", () => {
    expect(
      kinds(`const h = a / 2 /* var(--a-x) */ + b / 3\nvar(--a-y)`, SCRIPT),
    ).toEqual(["usages --a-y"])
    expect(
      kinds(
        `const A = () => <div>a</div> /* var(--a-x) */\nconst B = () => <i {...p} /> // var(--a-z)\nvar(--a-y)`,
        SCRIPT,
      ),
    ).toEqual(["usages --a-y"])
    expect(maskScriptComments("x = (a) / b /* c */")).toBe(
      "x = (a) / b        ",
    )
  })
})

describe("issue #133: a name concatenated at runtime in a script is skipped", () => {
  it("a quoted prefix followed by + is no declaration, usage or mention", () => {
    for (const q of [`"`, "'", "`"]) {
      expect(
        kinds(`el.style.setProperty(${q}--a-color-${q} + tone, v)`, SCRIPT),
      ).toEqual([])
      expect(kinds(`const s = { [${q}--a-${q} + k]: v }`, SCRIPT)).toEqual([])
      expect(
        kinds(`c = ${q}var(--a-color-${q} + tone + ${q})${q}`, SCRIPT),
      ).toEqual([])
      expect(kinds(`el.getPropertyValue(${q}--a-${q}  +  k)`, SCRIPT)).toEqual(
        [],
      )
    }
    // A whole name in a concatenated string is still read.
    expect(kinds(`el.style.setProperty("--a-w", v + "px")`, SCRIPT)).toEqual([
      "declarations --a-w",
    ])
    expect(kinds(`c = "var(--a-x) " + rest`, SCRIPT)).toEqual(["usages --a-x"])
  })

  it("a concatenated setProperty raises no untracked finding", () => {
    const { findings } = auditVars(
      { "a.tsx": `el.style.setProperty("--ds-color-" + tone, value)\n` },
      ["color.fg"],
    )
    expect(findings.filter(f => f.includes("--ds-color-"))).toEqual([])
  })
})
