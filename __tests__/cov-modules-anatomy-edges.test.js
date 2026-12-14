/**
 * cov-modules-anatomy-edges.test.js — the edge inputs of
 * `src/modules/anatomy.mjs` the main suite does not reach: absent arrays,
 * malformed contract shapes, the variant path's decline reasons, and the
 * design side's ambiguity and empty-set cases. Pure, in-memory input, the
 * same convention `modules-anatomy.test.js` follows.
 */

import {
  runAnatomyCheck,
  runDesignAnatomyCheck,
} from "../src/modules/anatomy.mjs"

const CODE_PATH = "widget.src"

function contract(anatomy, extra = {}) {
  return {
    id: "widget",
    file: "widget.contract.json",
    contract: {
      id: "widget",
      sources: { code: { path: CODE_PATH } },
      anatomy,
      ...extra,
    },
  }
}

function resolved(root, extra = {}) {
  return { components: [{ file: CODE_PATH, resolvable: true, root, ...extra }] }
}

function branched(branches) {
  return {
    components: [
      {
        file: CODE_PATH,
        resolvable: false,
        reason: "divergent-roots",
        branches,
      },
    ],
  }
}

function el(tag, children) {
  return children === undefined
    ? { kind: "element", tag }
    : { kind: "element", tag, children }
}

describe("runAnatomyCheck — absent and malformed inputs", () => {
  it("defaults config, census and contracts when they are not given", () => {
    expect(runAnatomyCheck()).toEqual([])
    expect(runAnatomyCheck(undefined, {})).toEqual([])
  })

  it("skips a contract whose anatomy is not an object", () => {
    const c = contract("not-an-anatomy")
    expect(runAnatomyCheck([c], resolved(el("div", [])))).toEqual([])
  })

  it("treats a code node with no children key as rendering nothing", () => {
    const findings = runAnatomyCheck(
      [
        contract({
          root: { element: "div", children: ["label"] },
          label: { element: "span" },
        }),
      ],
      resolved(el("div")),
    )
    expect(findings.map(f => f.ruleId)).toEqual(["anatomy/node-missing"])
    expect(findings[0].entity).toBe("widget.label")
  })

  it("reports declared content on a node with no children key as unbound", () => {
    const findings = runAnatomyCheck(
      [contract({ root: { element: "div", content: "Hi" } })],
      resolved(el("div")),
    )
    expect(findings.map(f => f.ruleId)).toEqual(["anatomy/content-unbound"])
    expect(findings[0].message).toContain('binds content to "Hi"')
  })

  it("an unrecognized content shape never matches, and is described as JSON", () => {
    const findings = runAnatomyCheck(
      [contract({ root: { element: "div", content: { other: 1 } } })],
      resolved(el("div", [{ kind: "text", value: "a" }])),
    )
    expect(findings.map(f => f.ruleId)).toEqual(["anatomy/content-unbound"])
    expect(findings[0].message).toContain('binds content to {"other":1}')
  })

  it("an absent child declared presentIf is not reported missing", () => {
    expect(
      runAnatomyCheck(
        [
          contract({
            root: { element: "div", children: ["icon"] },
            icon: { element: "svg", presentIf: "hasIcon" },
          }),
        ],
        resolved(el("div", [])),
      ),
    ).toEqual([])
  })

  it("a partial census with no unresolvedAt names no positions", () => {
    const findings = runAnatomyCheck(
      [contract({ root: { element: "div" } })],
      resolved(el("div", []), { partial: true }),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0].ruleId).toBe("anatomy/coverage-partial")
    expect(findings[0].message).not.toContain("not checked")
    expect(findings[0].message).toMatch(/was compared$/)
    expect(findings[0].data.unresolvedAt).toEqual([])
  })
})

