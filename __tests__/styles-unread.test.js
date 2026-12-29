/**
 * styles-unread.test.js — issue #295: a rule in a contracted component's
 * stylesheet that no contract can name is reported as unread, never passed
 * over in silence: a state no contract state can bind (`:focus-within`),
 * and a class no element or variant maps to.
 */

import { runMain } from "./helpers/cli-capture.mjs"
import { makeTempRoot, removeTempRoot } from "./helpers/temp-dir.mjs"
import { runStylesCheck } from "../src/modules/styles.mjs"
import { censusStylesheetText } from "../src/sources/styles.mjs"

const RULE = "styles/selector-unread"
const subject = finding => finding.data.class ?? finding.data.selector

const BUTTON = {
  id: "button",
  title: "Button",
  sources: { code: { path: "button.tsx", styles: "button.css" } },
  props: {
    size: { type: "enum", values: ["sm", "lg"], default: "sm" },
    block: { type: "boolean", default: false },
    state: {
      type: "enum",
      values: ["default", "hover", "active"],
      code: "none",
    },
  },
  anatomy: {
    root: { type: "container", codeClass: "button" },
    label: { type: "text" },
    iconLeft: { type: "container" },
  },
  styles: {
    root: {
      base: { color: { token: "color.ink" } },
      variants: [{ when: { state: "hover" }, color: { token: "color.ink" } }],
    },
  },
}

const BASE_CSS = `.button {
  color: var(--color-ink);
  &:hover { color: var(--color-ink); }
  &:active { color: var(--color-ink); }
  &:focus-visible { color: var(--color-ink); }
  &.sm { color: var(--color-ink); }
  &.sizeLg { color: var(--color-ink); }
  &.isBlock { color: var(--color-ink); }
  &[data-size="lg"] { color: var(--color-ink); }
  &:first-child { color: var(--color-ink); }
  &::before { color: var(--color-ink); }
  &:not(.ghost) { color: var(--color-ink); }
  :global(.dark) & { color: var(--color-ink); }
  .label { color: var(--color-ink); }
  .icon-left { color: var(--color-ink); }
}
`

function unread(css, { contract = BUTTON, config = {}, more = [] } = {}) {
  const contracts = [
    { id: contract.id, file: `${contract.id}.contract.json`, contract },
    ...more,
  ]
  const census = {
    files: [{ file: "button.css", selectors: censusStylesheetText(css) }],
  }
  return runStylesCheck(contracts, census, config).filter(
    finding => finding.ruleId === RULE,
  )
}

describe("#295 a state no contract can bind is reported as unread", () => {
  it("#295 names the :focus-within selector, as a coverage note", () => {
    const findings = unread(
      `${BASE_CSS}.button:focus-within { background: var(--other); }\n`,
    )
    expect(findings).toEqual([
      expect.objectContaining({
        ruleId: RULE,
        severity: "review",
        side: "code",
        entity: "button",
        message: expect.stringContaining('".button:focus-within"'),
        data: expect.objectContaining({
          file: "button.css",
          selector: ".button:focus-within",
          states: ["focus-within"],
        }),
      }),
    ])
    expect(findings[0].message).toContain(":focus-within")
  })

  it("#295 stays silent on the states a contract can bind, and on structure", () => {
    expect(unread(BASE_CSS)).toEqual([])
  })

  it("#295 reads a state nested under a child or a modifier too", () => {
    const findings = unread(
      `${BASE_CSS}.button .label:invalid { color: var(--x); }\n.button.sm:focus-within { color: var(--x); }\n`,
    )
    expect(findings.map(f => f.data.selector)).toEqual([
      ".button .label:invalid",
      ".button.sm:focus-within",
    ])
  })
})

