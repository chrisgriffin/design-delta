/**
 * contract-declined.test.js — issue #326: a contract can say an anatomy node
 * is drawn only for some values of a prop, and can name a stylesheet class it
 * leaves out on purpose. A class it leaves out is listed as a decision, never
 * dropped, and one the stylesheet no longer has is reported.
 */

import { join } from "node:path"

import { runMain } from "./helpers/cli-capture.mjs"
import {
  makeTempRoot,
  removeTempRoot,
  writeJsonUnder,
  writeUnder,
} from "./helpers/temp-dir.mjs"
import { runAnatomyCheck } from "../src/modules/anatomy.mjs"
import { runStylesCheck } from "../src/modules/styles.mjs"
import { extractJsxComponent } from "../src/sources/react/jsx.mjs"
import { censusStylesheetText } from "../src/sources/styles.mjs"
import { loadContract } from "../src/spec/contracts.mjs"

const UNREAD = "styles/selector-unread"
const GONE = "styles/declined-class-gone"

const ICON = {
  id: "icon",
  title: "Icon",
  sources: { code: { path: "icon.tsx", styles: "icon.css" } },
  props: {
    condition: { type: "enum", values: ["clear", "storm"], default: "clear" },
    label: { type: "string" },
  },
  anatomy: {
    root: { type: "container", codeClass: "icon", children: ["bolt"] },
    bolt: {
      type: "vector",
      presentIf: { prop: "condition", values: ["storm"] },
    },
  },
  styles: { root: { base: { color: { token: "color.ink" } } } },
}

const CSS = `.icon {
  color: var(--color-ink);
  .bolt { fill: currentColor; }
  .container { fill: currentColor; }
}
`

function withContract(changes) {
  return { ...structuredClone(ICON), ...changes }
}

// ICON with the gated bolt bound to a color of its own as well as the root.
function inkedBolt() {
  return withContract({
    styles: {
      root: { base: { color: { token: "color.ink" } } },
      bolt: { base: { color: { token: "color.ink" } } },
    },
  })
}

function check(css, contracts, hooks) {
  const census = {
    files: [{ file: "icon.css", selectors: censusStylesheetText(css) }],
  }
  const list = contracts.map(contract => ({
    id: contract.id,
    file: `${contract.id}.contract.json`,
    contract,
  }))
  return runStylesCheck(list, census, {}, hooks)
}

const about = (findings, ruleId) =>
  findings
    .filter(finding => finding.ruleId === ruleId)
    .map(finding => finding.data.class ?? finding.data.selector)

describe("#326 a class a contract leaves out on purpose", () => {
  it("#326 with neither declared, the class is reported as before", () => {
    expect(about(check(CSS, [ICON]), UNREAD)).toEqual([".container"])
  })

  it("#326 a declined class is not reported, and is handed on as a decision", () => {
    const declined = []
    const contract = withContract({
      declinedClasses: { container: "on up to two wrappers, none always" },
    })
    const findings = check(CSS, [contract], {
      onDeclined: finding => declined.push(finding),
    })
    expect(about(findings, UNREAD)).toEqual([])
    expect(about(findings, GONE)).toEqual([])
    expect(declined).toEqual([
      expect.objectContaining({
        ruleId: UNREAD,
        data: expect.objectContaining({ class: ".container" }),
        decision: expect.objectContaining({
          kind: "waived",
          reason: "on up to two wrappers, none always",
          exemption: "declinedClasses",
        }),
      }),
    ])
  })

  it("#326 a class any contract sharing the stylesheet declines is not reported", () => {
    const other = {
      id: "badge",
      title: "Badge",
      sources: { code: { path: "badge.tsx", styles: "icon.css" } },
      props: {},
      anatomy: { root: { type: "container", codeClass: "badge" } },
      declinedClasses: { container: "laid out by the page" },
    }
    const css = `${CSS}.badge { color: var(--color-ink); }\n`
    expect(about(check(css, [ICON, other]), UNREAD)).toEqual([])
  })

  it("#326 a gone class is reported for each contract that names it", () => {
    const shared = contract => ({
      ...contract,
      sources: { code: { path: `${contract.id}.tsx`, styles: "icon.css" } },
      declinedClasses: { gone: "old" },
    })
    const other = shared({
      id: "badge",
      title: "Badge",
      props: {},
      anatomy: { root: { type: "container", codeClass: "badge" } },
    })
    const css = `${CSS}.badge { color: var(--color-ink); }\n`
    const findings = check(css, [shared(ICON), other])
    expect(findings.filter(f => f.ruleId === GONE).map(f => f.entity)).toEqual([
      "badge",
      "icon",
    ])
  })

  it("#326 a declined class the stylesheet no longer has is reported", () => {
    const contract = withContract({
      declinedClasses: { container: "laid out by the page", gone: "old" },
    })
    const findings = check(CSS, [contract])
    expect(about(findings, GONE)).toEqual([".gone"])
    const [finding] = findings.filter(f => f.ruleId === GONE)
    expect(finding.entity).toBe("icon")
    expect(finding.message).toContain('"gone"')
  })

  it("#326 a selector with no class does not trip the gone check", () => {
    const contract = withContract({ declinedClasses: { container: "why" } })
    const css = `${CSS}svg { color: var(--color-ink); }\n`
    expect(about(check(css, [contract]), GONE)).toEqual([])
  })

  it("#326 the gone check still runs while the root cannot be located", () => {
    const contract = withContract({
      anatomy: { root: { type: "container", codeClass: "missing" } },
      declinedClasses: { gone: "old" },
    })
    const findings = check(CSS, [contract])
    expect(about(findings, UNREAD)).toEqual([])
    expect(about(findings, GONE)).toEqual([".gone"])
  })

  it("#326 the gone check stays quiet beside a selector a preprocessor writes out", () => {
    const contract = withContract({ declinedClasses: { gone: "old" } })
    const css = `${CSS}.icon-#{$size} { color: var(--color-ink); }\n`
    expect(about(check(css, [contract]), GONE)).toEqual([])
  })
})

