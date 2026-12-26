/**
 * browser.mjs — open each page in a headless browser and run the probe there
 * (ADR-007). Every way a page can go unread comes back as a reason, never as
 * an empty result.
 *
 * The driver is an optional peer, loaded from the project when a page is
 * observed. The window is never shown.
 */

import { readFileSync } from "node:fs"

import { loadFirstPeer } from "../peer.mjs"

const DRIVERS = ["playwright", "playwright-core"]
const VIEWPORT = { width: 1280, height: 800 }
// A phone's, below the breakpoints a stylesheet starts from.
const NARROW = { width: 390, height: 800 }

// Read as text, so what runs in the page is what is on disk.
const IN_PAGE = ["./probe.mjs", "./controls.mjs"]
  .map(name => readFileSync(new URL(name, import.meta.url), "utf8"))
  .map(text => text.replace(/^export /m, ""))
  .join("\n")
const json = JSON.stringify
const inPage = body => `(() => { ${IN_PAGE}\n${body} })()`

// The whole page as it stands, with the names of the elements that can be in
// each state.
const probeCall = elements =>
  inPage(`const seen = probe(${json(elements)})
    return seen.error
      ? seen
      : { ...seen, reach: { ...seen.reach, ...controls(${json(elements)}) } }`)

// What differs from `base` now, or while the elements are held in `state`.
const changesCall = (elements, base, state) => {
  const read = `probe(${json(elements)}, ${json(base)})`
  return inPage(
    state
      ? `return controls(${json(elements)}, ${json(state)}, () => ${read})`
      : `return ${read}`,
  )
}

// Waits until the page is drawn again.
const DRAWN = `new Promise(done =>
    requestAnimationFrame(() => requestAnimationFrame(() => done(null))))`

// The class or attributes a project's dark theme hangs on. A `light` class
// would contradict a new one, so it goes.
const darkCall = attributes => `(attributes => {
  const html = document.documentElement
  for (const [name, value] of Object.entries(attributes))
    if (name === "class") {
      html.classList.remove("light")
      html.classList.add(...value.split(/\\s+/).filter(Boolean))
    } else html.setAttribute(name, value)
  return ${DRAWN}
})(${JSON.stringify(attributes)})`

// Holds elements in a state a stylesheet can ask about, as the browser's own
// developer tools do: no pointer moves and no handler runs.
async function stateForcer(context, page, selectors) {
  const session = await context.newCDPSession(page)
  await session.send("DOM.enable")
  await session.send("CSS.enable")
  const { root } = await session.send("DOM.getDocument")
  const nodeIds = new Map()
  for (const [name, selector] of Object.entries(selectors)) {
    const at = { nodeId: root.nodeId, selector }
    const { nodeId } = await session.send("DOM.querySelector", at)
    nodeIds.set(name, nodeId)
  }
  return async byName => {
    for (const [name, nodeId] of nodeIds)
      await session.send("CSS.forcePseudoState", {
        nodeId,
        forcedPseudoClasses: byName[name] ?? [],
      })
  }
}

/** The states a page is read in besides at rest, wherever an element can be. */
export const INTERACTIONS = ["checked", "disabled", "hover", "focus", "pressed"]

const FOCUSED = ["focus", "focus-visible"]

// The pseudo-classes each state puts on each element. What is pressed is under
// the pointer too.
const forced = ({ hover, focus, within }) => ({
  hover: Object.fromEntries(hover.map(name => [name, ["hover"]])),
  focus: Object.fromEntries(
    within.map(name => [
      name,
      ["focus-within", ...(focus.includes(name) ? FOCUSED : [])],
    ]),
  ),
  pressed: Object.fromEntries(hover.map(name => [name, ["hover", "active"]])),
})

// Each element with only the styles that differ from `base`.
const changedFrom = (base, elements) =>
  elements.map(({ name, styles }, i) => ({
    name,
    styles: styles.filter(
      style =>
        JSON.stringify(style) !==
        JSON.stringify(
          base[i].styles.find(({ property }) => property === style.property),
        ),
    ),
  }))

