/**
 * rendered.mjs — compare each contract's declared styles with what the
 * rendered page showed (ADR-007).
 *
 * The snapshot says, for each element, every style's value and the custom
 * properties that move it. A style that follows the declared token's custom
 * property is bound; one that nothing moves is a hardcoded value. "Nothing
 * moves it" and "the page does not have that token" are different facts, and
 * the second is never reported as the first.
 *
 * Pure: contracts, config and snapshot in, findings out.
 */

import { resolveConfig } from "../core/config.mjs"
import { sortFindings } from "../core/findings.mjs"
import { createEmitter, createRegistry } from "../core/rules.mjs"
import { PROPERTY_DEFS, resolveContractFinest } from "./styles.mjs"
import { candidateVarName } from "./tokens.mjs"

const SUBJECT_KEYS = ["element", "property"]

export const RULES = [
  {
    id: "styles/rendered-raw-value",
    surface: "styles",
    defaultSeverity: "warn",
    description:
      "On the rendered page, a style the contract binds to a token is a hardcoded value: changing any of the page's custom properties, the token's included, does not move it. Needs `rendered` in the config and a run of `design-delta observe`.",
  },
  {
    id: "styles/rendered-token-mismatch",
    surface: "styles",
    defaultSeverity: "warn",
    description:
      "On the rendered page, a style follows other custom properties than the token the contract declares for it.",
  },
  {
    id: "styles/rendered-undeclared-value",
    surface: "styles",
    defaultSeverity: "review",
    description:
      "On the rendered page, an element sets a hardcoded value for a style its contract does not declare, such as a height of 37px. Zero, `auto`, `none`, percentages, transparent colors, borders that are not drawn, and anything inherited or given by the browser are left out. The page gives lengths in pixels, so `100vh` reads as the pixels it came to.",
  },
  {
    id: "styles/rendered-unchecked",
    surface: "styles",
    defaultSeverity: "review",
    description:
      "A component or a declared style named in the config's `rendered` block was not judged, and the message says why: the page or the element could not be read, the code, a stylesheet or the config changed since the last `design-delta observe`, the page has no custom property for the token, or the config gives no selector for the element.",
  },
]

export const registry = createRegistry(RULES)

const EDGE_SIDES = {
  blockStart: "top",
  blockEnd: "bottom",
  inlineStart: "left",
  inlineEnd: "right",
}
const CORNERS = {
  startStart: "top-left",
  startEnd: "top-right",
  endStart: "bottom-left",
  endEnd: "bottom-right",
}
const SIDES = Object.values(EDGE_SIDES)

const only = property => () => [property]
const FONT = ["font-family", "font-size", "font-weight", "line-height"]

// Each contract property's slots, as the longhands the page is read in. The
// contract's logical edges are read left to right, top to bottom.
const LONGHANDS = {
  padding: slot => [`padding-${EDGE_SIDES[slot]}`],
  margin: slot => [`margin-${EDGE_SIDES[slot]}`],
  inset: slot => [EDGE_SIDES[slot]],
  borderWidth: slot => [`border-${EDGE_SIDES[slot]}-width`],
  borderRadius: slot => [`border-${CORNERS[slot]}-radius`],
  gap: slot => [`${slot}-gap`],
  "border.width": () => SIDES.map(side => `border-${side}-width`),
  "border.color": () => SIDES.map(side => `border-${side}-color`),
  background: only("background-color"),
  color: only("color"),
  maxWidth: only("max-width"),
  font: () => FONT,
  fontFamily: only("font-family"),
  fontSize: only("font-size"),
  fontWeight: only("font-weight"),
  lineHeight: only("line-height"),
}

// Styles no contract property names; a hardcoded one is still worth seeing.
const UNDECLARABLE = {
  width: ["width"],
  minWidth: ["min-width"],
  height: ["height"],
  minHeight: ["min-height"],
  maxHeight: ["max-height"],
}

// The properties an undeclared value is reported under, one spelling each.
const REPORTED = [
  ...PROPERTY_DEFS.filter(
    ({ key }) => !["border.width", "font"].includes(key),
  ).map(({ key, finestSlots }) => [key, finestSlots.flatMap(LONGHANDS[key])]),
  ...Object.entries(UNDECLARABLE),
]