describe("#326 a part drawn for some values of a prop", () => {
  it("#326 the class of a value-gated node is not reported as unread", () => {
    expect(about(check(CSS, [ICON]), UNREAD)).not.toContain(".bolt")
  })

  it("#326 a value-gated node is found under the root's modifier for its value", () => {
    const contract = inkedBolt()
    const css = `.icon {
  color: var(--color-ink);
  &.storm .bolt { color: var(--color-ink); }
}
.legend .bolt { color: var(--color-ink); }
`
    let compared = 0
    const findings = check(css, [contract], {
      onCompared: () => (compared += 1),
    })
    expect(findings.map(f => f.ruleId)).not.toContain("styles/element-unmapped")
    expect(compared).toBe(2)
    // The same stylesheet, with the node gated by a prop name only: no value
    // to look under, and `.bolt` is in two places, so it is unmapped.
    const byName = withContract({
      anatomy: {
        ...contract.anatomy,
        bolt: { type: "vector", presentIf: "label" },
      },
      styles: contract.styles,
    })
    expect(check(css, [byName]).map(f => f.ruleId)).toContain(
      "styles/element-unmapped",
    )
  })

  it("#326 a value-gated node's own rule is any plain path under the root", () => {
    // The gate only adds where to look: with a rule of its own, the node is
    // located as if it had none, and the modifier's rule is never its base.
    const ungated = withContract({
      anatomy: { ...ICON.anatomy, bolt: { type: "vector" } },
      styles: inkedBolt().styles,
    })
    const own = [
      ".icon .bolt",
      ".icon > .bolt",
      ".icon .frame .bolt",
      ".icon > .frame > .bolt",
    ]
    for (const selector of own) {
      const css = `.icon { color: var(--color-ink); }
${selector} { color: var(--color-ink); }
.icon.storm .bolt { opacity: 0.5; }
`
      const ruleIds = contract => check(css, [contract]).map(f => f.ruleId)
      expect(ruleIds(inkedBolt())).not.toContain("styles/binding-missing")
      expect(ruleIds(inkedBolt())).toEqual(ruleIds(ungated))
    }
  })

  it("#326 a value-gated node stays unmapped where its value has no modifier", () => {
    const contract = inkedBolt()
    const css = `.icon { color: var(--color-ink); }
.legend .bolt { color: var(--color-ink); }
.key .bolt { color: var(--color-ink); }
`
    expect(check(css, [contract]).map(f => f.ruleId)).toContain(
      "styles/element-unmapped",
    )
    // A contract read with no props at all is not a crash.
    const { props: _props, ...bare } = contract
    expect(check(css, [bare]).map(f => f.ruleId)).toContain(
      "styles/element-unmapped",
    )
  })

  it("#326 a value-gated node with two places of its own stays unmapped", () => {
    const contract = withContract({
      anatomy: {
        root: { type: "container", codeClass: "icon", children: ["boltIcon"] },
        boltIcon: {
          type: "vector",
          presentIf: { prop: "condition", values: ["storm"] },
        },
      },
      styles: {
        root: { base: { color: { token: "color.ink" } } },
        boltIcon: { base: { color: { token: "color.ink" } } },
      },
    })
    const css = `.icon { color: var(--color-ink); }
.boltIcon { color: var(--color-ink); }
.bolt-icon { color: var(--color-ink); }
.icon.storm .boltIcon { color: var(--color-ink); }
`
    expect(check(css, [contract]).map(f => f.ruleId)).toContain(
      "styles/element-unmapped",
    )
  })

  it("#326 the anatomy check never reports a value-gated node missing", () => {
    const root = makeTempRoot("dd-declined-anatomy-")
    try {
      const file = join(root, "icon.tsx")
      writeUnder(
        root,
        "icon.tsx",
        'import s from "./icon.css"\nexport function Icon() { return <svg className={s.icon} /> }\n',
      )
      const result = extractJsxComponent(file, { label: "icon.tsx" })
      expect(result.ok).toBe(true)
      const run = anatomy =>
        runAnatomyCheck(
          [
            {
              id: "icon",
              file: "icon.contract.json",
              contract: withContract({ anatomy }),
            },
          ],
          { components: [result.component] },
          {},
        ).map(f => f.ruleId)
      const gated = {
        root: { type: "container", element: "svg", children: ["bolt"] },
        bolt: {
          type: "vector",
          presentIf: { prop: "condition", values: ["storm"] },
        },
      }
      expect(run(gated)).not.toContain("anatomy/node-missing")
      expect(run({ ...gated, bolt: { type: "vector" } })).toContain(
        "anatomy/node-missing",
      )
    } finally {
      removeTempRoot(root)
    }
  })
})