/**
 * What the component looks like in each state of `INTERACTIONS`, then at rest
 * and in each again under `dark`, when the config has a dark theme.
 *
 * @returns {Promise<Array<{state: string, reason?: string, elements?: object[]}>>}
 *   `elements` hold only the styles that differ from the same theme at rest,
 *   and those of `dark` itself from the light theme
 */
async function observeStates(context, page, { elements, dark }, rest) {
  const states = []
  const add = (state, { error }, seen) =>
    states.push(error ? { state, reason: error } : { state, elements: seen })
  // A state the browser could not be put in, or read in, is that state not
  // checked: what the page showed in the others still stands.
  const unread = (state, err) =>
    states.push({ state, reason: `it could not be read: ${firstLine(err)}` })
  // Checked and disabled come first: they need nothing forced, and an element
  // that could not be let go would be read held.
  const addInteractions = async (base, prefix) => {
    for (const state of ["checked", "disabled"])
      if (base.reach[state].length > 0)
        try {
          const call = changesCall(elements, base.elements, state)
          const seen = await page.evaluate(call)
          add(prefix + state, seen, seen.elements)
        } catch (err) {
          unread(prefix + state, err)
        }
    return addForced(base, prefix)
  }
  const addForced = async (base, prefix) => {
    const reached = Object.entries(forced(base.reach)).filter(
      ([, byName]) => Object.keys(byName).length > 0,
    )
    if (reached.length === 0) return null
    let force
    try {
      force = await stateForcer(context, page, elements)
    } catch (err) {
      for (const [state] of reached) unread(prefix + state, err)
      return null
    }
    for (const [state, byName] of reached)
      try {
        await force(byName)
        const seen = await page.evaluate(changesCall(elements, base.elements))
        add(prefix + state, seen, seen.elements)
      } catch (err) {
        unread(prefix + state, err)
      }
    // An element still held in a state would be read so in dark mode.
    return force({}).then(
      () => null,
      err => err,
    )
  }

  const held = await addInteractions(rest, "")
  if (!dark) return states
  if (held) {
    unread("dark", held)
    return states
  }
  let seen
  try {
    await page.emulateMedia({ colorScheme: "dark" })
    await page.evaluate(darkCall(dark))
    // Read whole: a value typed in for dark can equal the light one.
    seen = await page.evaluate(probeCall(elements))
  } catch (err) {
    unread("dark", err)
    return states
  }
  add("dark", seen, seen.elements && changedFrom(rest.elements, seen.elements))
  if (!seen.error) await addInteractions(seen, "dark ")
  return states
}

const firstLine = err => String(err.message).split("\n")[0]

// A page drawn by script may lack a part when it loads. The probe says what is
// missing, so running out of time here is not the answer.
const showing = (page, elements, timeout) =>
  page
    .waitForFunction(
      `${json(Object.values(elements))}.every(selector => document.querySelector(selector))`,
      undefined,
      { timeout },
    )
    .catch(() => {})

// What differs from `rest` on a narrow page, or why that was not read: a
// component can have parts it draws only on a wide one.
async function observeNarrow(page, elements, rest, timeout) {
  let seen
  try {
    await page.setViewportSize(NARROW)
    await page.evaluate(DRAWN)
    seen = await page.evaluate(changesCall(elements, rest.elements))
  } catch (err) {
    seen = { error: `it could not be read: ${firstLine(err)}` }
  }
  // Outside the try: a page that stays narrow would be read so in every state.
  await page.setViewportSize(VIEWPORT)
  await page.evaluate(DRAWN)
  await showing(page, elements, timeout)
  return seen.error ? { reason: seen.error } : { elements: seen.elements }
}