// A value with no design decision in it: nothing, the browser's own sizing,
// a share of the parent, or a color nobody sees.
const NO_DECISION =
  /^(?:-?0(?:\.0+)?[a-z%]*|auto|none|normal|transparent|-?[\d.]+%|(?:min|max|fit)-content|rgba\(.*, 0\)|[a-z]+\(.*\/ 0\))$/

// `font`, `border.width` and `border.color` cover several longhands with one
// value, so within one layer a narrower property is read after them and wins.
const BROAD = ["border.width", "border.color", "font"]
const BROAD_FIRST = [
  ...PROPERTY_DEFS.filter(({ key }) => BROAD.includes(key)),
  ...PROPERTY_DEFS.filter(({ key }) => !BROAD.includes(key)),
]

// What the contract declares for each longhand, for the props the page
// renders: the base, then each variant that matches them, a later one winning
// longhand by longhand, whichever spelling either uses.
function declaredLonghands(elementStyles, props) {
  const layers = [
    elementStyles.base,
    ...(elementStyles.variants ?? []).filter(({ when }) =>
      Object.keys(when).every(name => props[name] === when[name]),
    ),
  ]
  const declared = new Map()
  for (const layer of layers)
    for (const { key, path, finestSlots, fallbacks } of BROAD_FIRST) {
      const raw = path.reduce((value, name) => value?.[name], layer)
      const finest = resolveContractFinest(raw, finestSlots, fallbacks)
      for (const slot of finestSlots)
        if (finest[slot])
          for (const longhand of LONGHANDS[key](slot))
            declared.set(longhand, { key, slot, value: finest[slot] })
    }
  return declared
}

const defaultsOf = props =>
  Object.fromEntries(
    Object.entries(props ?? {}).map(([name, prop]) => [name, prop.default]),
  )

const unique = values => [...new Set(values)]

// The values as a stylesheet would write them: a browser reads a pill's
// `calc(infinity * 1px)` back as the largest length it holds, 3.35544e+07px.
const shown = styles =>
  unique(
    styles.map(({ value }) =>
      value.replace(/\b[\d.]+e\+\d+px/g, "calc(infinity * 1px)"),
    ),
  ).join(" ")

/**
 * Judge one declared slot against the longhands that carry it. Every one has
 * to follow the token, except under `font`: a token there may hold only some
 * of its parts.
 *
 * @returns {Array<{outcome: "bound"|"raw"|"mismatch"|"unchecked", detail?: string}>}
 */
function judgeSlot(key, cssVar, observed, variables) {
  if (observed.length === 0)
    return [{ outcome: "unchecked", detail: "no border is drawn" }]
  const others = observed.filter(style => !style.follows.includes(cssVar))
  if (
    others.length === 0 ||
    (key === "font" && others.length < observed.length)
  )
    return [{ outcome: "bound" }]
  if (!variables.includes(cssVar))
    return [
      {
        outcome: "unchecked",
        detail: `the page has no custom property "${cssVar}"`,
      },
    ]
  // A side that follows another variable and a side that follows none are
  // two findings: neither hides the other.
  const followed = unique(others.flatMap(style => style.follows)).sort()
  const fixed = others.filter(style => style.follows.length === 0)
  return [
    ...(followed.length > 0
      ? [{ outcome: "mismatch", detail: followed.join(", ") }]
      : []),
    ...(fixed.length > 0
      ? [
          {
            outcome: "raw",
            detail: shown(fixed),
          },
        ]
      : []),
  ]
}

