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

// Read as text, so what runs in the page is what is on disk.
const PROBE = readFileSync(new URL("./probe.mjs", import.meta.url), "utf8")
const probeCall = selectors =>
  `(() => { ${PROBE.replace(/^export /m, "")}\nreturn probe(${JSON.stringify(selectors)}) })()`

const firstLine = err => String(err.message).split("\n")[0]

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

async function observeOne(context, { url, elements }, timeout) {
  const page = await context.newPage()
  try {
    const response = await page.goto(url, { timeout })
    if (response && response.status() >= 400)
      return { reason: `${url} answered ${response.status()}` }
    // A page drawn by script may lack a part when it loads. The probe
    // says what is missing, so running out of time here is not the answer.
    await page
      .waitForFunction(
        `${JSON.stringify(Object.values(elements))}.every(selector => document.querySelector(selector))`,
        undefined,
        { timeout },
      )
      .catch(() => {})
    await page.evaluate("document.fonts.ready.then(() => null)")
    const { error, ...observed } = await page.evaluate(probeCall(elements))
    return error ? { reason: `${url}: ${error}` } : { observed }
  } catch (err) {
    return { reason: `${url} could not be read: ${firstLine(err)}` }
  } finally {
    await page.close()
  }
}

/**
 * @param {Array<{id: string, url: string, elements: Record<string, string>}>} targets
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