describe("#295 a class no contract maps to is reported as unread", () => {
  it("#295 names the class once, with every selector it is in", () => {
    const findings = unread(
      `${BASE_CSS}.other { background: var(--other); }\n.other:hover { background: var(--other); }\n`,
    )
    expect(findings).toEqual([
      expect.objectContaining({
        ruleId: RULE,
        severity: "review",
        entity: "button",
        message: expect.stringContaining('".other"'),
        data: expect.objectContaining({
          file: "button.css",
          class: ".other",
          selectors: [".other", ".other:hover"],
        }),
      }),
    ])
  })

  it("#295 a nested class no element or variant names is reported", () => {
    const findings = unread(
      `${BASE_CSS}.button .badge { color: var(--x); }\n.button.xl { color: var(--x); }\n`,
    )
    expect(findings.map(f => f.data.class)).toEqual([".badge", ".xl"])
  })

  it("#295 a class reported unread does not also report its states", () => {
    const findings = unread(
      `${BASE_CSS}.other:focus-within { color: var(--x); }\n`,
    )
    expect(findings.map(f => subject(f))).toEqual([".other"])
  })

  it("#295 reports no class when the root cannot be located", () => {
    const contract = {
      ...BUTTON,
      anatomy: { ...BUTTON.anatomy, root: { type: "container" } },
    }
    const findings = unread(
      ".button { color: var(--x); }\n.other { color: var(--x); }\n.button:focus-within { color: var(--x); }\n",
      { contract },
    )
    expect(findings.map(f => subject(f))).toEqual([".button:focus-within"])
  })

  it("#295 a class another contract naming the stylesheet maps to is read", () => {
    const chip = {
      id: "chip",
      title: "Chip",
      sources: { code: { path: "chip.tsx", styles: "button.css" } },
      props: {},
      anatomy: { root: { type: "container", codeClass: "chip" } },
    }
    const findings = unread(
      `${BASE_CSS}.chip { color: var(--x); }\n.chip:focus-within { color: var(--x); }\n.stray { color: var(--x); }\n`,
      { more: [{ id: "chip", file: "chip.contract.json", contract: chip }] },
    )
    expect(findings.map(f => [f.entity, subject(f)])).toEqual([
      ["button.css", ".stray"],
      ["chip", ".chip:focus-within"],
    ])
  })
})

describe("#295 a class the check reads is never reported", () => {
  it("#295 a variant a style variant's when names, on any prop type, is read", () => {
    const contract = {
      ...BUTTON,
      props: {
        level: { type: "number" },
        tone: { type: "string" },
        open: { type: "boolean" },
      },
      styles: {
        root: {
          base: {},
          variants: [
            { when: { level: 2 }, color: { token: "color.ink" } },
            { when: { tone: "danger" }, color: { token: "color.ink" } },
            { when: { open: false }, color: { token: "color.ink" } },
          ],
        },
      },
    }
    const css = `.button { color: var(--x); &.level2 { color: var(--x); } &.danger { color: var(--x); } &.openFalse { color: var(--x); } &.open { color: var(--x); } }\n`
    expect(unread(css, { contract })).toEqual([])
  })

  it("#295 a contract with no props or styles still names its elements", () => {
    const contract = {
      id: "tag",
      title: "Tag",
      sources: { code: { path: "tag.tsx", styles: "button.css" } },
      anatomy: { root: { type: "container", codeClass: "tag" } },
    }
    expect(
      unread(".tag { color: var(--x); }\n.tag .x { color: var(--x); }\n", {
        contract,
      }).map(f => f.data.class),
    ).toEqual([".x"])
  })

  it("#295 a class after a bare :global is not the component's", () => {
    expect(
      unread(
        `${BASE_CSS}:global .dark .button { color: var(--x); }\n:global .dark :local .stray { color: var(--x); }\n`,
      ).map(f => f.data.class),
    ).toEqual([".stray"])
  })

  it("#295 a selector a preprocessor writes out is not read", () => {
    expect(
      unread(`${BASE_CSS}.button-#{$size} { color: var(--x); }\n`),
    ).toEqual([])
  })
})

