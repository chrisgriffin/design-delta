/**
 * fake-dom.mjs — the few DOM calls `src/sources/rendered/probe.mjs` makes, so
 * its logic also runs under the suite's coverage. What a browser really does
 * is `rendered-styles.test.js`'s job, which opens one.
 */

class Style {
  constructor(text) {
    this.held = new Map()
    if (text) this.cssText = text
    this.changed = false
  }
  setProperty(name, value, priority = "") {
    this.changed = true
    if (name === "all") this.held.clear()
    this.held.set(name, [value, priority])
  }
  removeProperty(name) {
    this.held.delete(name)
  }
  getPropertyValue(name) {
    return this.held.get(name)?.[0] ?? ""
  }
  getPropertyPriority(name) {
    return this.held.get(name)?.[1] ?? ""
  }
  [Symbol.iterator]() {
    return this.held.keys()
  }
  get cssText() {
    return [...this.held]
      .map(([name, [value, priority]]) => `${name}: ${value} ${priority}`)
      .join("; ")
  }
  set cssText(text) {
    this.held = new Map(
      text
        .split("; ")
        .filter(Boolean)
        .map(line => {
          const [name, rest] = line.split(": ")
          const [value, priority = ""] = rest.split(/ (?=important$|$)/)
          return [name, [value, priority]]
        }),
    )
  }
}

/**
 * @param {FakeElement|null} parentElement
 * @param {object} [options]
 * @param {Record<string, string>} [options.variables] custom properties its
 *   rules declare
 * @param {Record<string, string|((variable: (name: string) => string) => string)>} [options.styles]
 *   its computed styles, as values or functions of the custom properties
 * @param {string} [options.style] its `style` attribute
 * @param {boolean} [options.focusable] whether the keyboard can reach it
 * @param {string[]} [options.matching] the selectors that match it
 */
export class FakeElement {
  constructor(
    parentElement,
    {
      variables = {},
      styles = {},
      style,
      focusable = false,
      matching = [],
    } = {},
  ) {
    const given = { variables, styles, focusable, matching }
    Object.assign(this, { parentElement, ...given })
    this.style = new Style(style)
    this.attribute = style !== undefined
    this.children = []
    parentElement?.children.push(this)
  }
  hasAttribute() {
    this.style.changed = false
    return this.attribute || this.style.held.size > 0
  }
  // As Chrome does: one changed through `style` and not asked for since is
  // emptied, not removed.
  removeAttribute() {
    this.attribute = this.style.changed
    this.style = new Style()
  }
  matches(selector) {
    if (selector.includes("()")) throw new Error(`${selector} is not valid`)
    return this.focusable || this.matching.includes(selector)
  }
  // How large it is laid out; a test that needs it to resize replaces this.
  getBoundingClientRect() {
    return { width: 0, height: 0 }
  }
  contains(other) {
    for (let up = other; up; up = up.parentElement) if (up === this) return true
    return false
  }
  variable(name) {
    return (
      this.style.getPropertyValue(name) ||
      this.variables[name] ||
      this.parentElement?.variable(name)
    )
  }
  variableNames() {
    return [
      ...Object.keys(this.variables),
      ...[...this.style.held.keys()].filter(name => name.startsWith("--")),
      ...(this.parentElement?.variableNames() ?? []),
    ]
  }
  computedStyleMap() {
    const entries = [...new Set(this.variableNames())].map(name => [
      name,
      [this.variable(name)],
    ])
    return {
      get: property => {
        const rule = this.style.held.has("all")
          ? undefined
          : this.styles[property]
        return typeof rule === "function"
          ? rule(name => this.variable(name))
          : (rule ?? "initial")
      },
      [Symbol.iterator]: () => [["display", ["block"]], ...entries].values(),
    }
  }
}
