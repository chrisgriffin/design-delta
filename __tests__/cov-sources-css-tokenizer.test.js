/**
 * cov-sources-css-tokenizer.test.js — the edges of the stylesheet and script
 * maskers: unterminated comments, strings and regexes, escapes at a line end,
 * and an unbalanced parenthesis.
 */

import {
  closingParen,
  maskCss,
  maskScriptComments,
} from "../src/sources/css-tokenizer.mjs"

describe("maskCss edges", () => {
  it("keeps a newline escaped inside a string as a newline", () => {
    const text = '"a\\\nb"'
    expect(maskCss(text).masked).toBe('"__\n_"')
  })

  it("masks an unterminated string to the end of the text", () => {
    expect(maskCss('a "bc').masked).toBe('a "__')
  })

  it("blanks an unterminated block comment to the end", () => {
    const { masked, clean } = maskCss("a /* b")
    expect(masked).toBe("a     ")
    expect(clean).toBe("a     ")
  })

  it("blanks a final line comment with no newline", () => {
    expect(maskCss("a // b", { lineComments: true }).masked).toBe("a     ")
  })

  it("leaves a backslash before a newline or at the end unmasked", () => {
    expect(maskCss("a\\\nb").masked).toBe("a\\\nb")
    expect(maskCss("a\\").masked).toBe("a\\")
  })

  it("skips space after url( and escapes inside its body", () => {
    expect(maskCss("url(  a\\)b) c").masked).toBe("url(  ____) c")
  })
})

describe("maskScriptComments edges", () => {
  it("leaves an unclosed regex-looking slash as text", () => {
    expect(maskScriptComments("x = /ab\ny")).toBe("x = /ab\ny")
    expect(maskScriptComments("x = /a\\\nb")).toBe("x = /a\\\nb")
    expect(maskScriptComments("x = /ab")).toBe("x = /ab")
  })

  it("blanks an unterminated block comment and a final line comment", () => {
    expect(maskScriptComments("a /* b")).toBe("a     ")
    expect(maskScriptComments("a // b")).toBe("a     ")
  })

  it("skips an escaped backtick inside a template literal", () => {
    const text = "`a\\`/* b */` /* c */"
    expect(maskScriptComments(text)).toBe("`a\\`/* b */`        ")
  })
})

describe("closingParen", () => {
  it("returns -1 when the parenthesis never closes", () => {
    expect(closingParen("(a(b)", 0)).toBe(-1)
  })
})
