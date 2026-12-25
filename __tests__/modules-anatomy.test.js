/**
 * modules-anatomy.test.js — `src/modules/anatomy.mjs`, the anatomy-parity
 * checker (ADR-001 D5, Phase 2c, issue #104).
 *
 * PURE input throughout: every case hand-builds its `contracts`/`jsxCensus`
 * fixtures in memory (the exact shapes `spec/contracts.mjs`'s
 * `loadContracts`/the framework adapter's `extractJsxComponents` produce) rather
 * than touching fs — same convention `modules-styles.test.js` and
 * `modules-tokens.test.js` follow.
 */

import {
  runAnatomyCheck,
  runDesignAnatomyCheck,
} from "../src/modules/anatomy.mjs"
import { DECLINE_REASONS } from "../src/sources/react/jsx.mjs"
import { expectOrderIndependent } from "./helpers/order-independent.mjs"
import { deepFreeze } from "./helpers/frozen.mjs"

function config(overrides = {}) {
  return { ...overrides }
}

function contract(id, body) {
  return {
    id,
    file: `${id}.contract.json`,
    contract: { id, title: id, ...body },
  }
}

function jsxCensus(components) {
  return { components }
}

function resolved(file, root) {
  return { file, resolvable: true, root }
}

function declined(file, reason) {
  return { file, resolvable: false, reason }
}

// The branch-bearing form (ADR-002 D5): still declined, carrying the trees.
function branched(file, branches, reason = "divergent-roots") {
  return { file, resolvable: false, reason, branches }
}

function el(tag, children = []) {
  return { kind: "element", tag, children }
}

function comp(name, children = []) {
  return { kind: "component", name, children }
}

function text(value) {
  return { kind: "text", value }
}

function expr(prop) {
  return { kind: "expression", prop }
}

function unknown() {
  return { kind: "unknown" }
}

function unresolved() {
  return { kind: "unresolved" }
}

function partial(file, root, unresolvedAt) {
  return { file, resolvable: true, root, partial: true, unresolvedAt }
}

function findingIds(findings) {
  return findings.map(f => f.ruleId).sort()
}

const CODE_PATH = "widget.tsx"

function widgetContract(anatomy) {
  return contract("widget", {
    sources: { code: { path: CODE_PATH } },
    anatomy,
  })
}

// `contracts` checked against a code census of `entries`.
function check(contracts, ...entries) {
  return runAnatomyCheck(contracts, jsxCensus(entries), config())
}

// A text node bound to the `label` prop, and code rendering it in a span
// inside a div.
const LABEL_TEXT = deepFreeze({ type: "text", content: { $prop: "label" } })
const DIV_SPAN_LABEL = deepFreeze(
  resolved(CODE_PATH, el("div", [el("span", [expr("label")])])),
)

// The widget contract with `anatomy`, checked against a census of `entries`.
function checkWidget(anatomy, ...entries) {
  return check([widgetContract(anatomy)], ...entries)
}

// ---------------------------------------------------------------------------
// Each rule firing, in isolation.
// ---------------------------------------------------------------------------

describe("runAnatomyCheck — each rule firing", () => {
  it("anatomy/node-missing when a declared child is entirely absent", () => {
    const findings = checkWidget(
      {
        root: { type: "container", element: "div", children: ["label"] },
        label: LABEL_TEXT,
      },
      resolved(CODE_PATH, el("div", [])),
    )
    expect(findingIds(findings)).toEqual(["anatomy/node-missing"])
    expect(findings[0]).toEqual(
      expect.objectContaining({
        ruleId: "anatomy/node-missing",
        surface: "anatomy",
        side: "code",
        severity: "error",
        entity: "widget.label",
        data: { element: "label", subject: { element: "label" } },
      }),
    )
  })

  it("anatomy/node-unexpected when the contract declares zero children but code renders one", () => {
    const findings = checkWidget(
      {
        root: { type: "container", element: "div" },
      },
      DIV_SPAN_LABEL,
    )
    expect(findingIds(findings)).toEqual(["anatomy/node-unexpected"])
    expect(findings[0]).toEqual(
      expect.objectContaining({
        ruleId: "anatomy/node-unexpected",
        entity: "widget.root",
        data: { parent: "root", found: "<span>" },
      }),
    )
  })

  it("anatomy/element-mismatch when the contract says button but code renders div", () => {
    const findings = checkWidget(
      {
        root: { type: "container", element: "button" },
      },
      resolved(CODE_PATH, el("div", [])),
    )
    expect(findingIds(findings)).toEqual(["anatomy/element-mismatch"])
    expect(findings[0]).toEqual(
      expect.objectContaining({
        ruleId: "anatomy/element-mismatch",
        entity: "widget.root",
        data: {
          element: "root",
          expected: "button",
          found: "div",
          subject: { element: "root" },
        },
      }),
    )
  })

  it("anatomy/element-mismatch also fires when the contract expects a DOM tag but code renders a custom component", () => {
    const findings = checkWidget(
      {
        root: { type: "container", element: "button" },
      },
      resolved(CODE_PATH, comp("FancyButton", [])),
    )
    expect(findingIds(findings)).toEqual(["anatomy/element-mismatch"])
    expect(findings[0].data.found).toBe("<FancyButton/>")
  })

  it("anatomy/content-unbound when the bound prop is not rendered there", () => {
    const findings = checkWidget(
      {
        root: {
          type: "container",
          element: "div",
          content: { $prop: "label" },
        },
      },
      resolved(CODE_PATH, el("div", [text("Fixed")])),
    )
    expect(findingIds(findings)).toEqual(["anatomy/content-unbound"])
    expect(findings[0]).toEqual(
      expect.objectContaining({
        ruleId: "anatomy/content-unbound",
        entity: "widget.root",
        data: {
          element: "root",
          content: { $prop: "label" },
          subject: { element: "root" },
        },
      }),
    )
  })

  it("anatomy/content-unbound also fires for a mismatched literal string", () => {
    const findings = checkWidget(
      {
        root: { type: "container", element: "div", content: "Submit" },
      },
      resolved(CODE_PATH, el("div", [text("Cancel")])),
    )
    expect(findingIds(findings)).toEqual(["anatomy/content-unbound"])
  })

  it("anatomy/coverage-declined when the jsx census could not resolve the component, and nothing else fires", () => {
    const findings = checkWidget(
      {
        root: {
          type: "container",
          element: "button",
          content: { $prop: "label" },
        },
      },
      declined(CODE_PATH, "conditional-render"),
    )
    expect(findingIds(findings)).toEqual(["anatomy/coverage-declined"])
    expect(findings[0]).toEqual(
      expect.objectContaining({
        ruleId: "anatomy/coverage-declined",
        surface: "anatomy",
        severity: "review",
        entity: "widget",
        data: { reason: "conditional-render" },
      }),
    )
  })
})

