/**
 * cov-modules-styles-edges.test.js — the edge inputs of
 * `src/modules/styles.mjs` the main suite does not reach: absent censuses
 * and contracts, malformed contract shapes, ambiguous selector tiers, bare
 * grammar values, and the design-bindings comparison's rarer paths. Pure,
 * in-memory input, the same convention `modules-styles.test.js` follows.
 */

import {
  buildAliasIndex,
  buildFileIndex,
  compareProperty,
  locateElementSelector,
  locateVariantSelector,
  PROPERTY_DEFS,
  runDesignBindingsCheck,
  runStylesCheck,
  styledNodes,
} from "../src/modules/styles.mjs"

const PREFIX = "--acme-"

function selector(sel, parent = null, declarations = []) {
  return { selector: sel, parent, declarations }
}

function indexOf(selectors) {
  return buildFileIndex({ selectors })
}

function def(key) {
  return PROPERTY_DEFS.find(d => d.key === key)
}

describe("locateElementSelector — ambiguity under the root", () => {
  it("two class spellings both nested under the root are unmapped", () => {
    const index = indexOf([
      selector(".btn"),
      selector(".btn .iconLeft", ".btn"),
      selector(".btn .icon-left", ".btn"),
    ])
    expect(
      locateElementSelector({}, "iconLeft", index, { rootSelector: ".btn" }),
    ).toBeNull()
  })
})

describe("locateVariantSelector — edges", () => {
  const index = indexOf([
    selector(".btn"),
    selector(".btn.lg", ".btn"),
    selector(".btn:hover", ".btn"),
    selector(".label"),
  ])

  it("an absent or empty when maps to nothing", () => {
    expect(locateVariantSelector(".btn", undefined, index)).toBeNull()
    expect(locateVariantSelector(".btn", {}, index)).toBeNull()
  })

  it("a design-only state with no known pseudo-class spelling is unmapped", () => {
    expect(
      locateVariantSelector(".btn", { state: "bogus" }, index, {
        props: { state: { code: "none" } },
      }),
    ).toBeNull()
    expect(
      locateVariantSelector(".btn", { state: "hover" }, index, {
        props: { state: { code: "none" } },
      }),
    ).toBe(".btn:hover")
  })

  it("a child's variant is unmapped when the root's variant does not resolve", () => {
    expect(
      locateVariantSelector(".label", { size: "xl" }, index, {
        rootSelector: ".btn",
      }),
    ).toBeNull()
  })

  it("a child's variant is unmapped when the root's variant has no such descendant", () => {
    expect(
      locateVariantSelector(".label", { size: "lg" }, index, {
        rootSelector: ".btn",
      }),
    ).toBeNull()
  })

  it("a file index without top-level selectors finds no co-applied class", () => {
    const bare = {
      bySelector: new Map([[".btn", {}]]),
      byParent: new Map(),
    }
    expect(
      locateVariantSelector(".btn", { size: "lg" }, bare, { isRoot: true }),
    ).toBeNull()
  })
})

describe("compareProperty — bare and unrecognized contract values", () => {
  it("a bare raw() string on a grammar property covers every slot silently", () => {
    expect(
      compareProperty(def("borderRadius"), "raw(4px)", new Map(), PREFIX),
    ).toEqual([])
  })

  it("a bare {token} on a grammar property applies to every slot", () => {
    expect(
      compareProperty(
        def("borderRadius"),
        { token: "acme.radius.md" },
        new Map(),
        PREFIX,
      ),
    ).toEqual([
      {
        rule: "missing",
        slots: ["startStart", "startEnd", "endStart", "endEnd"],
      },
    ])
  })

  it("a plain string or a number leaf is neither a token nor raw — no claim", () => {
    expect(
      compareProperty(def("padding"), { all: "4px" }, new Map(), PREFIX),
    ).toEqual([])
    expect(
      compareProperty(def("padding"), { all: 5 }, new Map(), PREFIX),
    ).toEqual([])
  })
})

describe("styledNodes — variant entries", () => {
  it("skips a variant that is not an object and takes a variant-only node", () => {
    const nodes = styledNodes({
      root: { element: "div" },
      $variants: {
        a: "not a variant",
        b: { when: "free text", $note: {}, extra: { element: "span" } },
      },
    })
    expect([...nodes.keys()]).toEqual(["root", "extra"])
    expect(nodes.get("extra")).toEqual({ element: "span" })
  })
})