describe("#326 the loader reads both", () => {
  let root
  beforeEach(() => {
    root = makeTempRoot("dd-declined-load-")
  })
  afterEach(() => removeTempRoot(root))

  const load = contract => {
    writeJsonUnder(root, "icon.contract.json", {
      schemaVersion: 1,
      ...contract,
    })
    return loadContract(join(root, "icon.contract.json"))
  }
  const codes = result => result.diagnostics.map(d => d.code)

  it("#326 accepts a value-gated node and a declined class with a reason", () => {
    const result = load(withContract({ declinedClasses: { container: "why" } }))
    expect(codes(result)).toEqual([])
    expect(result.ok).toBe(true)
  })

  it("#326 rejects a value the prop does not take", () => {
    const contract = withContract({})
    contract.anatomy.bolt.presentIf.values = ["storm", "hail"]
    const result = load(contract)
    expect(result.ok).toBe(false)
    const [diagnostic] = result.diagnostics
    expect(diagnostic.code).toBe("invalid-present-if-value")
    expect(diagnostic.path).toBe("anatomy.bolt.presentIf.values[1]")
    expect(diagnostic.message).toContain('"hail"')
  })

  it("#326 rejects values on a prop that is neither enum nor boolean", () => {
    const contract = withContract({})
    contract.anatomy.bolt.presentIf = { prop: "label", values: ["x"] }
    expect(codes(load(contract))).toEqual(["invalid-present-if-value"])
  })

  it("#326 takes true and false for a boolean prop", () => {
    const contract = withContract({})
    contract.props.lit = { type: "boolean", default: false }
    contract.anatomy.bolt.presentIf = { prop: "lit", values: [true] }
    expect(codes(load(contract))).toEqual([])
  })

  it("#326 rejects an undeclared prop in the object form", () => {
    const contract = withContract({})
    contract.anatomy.bolt.presentIf = { prop: "ghost", values: ["x"] }
    expect(codes(load(contract))).toEqual(["unknown-present-if-prop"])
  })

  it("#326 rejects a declined class whose name starts with an underscore", () => {
    const result = load(withContract({ declinedClasses: { _internal: "why" } }))
    expect(result.ok).toBe(false)
  })

  it("#326 rejects a declined class with no reason", () => {
    const result = load(withContract({ declinedClasses: { container: "" } }))
    expect(result.ok).toBe(false)
  })
})

describe("#326 the audit lists a declined class under its decisions", () => {
  let root
  afterEach(() => {
    if (root) removeTempRoot(root)
    root = undefined
  })

  it("#326 audit --json moves the class from findings to decided", async () => {
    root = makeTempRoot("dd-declined-audit-", {
      "design-delta.json": {
        paths: { contractsDir: "components", tokensFile: "tokens.json" },
      },
      "tokens.json": {
        color: { $type: "color", ink: { $value: "#111111" } },
      },
      "components/icon.tsx":
        'import s from "./icon.css"\nexport function Icon() { return <svg className={s.icon} /> }\n',
      "components/icon.css": `.icon {\n  color: var(--color-ink);\n}\n.container { color: var(--color-ink); }\n`,
      "components/icon.contract.json": {
        schemaVersion: 1,
        id: "icon",
        title: "Icon",
        sources: {
          code: { path: "components/icon.tsx", styles: "components/icon.css" },
        },
        props: {},
        anatomy: {
          root: { type: "container", element: "svg", codeClass: "icon" },
        },
        styles: { root: { base: { color: { token: "color.ink" } } } },
        declinedClasses: { container: "laid out by the page" },
      },
    })
    const { stdout } = await runMain([
      "audit",
      "--json",
      "--quiet",
      "--config",
      `${root}/design-delta.json`,
    ])
    const report = JSON.parse(stdout)
    expect(report.findings.filter(f => f.ruleId === UNREAD)).toEqual([])
    expect(report.decided).toEqual([
      expect.objectContaining({
        ruleId: UNREAD,
        entity: "icon",
        decision: expect.objectContaining({ reason: "laid out by the page" }),
      }),
    ])
    expect(report.counts.exempted).toBe(1)
  })
})