// ---------------------------------------------------------------------------
// Every documented decline/silence reason, proven silent.
// ---------------------------------------------------------------------------

describe("runAnatomyCheck — DOM attributes (#364)", () => {
  const withAttrs = (node, attributes, extra = {}) => ({
    ...node,
    attributes,
    ...extra,
  })
  // `<input type="text" {...rest} />`: the attribute set is not fully known.
  const SPREAD_TEXT_INPUT = resolved(
    CODE_PATH,
    withAttrs(el("input"), { type: "text" }, { attributesResolved: false }),
  )

  it("a matching literal is silent; an undeclared attribute in code is not drift", () => {
    expect(
      checkWidget(
        {
          root: {
            type: "container",
            element: "button",
            attributes: { role: "button" },
          },
        },
        resolved(
          CODE_PATH,
          withAttrs(el("button"), { role: "button", "aria-label": "Close" }),
        ),
      ),
    ).toEqual([])
  })

  it("anatomy/attribute-mismatch when both sides are literal and differ", () => {
    const findings = checkWidget(
      {
        root: {
          type: "container",
          element: "button",
          attributes: { type: "button" },
        },
      },
      resolved(CODE_PATH, withAttrs(el("button"), { type: "submit" })),
    )
    expect(findingIds(findings)).toEqual(["anatomy/attribute-mismatch"])
    expect(findings[0]).toEqual(
      expect.objectContaining({
        severity: "error",
        entity: "widget.root",
        data: {
          element: "root",
          attribute: "type",
          expected: "button",
          found: "submit",
          subject: { element: "root", attribute: "type" },
        },
      }),
    )
  })

  it("anatomy/attribute-missing when the code sets nothing and the set was resolved", () => {
    const findings = checkWidget(
      {
        root: {
          type: "container",
          element: "div",
          attributes: { role: "status", "aria-live": "polite" },
        },
      },
      resolved(CODE_PATH, el("div")),
    )
    expect(findingIds(findings)).toEqual([
      "anatomy/attribute-missing",
      "anatomy/attribute-missing",
    ])
    expect(findings.map(f => f.data.attribute)).toEqual(["aria-live", "role"])
  })

  it("anatomy/attribute-unresolved (review) when the value is computed", () => {
    const findings = checkWidget(
      {
        root: {
          type: "container",
          element: "button",
          attributes: { "aria-label": "Close" },
        },
      },
      resolved(
        CODE_PATH,
        withAttrs(el("button"), { "aria-label": { unresolved: true } }),
      ),
    )
    expect(findingIds(findings)).toEqual(["anatomy/attribute-unresolved"])
    expect(findings[0].severity).toBe("review")
    expect(findings[0].message).toContain("computes its value")
  })

  it("anatomy/attribute-unresolved (review), not missing, when a spread makes the set unknowable", () => {
    const findings = checkWidget(
      {
        root: {
          type: "container",
          element: "input",
          attributes: { type: "text", "aria-invalid": "false" },
        },
      },
      SPREAD_TEXT_INPUT,
    )
    expect(findingIds(findings)).toEqual(["anatomy/attribute-unresolved"])
    expect(findings[0].data.attribute).toBe("aria-invalid")
    expect(findings[0].message).toContain("spreads props")
  })

  it("a literal that DISAGREES under a spread is unresolved (review), never a mismatch error", () => {
    // `<input type="text" {...rest} />` — `rest` may set `type` too, and the
    // adapter records no order, so the literal is not the last word.
    const findings = checkWidget(
      {
        root: {
          type: "container",
          element: "input",
          attributes: { type: "button" },
        },
      },
      SPREAD_TEXT_INPUT,
    )
    expect(findingIds(findings)).toEqual(["anatomy/attribute-unresolved"])
    expect(findings[0].severity).toBe("review")
    expect(findings[0].data).toEqual({
      element: "root",
      attribute: "type",
      expected: "button",
      found: "text",
      subject: { element: "root", attribute: "type" },
    })
  })

  it("a literal that AGREES under a spread is silent — the best evidence available", () => {
    expect(
      checkWidget(
        {
          root: {
            type: "container",
            element: "input",
            attributes: { type: "text" },
          },
        },
        resolved(
          CODE_PATH,
          withAttrs(
            el("input"),
            { type: "text" },
            { attributesResolved: false },
          ),
        ),
      ),
    ).toEqual([])
  })

  it("declaring nothing checks nothing — an existing contract is unaffected", () => {
    expect(
      checkWidget(
        { root: { type: "container", element: "button" } },
        resolved(
          CODE_PATH,
          withAttrs(
            el("button"),
            { type: "submit" },
            { attributesResolved: false },
          ),
        ),
      ),
    ).toEqual([])
  })
})