// The page's own stylesheets that did not load, each with why. One from
// another origin is most often a font's, and says nothing of the component.
// One the page cancelled, as a dev server does when it swaps a sheet, counts
// only while the page still links it with nothing loaded.
function missingStylesheets(page) {
  const missing = []
  const note = (request, why) => {
    if (request.resourceType() !== "stylesheet") return
    const { origin, pathname } = new URL(request.url())
    if (
      origin === new URL(page.url()).origin &&
      request.frame() === page.mainFrame()
    )
      missing.push({
        url: request.url(),
        why: `its stylesheet ${pathname} did not load (${why})`,
        aborted: why === "net::ERR_ABORTED",
      })
  }
  page.on("requestfailed", request =>
    note(request, request.failure().errorText),
  )
  page.on("response", response => {
    if (response.status() >= 400) note(response.request(), response.status())
  })
  return async () => {
    const aborted = missing.filter(({ aborted }) => aborted).map(m => m.url)
    const unloaded =
      aborted.length === 0
        ? []
        : await page.evaluate(
            `${json(aborted)}.filter(url => [...document.querySelectorAll("link[rel~=stylesheet]")].some(link => link.href === url && !link.sheet))`,
          )
    return missing
      .filter(({ url, aborted }) => !aborted || unloaded.includes(url))
      .map(({ why }) => why)
  }
}

// The driver's own browser first, then the Chrome already on the machine, as
// on a CI runner.
async function launch(chromium) {
  try {
    return { browser: await chromium.launch() }
  } catch (err) {
    try {
      return { browser: await chromium.launch({ channel: "chrome" }) }
    } catch {
      return {
        reason: `no browser to open pages with: ${firstLine(err)}. Install one with "npx playwright install chromium"`,
      }
    }
  }
}

async function observeOne(context, target, timeout) {
  const { url, elements } = target
  const page = await context.newPage()
  try {
    const missing = missingStylesheets(page)
    const response = await page.goto(url, { timeout })
    if (response && response.status() >= 400)
      return { reason: `${url} answered ${response.status()}` }
    await showing(page, elements, timeout)
    await page.evaluate("document.fonts.ready.then(() => null)")
    const { error, ...rest } = await page.evaluate(probeCall(elements))
    if (error) return { reason: `${url}: ${error}` }
    const narrow = await observeNarrow(page, elements, rest, timeout)
    const states = await observeStates(context, page, target, rest)
    const [unloaded] = await missing()
    if (unloaded) return { reason: `${url}: ${unloaded}` }
    const { reach, ...observed } = rest
    return { observed: { ...observed, narrow, states } }
  } catch (err) {
    return { reason: `${url} could not be read: ${firstLine(err)}` }
  } finally {
    await page.close()
  }
}

/**
 * @param {Array<{id: string, url: string, elements: Record<string, string>, dark?: Record<string, string>}>} targets
 *   `dark` holds the attributes that turn the page's dark theme on
 * @param {object} options
 * @param {string} options.root the project, whose own driver is used
 * @param {number} [options.timeout] milliseconds one page may take to load,
 *   and again to show every element named
 * @param {(id: string) => void} [options.onPage] called before each page
 * @param {string[]} [options.drivers] the modules to try, in turn, every one
 *   in the project before any in the engine
 * @returns {Promise<{skipped: string|null, results: Array<{id: string, reason?: string, observed?: object}>}>}
 *   `skipped` says why no page was opened at all; otherwise one result per
 *   target, in the order given, with the probe's `observed` or a `reason`.
 */
export async function observePages(
  targets,
  { root, timeout = 15000, onPage = () => {}, drivers = DRIVERS },
) {
  const driver = loadFirstPeer(drivers, { root })
  if (!driver)
    return {
      skipped:
        'install playwright-core to observe pages (it is an optional peer dependency — "npm install --save-dev playwright-core")',
      results: [],
    }

  const { browser, reason } = await launch(driver.chromium)
  if (!browser) return { skipped: reason, results: [] }

  try {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      reducedMotion: "reduce",
    })
    const results = []
    for (const target of targets) {
      onPage(target.id)
      results.push({
        id: target.id,
        ...(await observeOne(context, target, timeout)),
      })
    }
    return { skipped: null, results }
  } finally {
    await browser.close()
  }
}