describe("runStylesCheck — absent and malformed inputs", () => {
  const census = {
    files: [{ file: "w.css", selectors: [selector(".root")] }],
  }

  it("defaults config, census and contracts when they are not given", () => {
    expect(runStylesCheck()).toEqual([])
    expect(runStylesCheck(undefined, {})).toEqual([])
  })

  it("a non-object anatomy and styles compare nothing", () => {
    expect(
      runStylesCheck(
        [
          {
            id: "w",
            contract: {
              sources: { code: { styles: "w.css" } },
              anatomy: "no",
              styles: "no",
            },
          },
        ],
        census,
      ),
    ).toEqual([])
  })

  it("skips a variant that is not an object or has no when", () => {
    expect(
      runStylesCheck(
        [
          {
            id: "w",
            contract: {
              sources: { code: { styles: "w.css" } },
              anatomy: { root: {} },
              styles: {
                root: {
                  variants: ["no", { color: { token: "acme.color.fg" } }],
                },
              },
            },
          },
        ],
        census,
      ),
    ).toEqual([])
  })
})

describe("buildAliasIndex — absent tokens", () => {
  it("is empty for no tokens", () => {
    expect(buildAliasIndex(undefined)).toEqual(new Map())
  })
})

describe("runDesignBindingsCheck — rarer paths", () => {
  const entry = usedVars => ({ entries: [{ matchKey: "k:1", usedVars }] })
  const withStyles = (styles, id = "w") => ({
    id,
    designMatchKey: "k:1",
    contract: { styles },
  })

  it("defaults config, censuses and contracts when they are not given", () => {
    expect(runDesignBindingsCheck()).toEqual({ findings: [], skipped: [] })
    expect(
      runDesignBindingsCheck([withStyles({ root: {} })], undefined),
    ).toEqual({ findings: [], skipped: [] })
  })

  it("a contract with no styles declares nothing", () => {
    expect(
      runDesignBindingsCheck([withStyles(undefined)], entry([]), {
        tokens: [{ id: "acme.color.fg" }],
      }),
    ).toEqual({ findings: [], skipped: [] })
  })

  it("ignores `_`-prefixed elements and keys, and a single-segment variable matching no token", () => {
    const result = runDesignBindingsCheck(
      [
        withStyles({
          _comment: { color: { token: "acme.color.bg" } },
          root: {
            base: {
              _note: { token: "acme.color.bg" },
              color: { token: "acme.color.fg" },
            },
          },
        }),
      ],
      entry(["nothing"]),
      { tokens: [{ id: "acme.color.fg" }, { id: "acme.color.bg" }] },
    )
    expect(result.skipped).toEqual([])
    expect(result.findings.map(f => f.data.token)).toEqual(["acme.color.fg"])
  })

  it("a numeric zero token is skipped by value; a non-zero one is drift", () => {
    const result = runDesignBindingsCheck(
      [
        withStyles({
          root: {
            base: {
              gap: { token: "acme.space.none" },
              padding: { token: "acme.space.sm" },
            },
          },
        }),
      ],
      entry([]),
      {
        tokens: [
          { id: "acme.space.none", value: 0 },
          { id: "acme.space.sm", value: 4 },
        ],
      },
    )
    expect(result.skipped.map(s => s.token)).toEqual(["acme.space.none"])
    expect(result.findings.map(f => f.data.token)).toEqual(["acme.space.sm"])
  })

  it("orders skips across contracts by entity", () => {
    const styles = { root: { base: { gap: { token: "acme.space.none" } } } }
    const result = runDesignBindingsCheck(
      [withStyles(styles, "b"), withStyles(styles, "a")],
      entry([]),
      { tokens: [{ id: "acme.space.none", cssValue: "0px" }] },
    )
    expect(result.skipped.map(s => s.entity)).toEqual(["a", "b"])
  })

  it("names the first variable a tokenMap redirect took a token from", () => {
    const result = runDesignBindingsCheck(
      [withStyles({ root: { base: { color: { token: "acme.color.fg" } } } })],
      entry(["color/fg", "Color/Fg"]),
      { tokens: [{ id: "acme.color.fg" }, { id: "acme.color.other" }] },
      {
        design: {
          options: {
            tokenMap: {
              "color/fg": "acme.color.other",
              "Color/Fg": "acme.color.other",
            },
          },
        },
      },
    )
    expect(result.findings).toEqual([])
    expect(result.skipped).toHaveLength(1)
    expect(result.skipped[0].reason).toContain('binds "color/fg"')
  })

  it("names a bound alias target the census does not hold by its folded id", () => {
    const result = runDesignBindingsCheck(
      [
        withStyles({
          root: { base: { color: { token: "acme.color.accent" } } },
        }),
      ],
      entry(["brand"]),
      { tokens: [{ id: "acme.color.accent", aliasOf: "base.blue.500" }] },
      { design: { options: { tokenMap: { brand: "base.blue.500" } } } },
    )
    expect(result.skipped).toEqual([])
    expect(result.findings).toHaveLength(1)
    expect(result.findings[0].data.boundAliasTarget).toBe("baseblue500")
    expect(result.findings[0].message).toContain(
      'binds primitive "baseblue500" directly',
    )
  })
})