function judgeElement(
  { emit, id, props, cssVarPrefix },
  contract,
  { name, styles: observed },
  variables,
) {
  const styles = new Map(observed.map(style => [style.property, style]))
  const declared = declaredLonghands(contract.styles?.[name] ?? {}, props)
  const entity = `${id}.${name}`
  let judged = 0

  for (const { key, finestSlots } of PROPERTY_DEFS) {
    const outcomes = new Map()
    for (const slot of finestSlots) {
      const longhands = LONGHANDS[key](slot).filter(longhand => {
        const owner = declared.get(longhand)
        return owner?.key === key && owner.slot === slot
      })
      if (longhands.length === 0) continue
      const { value } = declared.get(longhands[0])
      if (value.kind === "raw") continue // sanctioned by the contract
      const cssVar = candidateVarName(value.tokenId, cssVarPrefix)
      if (!cssVar) continue // the id names no custom property, as in `styles`
      const judgements = judgeSlot(
        key,
        cssVar,
        longhands.map(longhand => styles.get(longhand)).filter(Boolean),
        variables,
      )
      for (const { outcome, detail } of judgements) {
        const line = `${outcome}\n${value.tokenId}\n${detail}`
        if (!outcomes.has(line))
          outcomes.set(line, {
            outcome,
            detail,
            token: value.tokenId,
            slots: [],
          })
        outcomes.get(line).slots.push(slot)
      }
    }

    for (const { outcome, detail, token, slots } of outcomes.values()) {
      if (outcome !== "unchecked") judged += 1
      if (outcome === "bound") continue
      const note = finestSlots.length > 1 ? ` [${slots.join(", ")}]` : ""
      const subject = `"${name}" declares the token "${token}" for "${key}"${note}`
      const data = { element: name, property: key, slots, token }
      if (outcome === "raw")
        emit("styles/rendered-raw-value", {
          entity,
          message: `${subject}, but the page shows a hardcoded ${detail}: no custom property moves it`,
          data: { ...data, value: detail },
        })
      else if (outcome === "mismatch")
        emit("styles/rendered-token-mismatch", {
          entity,
          message: `${subject}, but on the page it follows ${detail}`,
          data: { ...data, follows: detail.split(", ") },
        })
      else
        emit("styles/rendered-unchecked", {
          entity,
          message: `${subject}, which was not checked on the page: ${detail}`,
          data: { ...data, reason: detail },
        })
    }
  }

  for (const [property, longhands] of REPORTED) {
    const fixed = longhands
      .filter(longhand => !declared.has(longhand))
      .map(longhand => styles.get(longhand))
      .filter(
        style =>
          style?.set &&
          style.follows.length === 0 &&
          !NO_DECISION.test(style.value),
      )
    if (fixed.length === 0) continue
    const value = shown(fixed)
    emit("styles/rendered-undeclared-value", {
      entity,
      message: `"${name}" shows a hardcoded ${value} for "${property}", which the contract does not declare`,
      data: { element: name, property, value },
    })
  }
  return judged
}

/**
 * @param {Array<{id: string, contract: object}>} contracts
 * @param {Array<{id: string, reason?: string, variables?: string[], elements?: object[]}>} observations
 *   one per component the config's `rendered` block names, in config order: a
 *   `reason` when it was not read, else what the page showed
 * @param {object} config the project's (unresolved) config, with a `rendered` block
 * @returns {{findings: object[], judged: Map<string, number>}} `judged` counts
 *   the declared bindings the page answered, per contract id
 */
export function runRenderedCheck(contracts, observations, config) {
  const {
    rules: rulesConfig,
    conventions: { cssVarPrefix },
  } = resolveConfig(config)
  const findings = []
  const judged = new Map()
  const emit = createEmitter(findings, {
    rulesConfig,
    registry,
    subjectKeys: SUBJECT_KEYS,
    side: "code",
  })
  const byId = new Map(contracts.map(({ id, contract }) => [id, contract]))

  for (const { id, reason, variables, elements } of observations) {
    if (reason) {
      emit("styles/rendered-unchecked", {
        entity: id,
        message: `the rendered styles of "${id}" were not checked: ${reason}`,
        data: { reason },
      })
      continue
    }
    const contract = byId.get(id)
    const props = {
      ...defaultsOf(contract.props),
      ...config.rendered.components[id].props,
    }
    let count = 0
    for (const element of elements)
      count += judgeElement(
        { emit, id, props, cssVarPrefix },
        contract,
        element,
        variables,
      )
    for (const name of Object.keys(contract.styles ?? {}))
      if (
        !name.startsWith("_") && // a comment, as in `styles`
        !elements.some(element => element.name === name)
      )
        emit("styles/rendered-unchecked", {
          entity: `${id}.${name}`,
          message: `"${name}" declares styles, which were not checked on the page: the config gives no selector for it`,
          data: { element: name, reason: "no selector" },
        })
    judged.set(id, count)
  }
  return { findings: sortFindings(findings), judged }
}