describe("runAnatomyCheck — silence, one reason at a time", () => {
  it("clean parity produces no findings", () => {
    expect(
      checkWidget(
        {
          root: {
            type: "container",
            element: "div",
            children: ["label"],
          },
          label: LABEL_TEXT,
        },
        DIV_SPAN_LABEL,
      ),
    ).toEqual([])
  })

  it("every adapter decline reason produces coverage-declined only, never a structural finding", () => {
    // Driven by the adapter's OWN declared list rather than a copy: a
    // hardcoded one went stale the moment #165 retired `dynamic-list`, and a
    // list that silently stops covering every reason is exactly the gap this
    // test exists to close.
    for (const reason of DECLINE_REASONS) {
      const findings = checkWidget(
        {
          root: { type: "container", element: "button", children: ["label"] },
          label: LABEL_TEXT,
        },
        declined(CODE_PATH, reason),
      )
      expect(findingIds(findings)).toEqual(["anatomy/coverage-declined"])
      expect(findings[0].data).toEqual({ reason })
    }
  })

  it("a declined entry CARRYING its candidate trees still only produces coverage-declined (ADR-002 D5)", () => {
    // Step 1 of ADR-002's plan carries the branches of a divergent-roots
    // component instead of discarding them, and changes nothing here: matching
    // them to a contract's variants is step 3, and until it lands the extra
    // field must not shift a single finding.
    const findings = checkWidget(
      {
        root: { type: "container", element: "button", children: ["label"] },
        label: LABEL_TEXT,
      },
      {
        ...declined(CODE_PATH, "divergent-roots"),
        branches: [el("a", [expr("label")]), el("button", [expr("label")])],
      },
    )
    expect(findingIds(findings)).toEqual(["anatomy/coverage-declined"])
    expect(findings[0].data).toEqual({ reason: "divergent-roots" })
  })

  it("a presentIf node's absence is never node-missing", () => {
    // Code never renders the icon at all (no conditional — a resolvable
    // component whose variant simply never shows it), so the declared/actual
    // child counts differ (2 vs 1) purely because of the presentIf sibling.
    expect(
      checkWidget(
        {
          root: {
            type: "container",
            element: "div",
            children: ["icon", "label"],
          },
          icon: { type: "glyph", element: "svg", presentIf: "hasIcon" },
          label: LABEL_TEXT,
        },
        DIV_SPAN_LABEL,
      ),
    ).toEqual([])
  })

  it("a presentIf node that IS present is still checked normally", () => {
    const findings = checkWidget(
      {
        root: { type: "container", element: "div", children: ["icon"] },
        icon: { type: "glyph", element: "svg", presentIf: "hasIcon" },
      },
      resolved(CODE_PATH, el("div", [el("div", [])])),
    )
    expect(findingIds(findings)).toEqual(["anatomy/element-mismatch"])
    expect(findings[0].entity).toBe("widget.icon")
  })

  it("an instance node's absence IS still node-missing", () => {
    const findings = checkWidget(
      {
        root: { type: "container", element: "div", children: ["icon"] },
        icon: { type: "instance", instanceOf: "Icon" },
      },
      resolved(CODE_PATH, el("div", [])),
    )
    expect(findingIds(findings)).toEqual(["anatomy/node-missing"])
    expect(findings[0].entity).toBe("widget.icon")
  })

  it("an instance node's own element/content are never compared, and its children never descended into", () => {
    expect(
      checkWidget(
        {
          root: { type: "container", element: "div", children: ["icon"] },
          // Declares an element AND content that plainly disagree with what
          // the census shows below — an instance node is never checked past
          // its own presence.
          icon: {
            type: "instance",
            instanceOf: "Icon",
            element: "svg",
            content: "should never be compared",
          },
        },
        resolved(
          CODE_PATH,
          el("div", [comp("Icon", [el("span", [text("noise")])])]),
        ),
      ),
    ).toEqual([])
  })

  it("a children-count mismatch (declared > 0) stays silent for the whole region — no missing, no unexpected, no descent", () => {
    // Only ONE structural child actually renders (2 declared, 1 actual) —
    // ambiguous which declared name it corresponds to.
    expect(
      checkWidget(
        {
          root: {
            type: "container",
            element: "div",
            children: ["icon", "label"],
          },
          // Declares element: "button" for icon — if this module DID descend
          // despite the count mismatch, it would wrongly fire element-mismatch
          // against whichever actual child it guessed corresponded to "icon".
          icon: { type: "glyph", element: "svg" },
          label: LABEL_TEXT,
        },
        DIV_SPAN_LABEL,
      ),
    ).toEqual([])
  })

  it("an unknown content child silences content-unbound for that node", () => {
    expect(
      checkWidget(
        {
          root: {
            type: "container",
            element: "span",
            content: { $prop: "label" },
          },
        },
        resolved(CODE_PATH, el("span", [unknown()])),
      ),
    ).toEqual([])
  })

  it("a contract with no sources.code.path is skipped entirely, silently", () => {
    const contracts = [
      contract("widget", {
        sources: { code: {} },
        anatomy: { root: { type: "container", element: "div" } },
      }),
    ]
    expect(runAnatomyCheck(contracts, jsxCensus([]), config())).toEqual([])
  })

  it("a contract whose code path has no jsx census entry is skipped, silently", () => {
    const contracts = [
      widgetContract({ root: { type: "container", element: "div" } }),
    ]
    expect(runAnatomyCheck(contracts, jsxCensus([]), config())).toEqual([])
  })

  it("a contract with no anatomy.root is skipped, silently", () => {
    expect(checkWidget({}, resolved(CODE_PATH, el("div", [])))).toEqual([])
  })

  it("an anatomy child name not present in the anatomy map is skipped defensively, never a crash", () => {
    const contracts = [
      widgetContract({
        root: { type: "container", element: "div", children: ["ghost"] },
      }),
    ]
    const census = jsxCensus([resolved(CODE_PATH, el("div", [el("span", [])]))])
    expect(() => runAnatomyCheck(contracts, census, config())).not.toThrow()
    expect(runAnatomyCheck(contracts, census, config())).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// Config-driven severity + determinism.
// ---------------------------------------------------------------------------

describe("runAnatomyCheck — config-driven severity", () => {
  it("honors a rules override, including 'off'", () => {
    const contracts = [
      widgetContract({ root: { type: "container", element: "button" } }),
    ]
    const census = jsxCensus([resolved(CODE_PATH, el("div", []))])

    const warned = runAnatomyCheck(contracts, census, {
      ...config(),
      rules: { "anatomy/element-mismatch": "warn" },
    })
    expect(warned[0].severity).toBe("warn")

    const off = runAnatomyCheck(contracts, census, {
      ...config(),
      rules: { "anatomy/element-mismatch": "off" },
    })
    expect(off).toEqual([])
  })
})

describe("runAnatomyCheck — determinism", () => {
  it("the same inputs produce byte-identical findings JSON regardless of contract order", () => {
    const alphaContract = contract("alpha", {
      sources: { code: { path: "alpha.tsx" } },
      anatomy: { root: { type: "container", element: "button" } },
    })
    const betaContract = contract("beta", {
      sources: { code: { path: "beta.tsx" } },
      anatomy: { root: { type: "container", element: "button" } },
    })
    const census = jsxCensus([
      resolved("alpha.tsx", el("div", [])),
      resolved("beta.tsx", el("div", [])),
    ])

    expectOrderIndependent(
      contracts => runAnatomyCheck(contracts, census, config()),
      [alphaContract, betaContract],
      ["alpha.root", "beta.root"],
    )
  })
})

// ---------------------------------------------------------------------------
// Partial trees — a multi-branch component compared on its invariant only
// (issue #156, stage 2).
//
// The bar this module's docblock sets is that it never builds "a partial
// answer by guessing which branch counts". Intersecting branches is legitimate
// ONLY because it guesses nothing: it asserts strictly less, and says so. The
// tests below pin both halves — the silence at unresolved positions, and the
// finding that makes that silence visible. Without the second, this feature is
// worse than the decline it replaces.
// ---------------------------------------------------------------------------

describe("runAnatomyCheck — partial trees (#156)", () => {
  const CODE = "components/timestamp/timestamp.tsx"

  const contracts = [
    contract("timestamp", {
      sources: { code: { path: CODE } },
      anatomy: {
        root: { type: "container", element: "time", children: ["label"] },
        label: { type: "text", element: "span" },
      },
    }),
  ]

  // A `<time>` whose own content is the `children` prop.
  const TIME_CONTENT = [
    contract("timestamp", {
      sources: { code: { path: CODE } },
      anatomy: {
        root: { type: "text", element: "time", content: { $prop: "children" } },
      },
    }),
  ]

  // The branches rendered different child counts, so the children list is
  // withheld: `childrenResolved: false` means NOT KNOWN, not none.
  const WITHHELD_CHILDREN = {
    file: CODE,
    resolvable: true,
    root: {
      kind: "element",
      tag: "time",
      children: [],
      childrenResolved: false,
    },
    partial: true,
    unresolvedAt: ["root children"],
  }

  it("reports coverage-partial, naming the positions not compared", () => {
    const findings = check(
      contracts,
      partial(CODE, el("time", [unresolved()]), ["root > 0"]),
    )
    const partialFinding = findings.find(
      f => f.ruleId === "anatomy/coverage-partial",
    )
    expect(partialFinding).toBeDefined()
    expect(partialFinding.message).toMatch(/more than one tree/)
    expect(partialFinding.message).toMatch(/root > 0/)
    expect(partialFinding.data.unresolvedAt).toEqual(["root > 0"])
  })

  it("asserts NOTHING at an unresolved position", () => {
    // `label` is declared as a `span`. The code position is unresolved, so a
    // mismatch must NOT be claimed — the branches disagreed, and this module
    // has no idea which one a reader meant.
    const findings = check(
      contracts,
      partial(CODE, el("time", [unresolved()]), ["root > 0"]),
    )
    expect(findingIds(findings)).toEqual(["anatomy/coverage-partial"])
  })

  it("still checks the parts that DID resolve", () => {
    // The whole point of partial comparison: the invariant root is compared
    // normally. Declaring `time` while the code renders `div` is a real
    // mismatch and must still fire.
    const findings = check(
      contracts,
      partial(CODE, el("div", [unresolved()]), ["root > 0"]),
    )
    expect(findingIds(findings)).toContain("anatomy/element-mismatch")
  })

  it("withholds the children check when the branches rendered different counts", () => {
    // `children: []` with `childrenResolved: false` means NOT KNOWN, not none.
    // Reading it as "none" would emit node-missing for every declared child —
    // the exact false finding this path exists to prevent.
    const findings = check(contracts, WITHHELD_CHILDREN)
    expect(findingIds(findings)).toEqual(["anatomy/coverage-partial"])
  })

  it("does not call an unresolved position an UNEXPECTED child", () => {
    // The zero-declared-children path emits `node-unexpected` per structural
    // child and never reaches compareNode's early return, so it asserted at
    // the one position the whole mechanism exists to stay silent about — and
    // printed `<undefined>`, since an unresolved node has no tag.
    const noChildren = [
      contract("timestamp", {
        sources: { code: { path: CODE } },
        anatomy: { root: { type: "container", element: "time" } },
      }),
    ]
    const findings = check(
      noChildren,
      partial(CODE, el("time", [unresolved()]), ["root > 0"]),
    )
    expect(findingIds(findings)).toEqual(["anatomy/coverage-partial"])
  })

  it("does not report content unbound when a position is unresolved", () => {
    // An unresolved position could be holding this node's content. Comparing
    // against only the children that DID resolve reports the declared binding
    // as absent when it may be exactly what that position renders.
    const findings = check(
      TIME_CONTENT,
      partial(CODE, el("time", [unresolved()]), ["root > 0"]),
    )
    expect(findingIds(findings)).toEqual(["anatomy/coverage-partial"])
  })

  it("stays silent on content when the children list itself is withheld", () => {
    const findings = check(TIME_CONTENT, WITHHELD_CHILDREN)
    expect(findingIds(findings)).toEqual(["anatomy/coverage-partial"])
  })

  it("does not report partial for a fully-resolved component", () => {
    const findings = check(contracts, resolved(CODE, el("time", [el("span")])))
    expect(findingIds(findings)).not.toContain("anatomy/coverage-partial")
  })
})

// ---------------------------------------------------------------------------
// Variant-keyed anatomy (ADR-002, issue #429) — a component whose branches
// render DIFFERENT roots, matched to the shapes its contract declares.
//
// The bar is the same one the partial-tree block above pins: matching is
// STRUCTURAL, by root element (D4), and anything that cannot be told apart
// asserts nothing. So these tests pin both halves too — the comparison that
// now happens, and the two unmatched-side findings that keep it honest about
// what it could not place.
// ---------------------------------------------------------------------------

describe("runAnatomyCheck — variant-keyed anatomy (#429)", () => {
  // The canonical case, ADR-002's own: one root when a prop is set, another
  // when it is not. `when` is free text no part of this module reads.
  const twoShapes = (
    variant = {
      when: "href is set",
      root: { type: "container", element: "a" },
    },
  ) =>
    widgetContract({
      root: { type: "container", element: "button", children: ["label"] },
      label: { type: "text", element: "span", content: { $prop: "label" } },
      $variants: { asLink: variant },
    })

  // One branch of the contract above, rooted at whatever element it renders.
  const shell = root => ({
    ...root,
    children: [el("span", [expr("label")])],
  })

  // A divergent-roots component whose branches render a button and a link.
  const BUTTON_OR_LINK = branched(CODE_PATH, [
    shell(el("button")),
    shell(el("a")),
  ])

  it("compares each rendered branch against the shape it matches, and declines nothing", () => {
    expect(check([twoShapes()], BUTTON_OR_LINK)).toEqual([])
  })

  it("checks a matched branch with the same node rules a single-tree component gets", () => {
    // The variant inherits `label` from the base (D3), so the branch that
    // renders nothing there is a real `node-missing` — and the finding says
    // WHICH shape it came from, since a variant component reports from more
    // than one tree.
    const findings = check(
      [twoShapes()],
      branched(CODE_PATH, [shell(el("button")), el("a", [])]),
    )
    expect(findingIds(findings)).toEqual(["anatomy/node-missing"])
    expect(findings[0]).toEqual(
      expect.objectContaining({
        entity: "widget.label",
        data: {
          element: "label",
          variant: "asLink",
          subject: { element: "label" },
        },
      }),
    )
    expect(findings[0].message).toMatch(/variant "asLink"/)
  })

  it("anatomy/variant-unexpected when a rendered branch matches no declared shape", () => {
    const findings = check(
      [twoShapes()],
      branched(CODE_PATH, [
        shell(el("button")),
        shell(el("a")),
        shell(el("summary")),
      ]),
    )
    expect(findingIds(findings)).toEqual(["anatomy/variant-unexpected"])
    expect(findings[0]).toEqual(
      expect.objectContaining({
        ruleId: "anatomy/variant-unexpected",
        surface: "anatomy",
        side: "code",
        severity: "error",
        entity: "widget",
        data: { found: "summary" },
      }),
    )
  })

  it("anatomy/variant-missing when a declared variant matches no rendered branch", () => {
    const findings = check(
      [twoShapes()],
      branched(CODE_PATH, [shell(el("button")), shell(el("span"))]),
    )
    expect(findingIds(findings)).toEqual([
      "anatomy/variant-missing",
      "anatomy/variant-unexpected",
    ])
    const missing = findings.find(f => f.ruleId === "anatomy/variant-missing")
    expect(missing).toEqual(
      expect.objectContaining({
        entity: "widget",
        severity: "error",
        data: { expected: "a", variant: "asLink" },
      }),
    )
  })

  it("reports the BASE anatomy the same way when nothing renders its root", () => {
    const findings = check(
      [twoShapes()],
      branched(CODE_PATH, [shell(el("a")), shell(el("span"))]),
    )
    const missing = findings.find(f => f.ruleId === "anatomy/variant-missing")
    expect(missing.data).toEqual({ expected: "button" })
    expect(missing.message).toMatch(/base anatomy/)
  })

  it("still declines a divergent-roots component whose contract declares no variants", () => {
    const findings = checkWidget(
      {
        root: { type: "container", element: "button", children: ["label"] },
        label: { type: "text", element: "span", content: { $prop: "label" } },
      },
      BUTTON_OR_LINK,
    )
    expect(findingIds(findings)).toEqual(["anatomy/coverage-declined"])
    expect(findings[0].data).toEqual({ reason: "divergent-roots" })
  })

  it("still declines when the contract declares variants but no branches were carried", () => {
    // `branches` is omitted whenever a branch did not resolve on its own —
    // there is nothing to match, so the decline stands.
    const findings = check(
      [twoShapes()],
      declined(CODE_PATH, "divergent-roots"),
    )
    expect(findingIds(findings)).toEqual(["anatomy/coverage-declined"])
  })

  it("declines rather than guess when two declared shapes claim one root element", () => {
    // The loader rejects two VARIANTS claiming one element; it never sees a
    // variant colliding with the base, and nothing here may pick a winner.
    const contracts = [
      twoShapes({
        when: "href is set",
        root: { type: "container", element: "button" },
      }),
    ]
    const findings = check(contracts, BUTTON_OR_LINK)
    expect(findingIds(findings)).toEqual(["anatomy/coverage-declined"])
    expect(findings[0].message).toMatch(/root element "button"/)
  })

  it("declines rather than guess when a declared shape has no root element", () => {
    // Nothing to match ON: a root that declares no element is not a shape
    // structural matching can place, and a variant inheriting that root is
    // not either.
    const findings = checkWidget(
      {
        root: { type: "container", children: ["label"] },
        label: { type: "text", element: "span", content: { $prop: "label" } },
        $variants: { asLink: { root: { type: "container", element: "a" } } },
      },
      BUTTON_OR_LINK,
    )
    expect(findingIds(findings)).toEqual(["anatomy/coverage-declined"])
    expect(findings[0].message).toMatch(/no root element/)
  })

  it("declines rather than guess when two rendered branches share a root element", () => {
    const findings = check(
      [twoShapes()],
      branched(CODE_PATH, [
        shell(el("button")),
        shell(el("a")),
        el("button", []),
      ]),
    )
    expect(findingIds(findings)).toEqual(["anatomy/coverage-declined"])
    expect(findings[0].message).toMatch(/more than once/)
  })

  it("matches a component root by the same name the element check would compare", () => {
    // A branch rooted at a component carries no DOM tag, and `compareNode`
    // describes it `<Link/>`. Matching uses that same description, so a
    // matched branch can never then mismatch on its own root.
    const contracts = [
      twoShapes({
        when: "href is set",
        root: { type: "container", element: "<Link/>" },
      }),
    ]
    expect(
      check(
        contracts,
        branched(CODE_PATH, [shell(el("button")), shell(comp("Link"))]),
      ),
    ).toEqual([])
  })

  it("honors config severity for the variant rules like every other rule", () => {
    const census = jsxCensus([
      branched(CODE_PATH, [
        shell(el("button")),
        shell(el("a")),
        shell(el("summary")),
      ]),
    ])
    const findings = runAnatomyCheck(
      [twoShapes()],
      census,
      config({ rules: { "anatomy/variant-unexpected": "off" } }),
    )
    expect(findingIds(findings)).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// The DESIGN side (issue #402) — the same three structural rules, `side:
// "design"`, driven by the layer tree `ingest --bindings` merges onto the
// design component census.
// ---------------------------------------------------------------------------

const MATCH_KEY = "FILE1:1:2"

function designContract(anatomy) {
  return { ...widgetContract(anatomy), designMatchKey: MATCH_KEY }
}

function designCensus(layers, { matchKey = MATCH_KEY, unit } = {}) {
  return {
    entries: [
      {
        matchKey,
        name: "Widget",
        ...(unit ? { unit } : {}),
        ...(layers ? { layers } : {}),
      },
    ],
  }
}

// The design-side widget contract with `anatomy`, checked against one
// census entry whose layer tree is `root`.
function checkDesign(anatomy, root, cfg = config()) {
  return runDesignAnatomyCheck(
    [designContract(anatomy)],
    designCensus(root),
    cfg,
  )
}

// A root container whose one declared child is a text node named `label`.
const LABELLED = deepFreeze({
  root: { type: "container", children: ["label"] },
  label: { type: "text" },
})

function layer(name, type, children) {
  return {
    name,
    ...(type ? { type } : {}),
    ...(children ? { children } : {}),
  }
}

describe("runDesignAnatomyCheck — each rule firing, side: design", () => {
  it("anatomy/node-missing when the design component carries no layer for a declared node", () => {
    const findings = checkDesign(LABELLED, layer("Widget", "container", []))
    expect(findings).toHaveLength(1)
    expect(findings[0]).toEqual(
      expect.objectContaining({
        ruleId: "anatomy/node-missing",
        side: "design",
        surface: "anatomy",
        entity: "widget.label",
        data: {
          element: "label",
          layer: "label",
          subject: { element: "label" },
        },
      }),
    )
  })

  it("anatomy/node-unexpected for a layer the contract declares no node for", () => {
    const findings = checkDesign(
      { root: { type: "container" } },
      layer("Widget", "container", [layer("Icon", "vector")]),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toEqual(
      expect.objectContaining({
        ruleId: "anatomy/node-unexpected",
        side: "design",
        entity: "widget.root",
        data: { parent: "root", found: "Icon" },
      }),
    )
  })

  it("anatomy/element-mismatch when the declared node type is not the layer's type", () => {
    const findings = checkDesign(
      LABELLED,
      layer("Widget", "container", [layer("label", "container", [])]),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toEqual(
      expect.objectContaining({
        ruleId: "anatomy/element-mismatch",
        side: "design",
        entity: "widget.label",
        data: {
          element: "label",
          expected: "text",
          found: "container",
          subject: { element: "label" },
        },
      }),
    )
  })

  it("a matching tree produces nothing at all", () => {
    const findings = checkDesign(
      {
        root: { type: "container", children: ["label", "icon"] },
        label: { type: "text" },
        icon: { type: "vector" },
      },
      layer("Widget", "container", [
        layer("label", "text"),
        layer("icon", "vector"),
      ]),
    )
    expect(findings).toEqual([])
  })
})

describe("runDesignAnatomyCheck — locating a node's layer", () => {
  it("`designLayer` is what is looked for, and is named in the finding when absent", () => {
    const contracts = [
      designContract({
        root: { type: "container", children: ["label"] },
        label: { type: "text", designLayer: "Label Text" },
      }),
    ]
    const matched = runDesignAnatomyCheck(
      contracts,
      designCensus(layer("Widget", "container", [layer("Label Text", "text")])),
      config(),
    )
    expect(matched).toEqual([])

    const missing = runDesignAnatomyCheck(
      contracts,
      designCensus(layer("Widget", "container", [])),
      config(),
    )
    expect(missing[0].message).toContain('"Label Text"')
    expect(missing[0].data).toEqual({
      element: "label",
      layer: "Label Text",
      subject: { element: "label" },
    })
  })

  it("case and separators are folded — `iconLeft` locates a layer named `Icon Left`", () => {
    const findings = checkDesign(
      {
        root: { type: "container", children: ["iconLeft"] },
        iconLeft: { type: "vector" },
      },
      layer("Widget", "container", [layer("Icon Left", "vector")]),
    )
    expect(findings).toEqual([])
  })

  it("two sibling layers a node could equally be: nothing is asserted for that node or its siblings", () => {
    const findings = checkDesign(
      LABELLED,
      layer("Widget", "container", [
        layer("Label", "text"),
        layer("LABEL", "container"),
      ]),
    )
    expect(findings).toEqual([])
  })

  it("an exact name wins over a folded one, so an exact pair is never ambiguous", () => {
    const findings = checkDesign(
      LABELLED,
      layer("Widget", "container", [
        layer("label", "text"),
        layer("LABEL", "container"),
      ]),
    )
    // The exact match claimed `label`, so nothing went unlocated and the
    // leftover `LABEL` is unambiguously extra.
    expect(findingIds(findings)).toEqual(["anatomy/node-unexpected"])
  })
})

describe("runDesignAnatomyCheck — silence, one reason at a time", () => {
  it("a census entry with no layer tree gathered asserts nothing", () => {
    const contracts = [designContract(LABELLED)]
    expect(
      runDesignAnatomyCheck(contracts, designCensus(null), config()),
    ).toEqual([])
  })

  it("a contract with no design address, or no matching census entry, asserts nothing", () => {
    const anatomy = {
      root: { type: "container", children: ["label"] },
      label: { type: "text" },
    }
    const tree = designCensus(layer("Widget", "container", []))
    expect(
      runDesignAnatomyCheck([widgetContract(anatomy)], tree, config()),
    ).toEqual([])
    expect(
      runDesignAnatomyCheck(
        [designContract(anatomy)],
        designCensus(layer("Widget", "container", []), {
          matchKey: "OTHER:9:9",
        }),
        config(),
      ),
    ).toEqual([])
  })

  it("`presentIf` silences node-missing, exactly as it does code-side", () => {
    const contracts = [
      designContract({
        root: { type: "container", children: ["label"] },
        label: { type: "text", presentIf: "showLabel" },
      }),
    ]
    expect(
      runDesignAnatomyCheck(
        contracts,
        designCensus(layer("Widget", "container", [])),
        config(),
      ),
    ).toEqual([])
  })

  it("`childrenResolved: false` means NOT KNOWN, never `carries no layers`", () => {
    const findings = checkDesign(LABELLED, {
      name: "Widget",
      type: "container",
      childrenResolved: false,
    })
    expect(findings).toEqual([])
  })

  it("a nested instance is never descended into — its own contract's business", () => {
    const findings = checkDesign(
      {
        root: { type: "container", children: ["icon"] },
        icon: { type: "instance", children: ["glyph"] },
        glyph: { type: "vector" },
      },
      layer("Widget", "container", [
        { name: "icon", type: "instance", childrenResolved: false },
      ]),
    )
    expect(findings).toEqual([])
  })

  it("a layer whose type the provider could not map is never an element-mismatch", () => {
    const findings = checkDesign(
      LABELLED,
      layer("Widget", "container", [layer("label")]),
    )
    expect(findings).toEqual([])
  })

  it("a node that could not be located leaves the leftover layers unreported — a rename is one fact, not two", () => {
    const findings = checkDesign(
      LABELLED,
      layer("Widget", "container", [layer("Caption", "text")]),
    )
    expect(findingIds(findings)).toEqual(["anatomy/node-missing"])
  })

  it("a contract with no `anatomy.root` has nothing to anchor a walk on", () => {
    const contracts = [designContract({ label: { type: "text" } })]
    expect(
      runDesignAnatomyCheck(
        contracts,
        designCensus(layer("Widget", "container", [])),
        config(),
      ),
    ).toEqual([])
  })
})

describe("runDesignAnatomyCheck — `root` is the census unit itself (#658)", () => {
  it("a contract declaring `root` a vector raises no element-mismatch against the gathered component, and its children are still compared", () => {
    const contracts = [
      designContract({
        root: { type: "vector", children: ["path1", "path2"] },
        path1: { type: "vector" },
        path2: { type: "vector" },
      }),
    ]
    const findings = runDesignAnatomyCheck(
      contracts,
      designCensus(layer("Widget", "container", [layer("path1", "vector")]), {
        unit: "component",
      }),
      config(),
    )
    expect(findings).toEqual([
      expect.objectContaining({
        ruleId: "anatomy/node-missing",
        entity: "widget.path2",
      }),
    ])
  })

  it("a node below `root` is still type-checked", () => {
    const findings = checkDesign(
      {
        root: { type: "vector", children: ["path1"] },
        path1: { type: "vector" },
      },
      layer("Widget", "container", [layer("path1", "text")]),
    )
    expect(findings).toEqual([
      expect.objectContaining({
        ruleId: "anatomy/element-mismatch",
        entity: "widget.path1",
        data: {
          element: "path1",
          expected: "vector",
          found: "text",
          subject: { element: "path1" },
        },
      }),
    ])
  })

  it("a contract declaring `root` an instance is still never descended into", () => {
    const findings = checkDesign(
      {
        root: { type: "instance", children: ["glyph"] },
        glyph: { type: "vector" },
      },
      layer("Widget", "container", []),
    )
    expect(findings).toEqual([])
  })
})

describe("runDesignAnatomyCheck — a variant set is compared through one variant (#658)", () => {
  const anatomy = {
    root: { type: "container", children: ["body"] },
    body: { type: "container", children: ["label"] },
    label: { type: "text" },
  }

  function variantSet(variants) {
    return designCensus(layer("Widget", "container", variants), {
      unit: "variant-set",
    })
  }

  it("a declared child of `root` inside a variant set's only variant raises no node-missing", () => {
    const findings = runDesignAnatomyCheck(
      [designContract(anatomy)],
      variantSet([
        layer("size=md", "container", [
          layer("body", "container", [layer("label", "text")]),
        ]),
      ]),
      config(),
    )
    expect(findings).toEqual([])
  })

  it("descends through the variant: a node nested below `root` that is genuinely absent is still node-missing", () => {
    const findings = runDesignAnatomyCheck(
      [designContract(anatomy)],
      variantSet([
        layer("size=md", "container", [layer("body", "container", [])]),
      ]),
      config(),
    )
    expect(findings).toEqual([
      expect.objectContaining({
        ruleId: "anatomy/node-missing",
        side: "design",
        entity: "widget.label",
        data: {
          element: "label",
          layer: "label",
          subject: { element: "label" },
        },
      }),
    ])
  })

  it("compares against the variant's layers, so a layer there the contract does not declare is node-unexpected — and the sibling variants are not", () => {
    const findings = runDesignAnatomyCheck(
      [designContract({ root: { type: "container" } })],
      variantSet([layer("size=md", "container", [layer("Ghost", "text")])]),
      config(),
    )
    expect(findings).toEqual([
      expect.objectContaining({
        ruleId: "anatomy/node-unexpected",
        entity: "widget.root",
        data: { parent: "root", found: "Ghost" },
      }),
    ])
  })

  it("with several variants, the first by name is the one compared, whatever order they were gathered in", () => {
    const complete = layer("size=lg", "container", [
      layer("body", "container", [layer("label", "text")]),
    ])
    const incomplete = layer("size=sm", "container", [
      layer("body", "container", []),
    ])
    for (const order of [
      [complete, incomplete],
      [incomplete, complete],
    ])
      expect(
        runDesignAnatomyCheck(
          [designContract(anatomy)],
          variantSet(order),
          config(),
        ),
      ).toEqual([])
  })

  it("a variant set whose variants were not resolved, or that has none, asserts nothing", () => {
    const unresolved = designCensus(
      { name: "Widget", type: "container", childrenResolved: false },
      { unit: "variant-set" },
    )
    expect(
      runDesignAnatomyCheck([designContract(anatomy)], unresolved, config()),
    ).toEqual([])
    expect(
      runDesignAnatomyCheck(
        [designContract(anatomy)],
        variantSet([]),
        config(),
      ),
    ).toEqual([])
  })

  it("`presentIf` and `designLayer` work inside the variant exactly as on a plain component", () => {
    const findings = runDesignAnatomyCheck(
      [
        designContract({
          root: { type: "container", children: ["body", "badge"] },
          body: { type: "container", designLayer: "Content" },
          badge: { type: "text", presentIf: "hasCount" },
        }),
      ],
      variantSet([
        layer("size=md", "container", [layer("Content", "container", [])]),
      ]),
      config(),
    )
    expect(findings).toEqual([])
  })
})

describe("runDesignAnatomyCheck — config and determinism", () => {
  it("honors a rule turned off, the same registry the code side reads", () => {
    const findings = checkDesign(
      LABELLED,
      layer("Widget", "container", []),
      config({ rules: { "anatomy/node-missing": "off" } }),
    )
    expect(findings).toEqual([])
  })

  it("is deterministic regardless of contract order", () => {
    const anatomy = {
      root: { type: "container", children: ["label"] },
      label: { type: "text" },
    }
    const first = {
      ...contract("alpha", {
        sources: { code: { path: "alpha.tsx" } },
        anatomy,
      }),
      designMatchKey: "FILE1:1:1",
    }
    const second = designContract(anatomy)
    const census = {
      entries: [
        { matchKey: "FILE1:1:1", layers: layer("Alpha", "container", []) },
        { matchKey: MATCH_KEY, layers: layer("Widget", "container", []) },
      ],
    }
    const forward = runDesignAnatomyCheck([first, second], census, config())
    const reverse = runDesignAnatomyCheck([second, first], census, config())
    expect(forward).toEqual(reverse)
    expect(forward.map(f => f.entity)).toEqual(["alpha.label", "widget.label"])
  })
})