describe("#295 each selector is read once, whatever it repeats or wraps", () => {
  it("#295 a class or state a selector repeats is listed once", () => {
    const findings = unread(
      `${BASE_CSS}.button { .item + .item { color: var(--x); } }\n.button:focus-within .label:focus-within { color: var(--x); }\n`,
    )
    expect(findings.map(f => [subject(f), f.message])).toEqual([
      [
        ".button:focus-within .label:focus-within",
        expect.stringContaining('state ":focus-within", which'),
      ],
      [".item", expect.stringContaining('(".button .item + .item"), which')],
    ])
    expect(findings[1].data.selectors).toEqual([".button .item + .item"])
    expect(findings[0].data.states).toEqual(["focus-within"])
  })

  it("#295 a class two contracts' selectors share is filed against the stylesheet", () => {
    const chip = {
      id: "chip",
      title: "Chip",
      sources: { code: { path: "chip.tsx", styles: "button.css" } },
      props: {},
      anatomy: { root: { type: "container", codeClass: "chip" } },
    }
    const more = [{ id: "chip", file: "chip.contract.json", contract: chip }]
    const shared = unread(
      `${BASE_CSS}.chip { color: var(--x); }\n.button .stray { color: var(--x); }\n.chip .stray { color: var(--x); }\n`,
      { more },
    )
    expect(shared.map(f => [f.entity, subject(f)])).toEqual([
      ["button.css", ".stray"],
    ])
    const one = unread(
      `${BASE_CSS}.chip { color: var(--x); }\n.chip .stray { color: var(--x); }\n.chip > .stray { color: var(--x); }\n`,
      { more },
    )
    expect(one.map(f => [f.entity, subject(f)])).toEqual([["chip", ".stray"]])
  })

  it("#295 a class inside :local() is the selector's own", () => {
    const findings = unread(
      `${BASE_CSS}.button :local(.zzz) { color: var(--x); }\n:global .dark :local(.yyy) .ignored { color: var(--x); }\n.button :local(.label) { color: var(--x); }\n`,
    )
    expect(findings.map(f => subject(f))).toEqual([".zzz", ".yyy"])
  })

  it("#295 a vendor-prefixed or uppercase state is read", () => {
    const findings = unread(
      `${BASE_CSS}.button:-webkit-autofill { color: var(--x); }\n.button:-moz-focusring { color: var(--x); }\n.button:FOCUS-WITHIN { color: var(--x); }\n.button:HOVER { color: var(--x); }\n`,
    )
    expect(findings.map(f => [subject(f), f.data.states])).toEqual([
      [".button:-moz-focusring", ["-moz-focusring"]],
      [".button:-webkit-autofill", ["-webkit-autofill"]],
      [".button:FOCUS-WITHIN", ["focus-within"]],
    ])
  })
})

describe("#295 a project can raise the severity", () => {
  it("#295 takes the severity design-delta.json gives it", () => {
    const findings = unread(`${BASE_CSS}.other { color: var(--x); }\n`, {
      config: { rules: { [RULE]: "error" } },
    })
    expect(findings.map(f => f.severity)).toEqual(["error"])
  })

  it("#295 is off when a project turns it off", () => {
    expect(
      unread(`${BASE_CSS}.other { color: var(--x); }\n`, {
        config: { rules: { [RULE]: "off" } },
      }),
    ).toEqual([])
  })
})

describe("#295 the audit reports it", () => {
  let root
  afterEach(() => {
    if (root) removeTempRoot(root)
    root = undefined
  })

  it("#295 audit --json names the state and the class the issue adds", async () => {
    root = makeTempRoot("dd-selector-unread-", {
      "design-delta.json": {
        paths: { contractsDir: "components", tokensFile: "tokens.json" },
        rules: { [RULE]: "warn" },
      },
      "tokens.json": {
        color: { $type: "color", ink: { $value: "#111111" } },
      },
      "components/button.tsx":
        'import s from "./button.css"\nexport function Button() { return <button className={s.button} /> }\n',
      "components/button.css": `.button {\n  color: var(--color-ink);\n  &:focus-within { color: var(--color-ink); }\n}\n.other { color: var(--color-ink); }\n`,
      "components/button.contract.json": {
        schemaVersion: 1,
        id: "button",
        title: "Button",
        sources: {
          code: {
            path: "components/button.tsx",
            styles: "components/button.css",
          },
        },
        props: {},
        anatomy: {
          root: { type: "container", element: "button", codeClass: "button" },
        },
        styles: { root: { base: { color: { token: "color.ink" } } } },
      },
    })
    const { stdout } = await runMain([
      "audit",
      "--json",
      "--quiet",
      "--config",
      `${root}/design-delta.json`,
    ])
    const findings = JSON.parse(stdout).findings.filter(f => f.ruleId === RULE)
    expect(findings.map(f => [f.severity, subject(f)])).toEqual([
      ["warn", ".button:focus-within"],
      ["warn", ".other"],
    ])
  })
})
