/**
 * controls.mjs — the second function that runs inside the page (ADR-007): it
 * says which of the elements the config names can be checked or disabled, and
 * holds them in that state while something is read.
 *
 * Hover and focus are the browser's to force. A checked or a disabled control
 * is one its own markup says so: a native one by its property, any other by the
 * attributes its library styles it with. So both are set on the element here,
 * nothing is clicked, and no event fires.
 *
 * SELF-CONTAINED, as `probe.mjs` is: `browser.mjs` sends its text to the page.
 * It is one synchronous step, so nothing on the page reacts before every
 * change is undone.
 */

/* global document -- it runs in the page */

/**
 * @param {Record<string, string>} selectors anatomy element name → CSS
 *   selector, each of which matches an element
 * @param {"checked"|"disabled"} [state]
 * @param {() => object} [read] called while every element that can be is in
 *   `state`
 * @returns {object} what `read` returned; without a `state`, the names of the
 *   elements that can be in each: `{checked: string[], disabled: string[]}`
 */
export function controls(selectors, state, read) {
  const toggles = [
    "checkbox",
    "radio",
    "switch",
    "menuitemcheckbox",
    "menuitemradio",
  ]
  const widgets = [
    ...toggles,
    "button",
    "combobox",
    "link",
    "listbox",
    "menuitem",
    "option",
    "searchbox",
    "slider",
    "spinbutton",
    "tab",
    "textbox",
    "treeitem",
  ]
  const isNativeToggle = ({ tagName, type }) =>
    tagName === "INPUT" && ["checkbox", "radio"].includes(type)
  const toggleState = element =>
    ["checked", "unchecked", "indeterminate"].includes(
      element.getAttribute("data-state"),
    )
  const has = (element, names) => names.some(name => element.hasAttribute(name))
  const canBe = {
    checked: element =>
      isNativeToggle(element) ||
      toggles.includes(element.getAttribute("role")) ||
      toggleState(element) ||
      has(element, ["aria-checked", "data-checked", "data-unchecked"]),
    disabled: element =>
      typeof element.disabled === "boolean" ||
      widgets.includes(element.getAttribute("role")) ||
      has(element, ["aria-disabled", "data-disabled"]) ||
      canBe.checked(element),
  }

  const targets = Object.entries(selectors).map(([name, selector]) => {
    const element = document.querySelector(selector)
    // A label stands for the control it holds or names.
    return { name, element, control: element.control ?? element }
  })
  const ready = asked =>
    targets.filter(({ control }) => canBe[asked](control)).map(t => t.name)
  if (!state) return { checked: ready("checked"), disabled: ready("disabled") }

  const undo = []
  const setProperty = (element, name) => {
    const before = element[name]
    undo.push(() => (element[name] = before))
    element[name] = true
  }
  const setAttribute = (element, name, value) => {
    const before = element.getAttribute(name)
    undo.push(() =>
      before === null
        ? element.removeAttribute(name)
        : element.setAttribute(name, before),
    )
    if (value === null) element.removeAttribute(name)
    else element.setAttribute(name, value)
  }
  const enter = {
    checked(element) {
      if (isNativeToggle(element)) {
        // Checking one radio button unchecks another of its group.
        for (const other of document.querySelectorAll("input"))
          if (other.type === "radio" && other.checked)
            undo.push(() => (other.checked = true))
        setProperty(element, "checked")
      }
      if (toggleState(element)) setAttribute(element, "data-state", "checked")
      setAttribute(element, "data-unchecked", null)
      return ["aria-checked", "data-checked", "data-selected"]
    },
    disabled(element) {
      if (typeof element.disabled === "boolean")
        setProperty(element, "disabled")
      return ["aria-disabled", "data-disabled"]
    },
  }

  // Only one radio button of a group can be checked at once, so each named
  // one of a group is held in its own pass, and read from that pass.
  const groupOf = ({ control }) =>
    isNativeToggle(control) && control.type === "radio" && control.name
      ? control.name
      : null
  // Two radio buttons of one group, a label standing for either aside.
  const rivals = (one, other) =>
    one.control !== other.control &&
    groupOf(one) !== null &&
    groupOf(one) === groupOf(other) &&
    one.control.form === other.control.form
  const passes = []
  for (const target of targets.filter(({ name }) =>
    ready(state).includes(name),
  )) {
    const free =
      state === "checked"
        ? passes.find(held => !held.some(other => rivals(target, other)))
        : passes[0]
    if (free) free.push(target)
    else passes.push([target])
  }
  const readHolding = held => {
    const undoFrom = undo.length
    try {
      for (const element of new Set(
        held.flatMap(({ element, control }) => [element, control]),
      ))
        for (const mark of enter[state](element))
          setAttribute(element, mark, "true")
      return read()
    } finally {
      for (const back of undo.splice(undoFrom).reverse()) back()
    }
  }

  if (passes.length <= 1) return readHolding(passes[0] ?? [])
  const seen = passes.map(readHolding)
  const failed = seen.find(one => !Array.isArray(one?.elements))
  if (failed) return failed
  // Each element as the pass that held it showed it; one held in none, as the
  // first did.
  return {
    ...seen[0],
    elements: seen[0].elements.map((element, i) => {
      const pass = passes.findIndex(held => held.includes(targets[i]))
      return pass > 0 ? seen[pass].elements[i] : element
    }),
  }
}
