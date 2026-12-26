/**
 * probe.mjs — the one function that runs inside the page (ADR-007): it
 * changes each custom property above a component and reports which of the
 * component's computed styles move.
 *
 * SELF-CONTAINED: `browser.mjs` sends this function's text to the page, so it
 * may use nothing from this file but itself, and nothing from Node. It is one
 * synchronous step, so the page cannot render or animate halfway through, and
 * every inline style it sets is put back before it returns.
 */

/* global document -- the probe runs in the page */

/**
 * @param {Record<string, string>} selectors anatomy element name → CSS
 *   selector; `root` is the component's outermost element. The first match of
 *   each is read.
 * @param {Array<{styles: Array<{property: string, value: string, follows: string[]}>}>} [base]
 *   the `elements` this returned before, to read only the styles whose value
 *   is another now, or that other custom properties move now; what is true of
 *   the page and not of its state is then left out
 * @returns {{error: string} | {reach: {hover: string[], focus: string[], within: string[]}, variables: string[], used: string[], elements: Array<{name: string, styles: Array<{property: string, value: string, set: boolean, follows: string[]}>}>}}
 *   `variables` are the custom properties the page gives the component, and
 *   `used` every custom property the page's CSS reads for a real property, on
 *   any element and in any state, directly or through one another, whether or
 *   not the component is given it.
 *   `reach` names the elements a pointer can be over, those that can take
 *   focus, and those that hold one of the second.
 *   `set` says the element's own rules decide the value, rather than the
 *   browser's defaults or an ancestor. `follows` are the custom properties
 *   that move it. A border side that draws nothing has no width or color here,
 *   and an outline that draws nothing no color.
 */
