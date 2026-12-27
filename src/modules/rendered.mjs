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
 * What a contract declares has to hold in dark mode too, so the page is judged
 * against all of it there as well. On hover, on focus, pressed, checked and
 * disabled it is judged against the variants declared for that state
 * (`when: { "state": "hover" }`), and any other style that changes is reported
 * only when it changes to a hardcoded value: the contract said nothing about it.
 *
 * Pure: contracts, config and snapshot in, findings out.
 */

import { resolveConfig } from "../core/config.mjs"
import { sortFindings } from "../core/findings.mjs"
import { createEmitter, createRegistry } from "../core/rules.mjs"
import {
  PROPERTY_DEFS,
  pseudoClassesOf,
  resolveContractFinest,
} from "./styles.mjs"
import { candidateVarName } from "./tokens.mjs"

const SUBJECT_KEYS = ["element", "property", "state"]

export const RULES = [
  {
    id: "styles/rendered-raw-value",
    surface: "styles",
    defaultSeverity: "warn",
    description:
      "On the rendered page, a style the contract binds to a token is a hardcoded value: changing any of the page's custom properties, the token's included, does not move it. A style a breakpoint changes is judged by the page at a phone's width. Read at rest, and in dark mode when `rendered.dark` is set. Needs `rendered` in the config and a run of `design-delta observe`.",
  },
  {
    id: "styles/rendered-token-mismatch",
    surface: "styles",
    defaultSeverity: "warn",
    description:
      "On the rendered page, a style follows other custom properties than the token the contract declares for it. Read at rest, and in dark mode when `rendered.dark` is set.",
  },
  {
    id: "styles/rendered-undeclared-value",
    surface: "styles",
    defaultSeverity: "review",
    description:
      "On the rendered page, an element sets a hardcoded value for a style its contract does not declare, such as a height of 37px, or shows one only on hover, on keyboard focus, while pressed, checked or disabled, or in dark mode. A value typed into a media query for a style the contract does declare is reported here too. Zero, `auto`, `none`, percentages, transparent colors, borders that are not drawn, and anything inherited or given by the browser are left out. The page gives lengths in pixels, so `100vh` reads as the pixels it came to.",
  },
  {
    id: "styles/rendered-unchecked",
    surface: "styles",
    defaultSeverity: "review",
    description:
      "A component or a declared style named in the config's `rendered` block was not judged, and the message says why: the page or the element could not be read, the code, a file it imports, a stylesheet or the config changed since the last `design-delta observe`, no element can be in the state the style is declared for, the page has no custom property for the token, or the config gives no selector for the element.",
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
  "outline.width": only("outline-width"),
  "outline.color": only("outline-color"),
  boxShadow: only("box-shadow"),
  background: only("background-color"),
  color: only("color"),
  maxWidth: only("max-width"),
  font: () => FONT,
  fontFamily: only("font-family"),
  fontSize: only("font-size"),
  fontWeight: only("font-weight"),
  lineHeight: only("line-height"),
}

// Styles a contract may leave unnamed; a hardcoded one is still worth seeing.
// An outline's color is reported under the name it had before a contract
// could bind one (issue #294), and its width, which draws nothing without a
// style, is not reported.
const UNDECLARABLE = {
  width: ["width"],
  minWidth: ["min-width"],
  height: ["height"],
  minHeight: ["min-height"],
  maxHeight: ["max-height"],
  outlineColor: ["outline-color"],
}

// The defs checked only where a contract names them: never reported as
// undeclared, since a contract that names none reads as it did (issue #294).
const DECLARED_ONLY = new Set(
  PROPERTY_DEFS.filter(({ declaredOnly }) => declaredOnly).map(
    ({ key }) => key,
  ),
)

// The properties an undeclared value is reported under, one spelling each.
const REPORTED = [
  ...PROPERTY_DEFS.filter(
    ({ key }) =>
      !DECLARED_ONLY.has(key) && !["border.width", "font"].includes(key),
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
const layersFor = ({ base, variants = [] }, props) => [
  base,
  ...variants.filter(({ when }) =>
    Object.keys(when).every(name => props[name] === when[name]),
  ),
]

function declaredLonghands(elementStyles, props) {
  const declared = new Map()
  for (const layer of layersFor(elementStyles, props))
    for (const { key, path, finestSlots, fallbacks } of BROAD_FIRST) {
      const raw = path.reduce((value, name) => value?.[name], layer)
      const finest = resolveContractFinest(raw, finestSlots, fallbacks)
      for (const slot of finestSlots)
        if (finest[slot])
          for (const longhand of LONGHANDS[key](slot))
            declared.set(longhand, { key, slot, value: finest[slot], layer })
    }
  return declared
}

// The props that stand for a state the browser puts an element in, with the
// value that names this one: `state: "hover"`, on a prop code does not have.
const stateProps = (props, interaction) =>
  Object.fromEntries(
    Object.entries(props ?? {})
      .filter(([, { code }]) => code === "none")
      .map(([name, { values = [] }]) => [
        name,
        values.find(value =>
          pseudoClassesOf(value).some(
            pseudo =>
              pseudo.replace("-visible", "") ===
              INTERACTIONS[interaction].pseudo,
          ),
        ),
      ])
      .filter(([, value]) => value !== undefined),
  )

// What the contract declares for one interaction and not at rest.
function declaredOn(interaction, elementStyles, contract, props) {
  const held = { ...props, ...stateProps(contract.props, interaction) }
  const atRest = layersFor(elementStyles, props)
  return new Map(
    [...declaredLonghands(elementStyles, held)].filter(
      ([, { layer }]) => !atRest.includes(layer),
    ),
  )
}

const defaultsOf = props =>
  Object.fromEntries(
    Object.entries(props ?? {}).map(([name, prop]) => [name, prop.default]),
  )

const unique = values => [...new Set(values)]

// A shadow is a list, and utility classes fill it with layers nobody sees.
const UNSEEN_LAYER = /rgba\(.*, 0\)|\/ 0\)|(?: 0px){4}(?: inset)?$/

// A value as a stylesheet would write it: without the shadows that draw
// nothing, and a pill's `calc(infinity * 1px)` as it was typed, where a browser
// gives back the largest length it holds, 3.35544e+07px.
const written = ({ property, value }) =>
  property === "box-shadow"
    ? value
        .split(/, (?![^(]*\))/)
        .filter(layer => !UNSEEN_LAYER.test(layer))
        .join(", ") || "none"
    : value.replace(/\b[\d.]+e\+\d+px/g, "calc(infinity * 1px)")

const shown = styles => unique(styles.map(written)).join(" ")

// The style that carries a longhand: a background with no color of its own is
// the gradient that paints it.
function carrier(styles, longhand) {
  const style = styles.get(longhand)
  const image = styles.get("background-image")
  return longhand === "background-color" &&
    NO_DECISION.test(style?.value) &&
    image &&
    image.value !== "none"
    ? image
    : style
}

// Each state an element can be put in, besides at rest: how a sentence ends,
// the pseudo-class a contract's variant stands for, and why no element was in it.
const INTERACTIONS = {
  hover: {
    ends: " on hover",
    pseudo: "hover",
    unreached: "no pointer reaches an element the config names",
  },
  focus: {
    ends: " on keyboard focus",
    pseudo: "focus",
    unreached: "no element the config names can take focus",
  },
  pressed: {
    ends: " while pressed",
    pseudo: "active",
    unreached: "no pointer reaches an element the config names",
  },
  checked: {
    ends: " while checked",
    pseudo: "checked",
    unreached: "no element the config names can be checked",
  },
  disabled: {
    ends: " while disabled",
    pseudo: "disabled",
    unreached: "no element the config names can be disabled",
  },
}

// The end of "a hardcoded red …", for the state it was read in.
const inState = state => {
  if (!state) return ""
  if (state === "dark") return " in dark mode"
  const { ends } = INTERACTIONS[state.replace("dark ", "")]
  return state.startsWith("dark ") ? `${ends} in dark mode` : ends
}

const UNASKED = "an earlier version read the page — run `design-delta observe`"

// Why a line's longhands are missing: the page drew none of it. A drawn
// outline whose width is missing was read before its width was (issue #294).
const undrawn = (key, seen) => {
  if (key.startsWith("border")) return "no border is drawn"
  if (key.startsWith("outline") && !seen.has("outline-color"))
    return "no outline is drawn"
}

/**
 * Judge one declared slot against the longhands that carry it. Every one has
 * to follow the token, except under `font`: a token there may hold only some
 * of its parts.
 *
 * @param {string} key the contract property
 * @param {string} cssVar the token's custom property
 * @param {Map<string, object>} seen every style the element showed
 * @param {string[]} longhands the ones that carry this slot
 * @param {string[]} variables the page's custom properties
 * @returns {Array<{outcome: "bound"|"raw"|"mismatch"|"unchecked", detail?: string}>}
 */
function judgeSlot(key, cssVar, seen, longhands, variables) {
  const observed = longhands
    .map(longhand => carrier(seen, longhand))
    .filter(Boolean)
  if (observed.length === 0)
    return [
      {
        outcome: "unchecked",
        detail: undrawn(key, seen) ?? UNASKED,
      },
    ]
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

const isFixed = style =>
  style?.set && style.follows.length === 0 && !NO_DECISION.test(written(style))

const isBound = ({ outcome }) => outcome === "bound"

// Judge what one element shows against the styles declared for it, and count
// the ones the page answered. `news` is false for what an earlier state
// already said. `narrow` holds what the element shows at a phone's width: a
// contract names the value a stylesheet starts from, which a breakpoint can
// change on a wide page, so a style that follows its token there is bound.
// `widened` notes each of those, with what the wide page showed.
function judgeDeclared(
  { emit, news, id, cssVarPrefix, state, widened },
  { name, styles, declared, narrow },
  variables,
) {
  const entity = `${id}.${name}`
  const ending = inState(state)
  let judged = 0
  const judge = (key, slot, cssVar, longhands) => {
    const wide = judgeSlot(key, cssVar, styles, longhands, variables)
    if (!narrow || wide.every(isBound)) return wide
    const at = [name, key, slot].join("\n")
    const said = JSON.stringify(wide)
    // In dark mode, only what the light page showed as well is the breakpoint's.
    const isWidened = state
      ? widened.get(at)?.said === said
      : judgeSlot(key, cssVar, narrow, longhands, variables).every(isBound)
    if (!isWidened) return wide
    if (!state) widened.set(at, { said, name, key, longhands })
    return [{ outcome: "bound" }]
  }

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
      for (const { outcome, detail } of judge(key, slot, cssVar, longhands)) {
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
      // One hardcoded value shows in both themes, and is one thing to fix; a
      // binding that holds in both is one binding, counted once like it.
      if (!news(name, key, outcome, token, ...slots)) continue
      if (outcome !== "unchecked") judged += 1
      if (outcome === "bound") continue
      const note = finestSlots.length > 1 ? ` [${slots.join(", ")}]` : ""
      const subject = `"${name}" declares the token "${token}" for "${key}"${note}`
      const data = { element: name, property: key, slots, token, state }
      if (outcome === "raw")
        emit("styles/rendered-raw-value", {
          entity,
          message: `${subject}, but the page shows a hardcoded ${detail}${ending}: no custom property moves it`,
          data: { ...data, value: detail },
        })
      else if (outcome === "mismatch")
        emit("styles/rendered-token-mismatch", {
          entity,
          message: `${subject}, but on the page it follows ${detail}${ending}`,
          data: { ...data, follows: detail.split(", ") },
        })
      else
        emit("styles/rendered-unchecked", {
          entity,
          message: `${subject}, which was not checked on the page${ending}: ${detail}`,
          data: { ...data, reason: detail },
        })
    }
  }

  return judged
}

// Report each hardcoded value among an element's styles that no declared style
// covers. `why` ends the sentence, and `scope` tells the same value in light
// and in dark, which is one thing to fix, from another one.
function reportFixed(
  { emit, news, id, state },
  element,
  { scope, why, properties = REPORTED },
) {
  const { name, styles, declared } = element
  for (const [property, longhands] of properties) {
    const fixed = longhands
      .filter(longhand => !declared.has(longhand))
      .map(longhand => styles.get(longhand))
      .filter(isFixed)
    if (fixed.length === 0) continue
    const value = shown(fixed)
    if (!news(scope, name, property, value)) continue
    emit("styles/rendered-undeclared-value", {
      entity: `${id}.${name}`,
      message: `"${name}" shows a hardcoded ${value} for "${property}"${inState(state)}${why}`,
      data: { element: name, property, value, state },
    })
  }
}

const byProperty = styles =>
  new Map(styles.map(style => [style.property, style]))

// The page at rest with one state's changes laid over it.
const withChanges = (elements, changed) =>
  elements.map(({ name, styles }, i) => ({
    name,
    styles: [...byProperty([...styles, ...changed[i].styles]).values()],
  }))

// A state the page's own markup shows: a script may draw it another way, which
// setting the markup does not.
const IN_MARKUP = ["checked", "disabled"]

// Judge one component's page in every state it was read in.
function judgePage(context, contract, props, observation) {
  const { emit, news, id } = context
  // A reading from before pressed, checked and disabled asked for these two.
  const {
    variables,
    elements,
    narrow,
    states,
    interactions = ["hover", "focus"],
  } = observation
  const widened = new Map()
  const narrowed =
    narrow?.elements &&
    withChanges(elements, narrow.elements).map(({ styles }) =>
      byProperty(styles),
    )
  const stylesOf = name => contract.styles?.[name] ?? {}
  let judged = 0

  // Everything declared, at rest or in dark mode.
  const judgeWhole = (seen, state) => {
    for (const [i, { name, styles }] of seen.entries()) {
      const element = {
        name,
        styles: byProperty(styles),
        declared: declaredLonghands(stylesOf(name), props),
        narrow: narrowed?.[i],
      }
      judged += judgeDeclared(
        { ...context, state, widened },
        element,
        variables,
      )
      reportFixed({ ...context, state }, element, {
        scope: "",
        why: ", which the contract does not declare",
      })
    }
  }
  const declaredIn = (interaction, name) =>
    declaredOn(interaction, stylesOf(name), contract, props)
  // Styles declared for a state that the page gave no answer in.
  const uncheckedIn = (interaction, name, reason) => {
    if (declaredIn(interaction, name).size === 0) return
    if (!news("unchecked", name, interaction)) return
    emit("styles/rendered-unchecked", {
      entity: `${id}.${name}`,
      message: `"${name}" declares styles${inState(interaction)}, which were not checked on the page: ${reason}`,
      data: { element: name, reason, state: interaction },
    })
  }
  // What each interaction showed, by state, for pressed to compare with hover.
  const shownIn = new Map()
  // The longhands hover declares that answer for pressed: those where pressed
  // shows what hover showed. One pressed changes on its own is pressed's.
  const hoverAnswers = (state, i, name, here) => {
    const hover = shownIn.get(state.replace("pressed", "hover"))?.[i]
    return [...declaredIn("hover", name)].filter(([longhand]) => {
      const there = hover?.get(longhand)
      const now = here.get(longhand)
      return there && now && written(there) === written(now)
    })
  }
  // What is declared for the interaction, and what changed besides.
  const judgeInteraction = (seen, changed, state) => {
    const interaction = state.replace("dark ", "")
    seen.forEach(({ name, styles }, i) => {
      if (IN_MARKUP.includes(interaction) && changed[i].styles.length === 0) {
        uncheckedIn(interaction, name, "nothing on it changes in that state")
        return
      }
      const declared = declaredIn(interaction, name)
      const whole = { name, styles: byProperty(styles), declared }
      judged += judgeDeclared({ ...context, state }, whole, variables)
      // What is pressed is hovered too, and hover answers for its own styles
      // where pressed shows the same value.
      const pressed = interaction === "pressed"
      const here = byProperty(changed[i].styles)
      reportFixed(
        { ...context, state },
        {
          name,
          styles: here,
          declared: pressed
            ? new Map([...hoverAnswers(state, i, name, here), ...declared])
            : declared,
        },
        {
          scope: pressed ? "hover" : interaction,
          why: ": no custom property moves it",
        },
      )
    })
  }

  judgeWhole(elements)
  // A value typed into a media query is still typed in. It is judged as the
  // declared slot was, through the style that carries it, and wherever its
  // value comes from: the contract declares it.
  for (const { name, key, longhands } of widened.values()) {
    const styles = byProperty(
      elements.find(element => element.name === name).styles,
    )
    const wide = new Map(
      longhands.map(key => {
        const style = carrier(styles, key)
        return [key, style && { ...style, set: true }]
      }),
    )
    reportFixed(
      context,
      { name, styles: wide, declared: new Map() },
      {
        scope: "",
        why: " on a wide page, though a narrow one follows the declared token",
        // A def `REPORTED` leaves out is reported under its own name here:
        // the contract declares it (issue #294).
        ...(DECLARED_ONLY.has(key) ? { properties: [[key, longhands]] } : {}),
      },
    )
  }
  let base = elements
  for (const { state, reason, elements: changed } of states ?? []) {
    if (reason) {
      emit("styles/rendered-unchecked", {
        entity: id,
        message: `the rendered styles of "${id}"${inState(state)} were not checked: ${reason}`,
        data: { reason, state },
      })
      continue
    }
    const seen = withChanges(base, changed)
    if (state === "dark") {
      base = seen // the hover and focus after it were read in dark mode
      judgeWhole(seen, state)
    } else {
      judgeInteraction(seen, changed, state)
      shownIn.set(
        state,
        seen.map(({ styles }) => byProperty(styles)),
      )
    }
  }

  for (const [interaction, { unreached }] of Object.entries(INTERACTIONS))
    if (states && !states.some(({ state }) => state === interaction))
      for (const { name } of elements)
        uncheckedIn(
          interaction,
          name,
          interactions.includes(interaction) ? unreached : UNASKED,
        )
  return judged
}

/**
 * @param {Array<{id: string, contract: object}>} contracts
 * @param {Array<{id: string, reason?: string, variables?: string[], elements?: object[], narrow?: object, states?: object[], interactions?: string[]}>} observations
 *   one per component the config's `rendered` block names, in config order: a
 *   `reason` when it was not read, else what the page showed, at a phone's
 *   width too, and the states it was looked for in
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

  for (const observation of observations) {
    const { id, reason, elements } = observation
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
    const said = new Set()
    const news = (...subject) => said.size < said.add(subject.join("\n")).size
    const context = { emit, news, id, cssVarPrefix }
    judged.set(id, judgePage(context, contract, props, observation))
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
  }
  return { findings: sortFindings(findings), judged }
}