describe("runAnatomyCheck — variant-keyed decline and match edges", () => {
  const variantAnatomy = variants => ({
    root: { element: "button" },
    $variants: variants,
  })

  it("declines when a rendered branch has no nameable root", () => {
    const findings = runAnatomyCheck(
      [contract(variantAnatomy({ asLink: { root: { element: "a" } } }))],
      branched([null, el("a", [])]),
    )
    expect(findings.map(f => f.ruleId)).toEqual(["anatomy/coverage-declined"])
    expect(findings[0].message).toContain(
      "a rendered branch has no nameable root",
    )
  })

  it("declines when a variant's root is not a node object", () => {
    const findings = runAnatomyCheck(
      [contract(variantAnatomy({ broken: { root: null } }))],
      branched([el("button", []), el("a", [])]),
    )
    expect(findings.map(f => f.ruleId)).toEqual(["anatomy/coverage-declined"])
    expect(findings[0].message).toContain(
      'variant "broken" declares no root element',
    )
  })

  it("ignores a variant entry that is not an object", () => {
    expect(
      runAnatomyCheck(
        [
          contract(
            variantAnatomy({
              asLink: { root: { element: "a" } },
              broken: "not a variant",
            }),
          ),
        ],
        branched([el("button", []), el("a", [])]),
      ),
    ).toEqual([])
  })

  it("a variant node the base does not declare is taken whole", () => {
    expect(
      runAnatomyCheck(
        [
          contract(
            variantAnatomy({
              asLink: {
                root: { element: "a", children: ["extra"] },
                extra: { element: "span" },
              },
            }),
          ),
        ],
        branched([el("button", []), el("a", [el("span", [])])]),
      ),
    ).toEqual([])
  })

  it("a finding from the base shape carries no variant name", () => {
    const findings = runAnatomyCheck(
      [contract(variantAnatomy({ asLink: { root: { element: "a" } } }))],
      branched([el("button", [el("i", [])]), el("a", [])]),
    )
    expect(findings.map(f => f.ruleId)).toEqual(["anatomy/node-unexpected"])
    expect(findings[0].message).toMatch(/\(the base anatomy\)$/)
    expect(findings[0].data).not.toHaveProperty("variant")
  })
})

function designContract(anatomy, designMatchKey = "k:1") {
  return { id: "widget", designMatchKey, contract: { id: "widget", anatomy } }
}

function layer(name, type, children = []) {
  return { name, type, children }
}

describe("runDesignAnatomyCheck — absent inputs and ambiguity", () => {
  it("defaults config, census and contracts when they are not given", () => {
    expect(runDesignAnatomyCheck()).toEqual([])
    expect(runDesignAnatomyCheck(undefined, {})).toEqual([])
  })

  it("skips a contract with no contract body", () => {
    expect(
      runDesignAnatomyCheck([{ id: "widget", designMatchKey: "k:1" }], {
        entries: [{ matchKey: "k:1", layers: layer("Widget", "container") }],
      }),
    ).toEqual([])
  })

  it("two layers with the same exact name are ambiguous — nothing asserted", () => {
    expect(
      runDesignAnatomyCheck(
        [
          designContract({
            root: { type: "container", children: ["label"] },
            label: { type: "text" },
          }),
        ],
        {
          entries: [
            {
              matchKey: "k:1",
              layers: layer("Widget", "container", [
                layer("label", "text"),
                layer("label", "text"),
              ]),
            },
          ],
        },
      ),
    ).toEqual([])
  })

  it("a declared child with no anatomy entry is passed over", () => {
    const findings = runDesignAnatomyCheck(
      [designContract({ root: { type: "container", children: ["ghost"] } })],
      {
        entries: [
          {
            matchKey: "k:1",
            layers: layer("Widget", "container", [layer("Extra", "vector")]),
          },
        ],
      },
    )
    expect(findings.map(f => f.ruleId)).toEqual(["anatomy/node-unexpected"])
    expect(findings[0].data).toMatchObject({ parent: "root", found: "Extra" })
  })

  it("a variant set whose children are not a list has nothing to compare", () => {
    expect(
      runDesignAnatomyCheck(
        [designContract({ root: { type: "container", children: ["x"] } })],
        {
          entries: [
            {
              matchKey: "k:1",
              unit: "variant-set",
              layers: { name: "Set", type: "container" },
            },
          ],
        },
      ),
    ).toEqual([])
  })
})