export function probe(selectors, base) {
  const sides = ["top", "right", "bottom", "left"]
  const corners = ["top-left", "top-right", "bottom-right", "bottom-left"]
  const inherited = [
    "color",
    "font-family",
    "font-size",
    "font-weight",
    "line-height",
  ]
  const properties = [
    "background-color",
    "background-image",
    ...inherited,
    ...sides.map(side => `padding-${side}`),
    ...sides.map(side => `margin-${side}`),
    ...sides,
    ...sides.map(side => `border-${side}-width`),
    ...sides.map(side => `border-${side}-color`),
    ...corners.map(corner => `border-${corner}-radius`),
    "row-gap",
    "column-gap",
    "width",
    "min-width",
    "max-width",
    "height",
    "min-height",
    "max-height",
    "box-shadow",
    "outline-color",
  ]
  // Valid nowhere, so a style that uses it falls back to its reset state.
  const invalid = "?"
  // Improbable values, tried in turn: the token's own value with its numbers
  // changed, which any grammar that took the token takes too, then one of
  // each kind a style can hold.
  const improbable = value => [
    value
      .replace(/#[0-9a-f]{3,8}\b/gi, "rgb(1, 2, 3)")
      .replace(/\d*\.?\d+/g, number => String(number * 0.37 + 0.013)),
    "rgb(1, 2, 3)",
    "1237px",
    "0.37",
    "137",
    "design-delta-probe",
    // A whole `font`, so a token that holds one moves its family too.
    "137 1237px design-delta-probe",
    // A whole shadow: changing the numbers of `0 1px 2px` leaves a length with
    // no unit, which is no shadow at all.
    "13px 17px 19px rgb(1, 2, 3)",
  ]

  // The computed value as specified, never the laid-out one: an `auto` height
  // must not appear to follow the padding inside it. A background's image
  // counts for the colors a gradient paints, and a picture has none to give.
  const read = (element, property) => {
    const value = String(element.computedStyleMap().get(property))
    return property === "background-image" && !value.includes("gradient(")
      ? "none"
      : value
  }

  const targets = []
  for (const name of Object.keys(selectors)) {
    const selector = selectors[name]
    let element
    try {
      element = document.querySelector(selector)
    } catch {
      return { error: `"${selector}" (${name}) is not a valid CSS selector` }
    }
    if (!element)
      return { error: `no element matches "${selector}" (${name}) on the page` }
    targets.push({ name, element })
  }

  const root = targets.find(target => target.name === "root").element
  const above = element => {
    const chain = []
    for (let up = element.parentElement; up; up = up.parentElement)
      chain.push(up)
    return chain
  }
  const chains = targets.map(({ element }) => above(element))
  // Where a token is changed: around the component, never on it, so a
  // component that sets a token to its own literal reads as fixed.
  const hosts = [...new Set(chains.flat())].filter(host => !root.contains(host))
  if (hosts.length === 0)
    return { error: `"${selectors.root}" (root) is the whole page` }

  // Read before anything is changed, from the CSS as the browser parsed it.
  // A rule counts whether or not it matches an element here, as a `var()` in a
  // source file does: a hover style, or a variant this page does not draw.
  const reads = new Map()
  const used = new Set()
  const readBy = text =>
    [...text.matchAll(/var\(\s*(--[^\s,)]+)/g)].map(m => m[1])
  const note = ({ cssText }) => {
    for (const [, property, value] of cssText.matchAll(
      /([\w-]+)\s*:\s*([^;]+)/g,
    )) {
      const names = readBy(value)
      if (property.startsWith("--"))
        reads.set(property, [...(reads.get(property) ?? []), ...names])
      else names.forEach(name => used.add(name))
    }
  }
  // Every rule that gives custom properties, by its whole selector. One for
  // every element there is, as a reset writes, picks none out to give them to.
  const givers = []
  const styleRules = []
  const anyElement = document.createElement("i")
  const matches = (element, selector) => {
    try {
      return element.matches(selector)
    } catch {
      return false
    }
  }
  const noteRules = (sheet, around) => {
    let rules
    try {
      rules = sheet.cssRules
    } catch {
      return // another origin's stylesheet, which a page may not read
    }
    for (const rule of rules) {
      const selector =
        rule.selectorText?.replaceAll("&", `:is(${around})`) ?? around
      if (rule.style) {
        if (!base) note(rule.style)
        // Chrome lists the parts of a rule with no selector as undefined.
        const names = [...rule.style].filter(name => name?.startsWith("--"))
        if (selector) styleRules.push({ selector, style: rule.style })
        if (selector && names.length > 0 && !matches(anyElement, selector))
          givers.push({ selector, names, style: rule.style })
      }
      if (rule.styleSheet) noteRules(rule.styleSheet)
      if (rule.cssRules) noteRules(rule, selector)
    }
  }
  for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets])
    noteRules(sheet)
  if (!base)
    for (const { style } of document.querySelectorAll("[style]")) note(style)
  // A set takes in what is added while it is walked, so this follows a chain
  // of custom properties to its end.
  for (const name of used)
    for (const inner of reads.get(name) ?? []) used.add(inner)

  const touched = new Set([...chains.flat(), ...targets.map(t => t.element)])
  const inlineOf = elements =>
    new Map(
      [...elements].map(element => [
        element,
        element.hasAttribute("style") ? element.style.cssText : null,
      ]),
    )
  const putInlineBack = inlines => {
    for (const [element, style] of inlines)
      if (style !== null) element.style.cssText = style
      // Asked for first, or Chrome leaves an empty one behind.
      else if (element.hasAttribute("style")) element.removeAttribute("style")
  }
  const before = inlineOf(touched)
  // Everything beside the component and what it is in, hidden meanwhile.
  const aside = inlineOf(
    [...touched]
      .flatMap(element => [...element.children])
      .filter(child => child.style && !touched.has(child)),
  )
  // The custom properties a theme gives to one of the component's own
  // elements, which are changed there too.
  const themed = new Map()
  const setAll = (names, value) => {
    for (const host of hosts)
      for (const name of names) host.style.setProperty(name, value, "important")
    for (const [element, given] of themed)
      for (const name of names)
        if (given.has(name)) element.style.setProperty(name, value, "important")
  }

  try {
    for (const element of touched)
      for (const name of ["transition", "animation"])
        element.style.setProperty(name, "none", "important")

    // The custom properties the component is given, with their values.
    const held = new Map(
      hosts
        .filter(host => targets.some(t => t.element.parentElement === host))
        .flatMap(host => [...host.computedStyleMap()])
        .filter(([name]) => name.startsWith("--"))
        .map(([name, values]) => [name, String(values[0])]),
    )
    const variables = [...held.keys()].sort()
    // What each host already declares inline, so one variable can be put back
    // without disturbing the others.
    const inline = new Map(
      hosts.map(host => [
        host,
        new Map(
          variables.map(name => [
            name,
            [
              host.style.getPropertyValue(name),
              host.style.getPropertyPriority(name),
            ],
          ]),
        ),
      ]),
    )
    const putBack = names => {
      for (const host of hosts)
        for (const name of names) {
          const [value, priority] = inline.get(host).get(name)
          if (value) host.style.setProperty(name, value, priority)
          else host.style.removeProperty(name)
        }
      for (const [element, given] of themed)
        for (const name of names)
          if (given.has(name)) element.style.removeProperty(name)
    }

    // The styles in `group` that move when `names` are given each of the
    // values `triesOf` lists for them, in turn.
    const moving = (names, triesOf, group) => {
      const moved = new Set()
      if (names.length === 0) return moved
      for (let i = 0; i < triesOf(names[0]).length; i += 1) {
        for (const name of names) setAll([name], triesOf(name)[i])
        for (const { element, style } of group)
          if (read(element, style.property) !== style.value) moved.add(style)
      }
      putBack(names)
      return moved
    }
    const own = name => improbable(held.get(name))

    const readings = targets.map(({ element }) => {
      const parent = element.parentElement
      // A reset can leave `border: 0 solid gray` on every element, so a style
      // alone does not draw a border, and neither does a width.
      const drawsNothing = line =>
        ["none", "hidden"].includes(read(element, `${line}-style`)) ||
        parseFloat(read(element, `${line}-width`)) === 0
      const undrawn = [...sides.map(side => `border-${side}`), "outline"]
        .filter(drawsNothing)
        .flatMap(line => [`${line}-width`, `${line}-color`])
      return properties
        .filter(property => !undrawn.includes(property))
        .map(property => ({
          property,
          value: read(element, property),
          parentValue: inherited.includes(property) && read(parent, property),
        }))
    })

    // A custom property is inherited, so changing one above the component
    // restyles the whole page, thousands of times over. What is not displayed
    // is not styled, so the rest of the page is hidden first. That can reach
    // the component and what it is in only through the size of a container,
    // which a value cannot show: a rule it switches to may give the same one.
    // So if any container above it resizes, the page stays whole.
    const containers = [...new Set(chains.flat())].filter(
      element => read(element, "container-type") !== "normal",
    )
    const sizeOf = element => {
      const { width, height } = element.getBoundingClientRect()
      return [width, height, element.clientWidth, element.clientHeight].join()
    }
    const sizes = containers.map(sizeOf)
    for (const child of aside.keys())
      child.style.setProperty("display", "none", "important")
    const isMoved = ({ element }, i) =>
      readings[i].some(style => read(element, style.property) !== style.value)
    if (
      containers.some((element, i) => sizeOf(element) !== sizes[i]) ||
      targets.some(isMoved)
    )
      putInlineBack(aside)

    // Whether any of `styled` moves when `give` changes every one of `names`.
    const moves = (names, styled, give, takeBack) => {
      const moved = improbable("").some((_, i) => {
        for (const name of names) give(name, improbable(held.get(name))[i])
        return styled.some(
          ({ element, style }) => read(element, style.property) !== style.value,
        )
      })
      takeBack(names)
      return moved
    }
    // Those of `names` worth asking about one at a time. A page can hold a
    // thousand, and changing one restyles all it displays, so they are changed
    // in groups first, and a group that moves nothing is left out. The rest are
    // not halved: the parts of one `font` void it together, and its family
    // then seems not to move.
    const inGroups = 32
    const likely = (names, ...how) =>
      names
        .filter((_, i) => i % inGroups === 0)
        .map((_, i) => names.slice(i * inGroups, (i + 1) * inGroups))
        .filter(group => moves(group, ...how))
        .flat()

    // A theme can be given to the component itself: `data-theme="light"` on a
    // card, and a rule for it that declares every token. That rule is the
    // page's, so what it gives is changed on that element too. A rule that
    // gives only tokens the component reads, in any of its rules or states, is
    // the component's own, and so is an inline style: what they give stays
    // fixed, unless a theme's rule wins the cascade for it.
    const everyStyle = targets.flatMap(({ element }, i) =>
      readings[i].map(style => ({ element, style })),
    )
    const states =
      /:(hover|active|focus(-visible|-within)?|disabled|checked)\b/g
    const readByComponent = new Set(
      styleRules
        .filter(({ selector }) =>
          targets.some(({ element }) =>
            matches(element, selector.replace(states, "")),
          ),
        )
        .flatMap(({ style }) => readBy(style.cssText)),
    )
    // Whether a change to what `rules` give `name` reaches `element`: the
    // value it holds is theirs, not that of a rule they lose to.
    const supplies = (element, rules, name) => {
      const now = () => String(element.computedStyleMap().get(name)).trim()
      const was = now()
      const kept = rules.map(({ style }) => [
        style,
        style.getPropertyValue(name),
        style.getPropertyPriority(name),
      ])
      try {
        return improbable(held.get(name)).some(value => {
          for (const [style, , priority] of kept)
            style.setProperty(name, value, priority)
          return now() !== was
        })
      } finally {
        for (const [style, value, priority] of kept)
          style.setProperty(name, value, priority)
      }
    }
    for (const element of touched) {
      if (!root.contains(element)) continue
      const inline = new Set(element.style)
      const own = new Set()
      const given = new Set()
      const themes = []
      for (const giver of givers) {
        if (!matches(element, giver.selector)) continue
        const tokens = giver.names.filter(
          name => held.has(name) && !inline.has(name),
        )
        const { style } = element
        const how = [
          everyStyle,
          (name, value) => style.setProperty(name, value, "important"),
          changed => changed.forEach(name => style.removeProperty(name)),
        ]
        const isTheme = !tokens.every(
          name => readByComponent.has(name) || moves([name], ...how),
        )
        if (isTheme) themes.push(giver)
        for (const name of tokens) (isTheme ? given : own).add(name)
      }
      for (const name of given)
        if (
          own.has(name) &&
          !supplies(
            element,
            themes.filter(({ names }) => names.includes(name)),
            name,
          )
        )
          given.delete(name)
      if (given.size > 0) themed.set(element, given)
    }

    // In a state, a style that shows its value at rest can follow another
    // token there: a hover rule may give the same color through another
    // custom property. It is read again unless what moved it at rest still
    // does, each part alone, and nothing else does.
    const again = new Set()
    const restOf = (i, property) =>
      base?.[i].styles.find(style => style.property === property)
    const byFollows = new Map()
    readings.forEach((now, i) => {
      for (const style of now) {
        const rest = restOf(i, style.property)
        if (rest?.value !== style.value) continue
        const key = rest.follows.join(" ")
        byFollows.set(key, [
          ...(byFollows.get(key) ?? []),
          { element: targets[i].element, style },
        ])
      }
    })
    for (const [key, group] of byFollows) {
      const follows = key ? key.split(" ") : []
      if (follows.some(name => !held.has(name))) {
        group.forEach(({ style }) => again.add(style))
        continue
      }
      const others = variables.filter(name => !follows.includes(name))
      moving(others, own, group).forEach(style => again.add(style))
      for (const name of follows) {
        const still = moving([name], own, group)
        for (const { style } of group) if (!still.has(style)) again.add(style)
      }
    }

    const styles = targets.map(({ element }, i) => {
      const now = readings[i].filter(
        style =>
          style.value !== restOf(i, style.property)?.value || again.has(style),
      )
      // `all` replaces every inline style, so they are put back from text.
      const inlined = element.style.cssText
      element.style.setProperty("all", "revert", "important")
      const set = now.map(
        ({ property, value, parentValue }) =>
          value !== parentValue && value !== read(element, property),
      )
      element.style.cssText = inlined
      return now.map(({ property, value }, i) => ({
        property,
        value,
        set: set[i],
        follows: [],
      }))
    })

    // Everything at once first: a style that never changes then follows
    // nothing, and only the others are asked about one variable at a time.
    const changed = new Set()
    const noteChanges = () =>
      targets.forEach(({ element }, i) => {
        for (const style of styles[i])
          if (read(element, style.property) !== style.value) changed.add(style)
      })
    setAll(variables, invalid)
    noteChanges()
    for (let i = 0; i < improbable("").length; i += 1) {
      for (const name of variables)
        setAll([name], improbable(held.get(name))[i])
      noteChanges()
    }
    putBack(variables)
    const candidates = targets.flatMap(({ element }, i) =>
      styles[i]
        .filter(style => changed.has(style))
        .map(style => ({ element, style })),
    )

    for (const name of likely(
      variables,
      candidates,
      (name, value) => setAll([name], value),
      putBack,
    )) {
      setAll([name], invalid)
      // One unusable part voids a whole shorthand: in `1px solid var(--c)` the
      // width resets with the color. A style that only ever resets does not
      // follow the variable.
      const reset = new Map(
        candidates.map(({ element, style }) => [
          style,
          read(element, style.property),
        ]),
      )
      let waiting = candidates
      for (const tried of improbable(held.get(name))) {
        setAll([name], tried)
        waiting = waiting.filter(({ element, style }) => {
          const reading = read(element, style.property)
          if (reading === style.value || reading === reset.get(style))
            return true
          style.follows.push(name)
          return false
        })
      }
      putBack([name])
    }

    const focusable = targets.filter(({ element }) =>
      element.matches(
        ":is(:enabled, a[href], summary, [tabindex], [contenteditable]):not(:disabled)",
      ),
    )
    const names = list => list.map(({ name }) => name)
    return {
      reach: {
        hover: names(
          targets.filter(t => read(t.element, "pointer-events") !== "none"),
        ),
        focus: names(focusable),
        within: names(
          targets.filter(t =>
            focusable.some(f => t.element.contains(f.element)),
          ),
        ),
      },
      variables,
      // Every one the CSS reads, held here or not: a token the component
      // declares on itself, or one only a dark rule declares, is used too.
      used: [...used].sort(),
      // A style read again that follows what it did at rest says nothing new.
      elements: targets.map(({ name }, i) => ({
        name,
        styles: styles[i].filter(
          ({ property, value, follows }) =>
            restOf(i, property)?.value !== value ||
            restOf(i, property).follows.join(" ") !== follows.join(" "),
        ),
      })),
    }
  } finally {
    putInlineBack(aside)
    putInlineBack(before)
  }
}
