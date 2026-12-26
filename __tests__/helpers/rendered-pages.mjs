/**
 * rendered-pages.mjs — what the suites that read a real page in a headless
 * browser share: a local server for their pages, and the CLI run against a
 * temporary project, quiet, with its findings as `rule: message` lines, and
 * what `observe` saved there.
 */

import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { join } from "node:path"

import { runMain } from "./cli-capture.mjs"
import { removeTempRoot } from "./temp-dir.mjs"

/**
 * Serve the suite's pages on a free local port while its tests run.
 *
 * @param {(url: string, response: import("node:http").ServerResponse) => void} respond
 * @returns {{url: string}} `url` is the server's address once `beforeAll` ran
 */
export function servePages(respond) {
  const served = { url: undefined }
  let server
  beforeAll(async () => {
    server = createServer(({ url }, response) => respond(url, response))
    await new Promise(done => server.listen(0, "127.0.0.1", done))
    served.url = `http://127.0.0.1:${server.address().port}`
  })
  afterAll(() => new Promise(done => server.close(done)))
  return served
}

/** Answers with the HTML `pages` holds for each path. */
export const respondWith = pages => (url, response) => {
  response.setHeader("content-type", "text/html")
  response.end(pages[url])
}

/** A command run quietly against the project `rootOf()` names when it runs. */
export const runAgainst =
  rootOf =>
  (command, ...flags) =>
    runMain([
      command,
      ...flags,
      "--quiet",
      "--config",
      join(rootOf(), "design-delta.json"),
    ])

/** The rendered-page findings, as sorted `rule: message` lines. */
export const renderedLines = findings =>
  findings
    .filter(({ ruleId }) => ruleId.startsWith("styles/rendered"))
    .map(({ ruleId, message }) => `${ruleId.slice(16)}: ${message}`)
    .sort()

const SNAPSHOT = ".agents/design-delta/snapshots/rendered-styles.json"

/**
 * What a suite asks of the temporary project `rootOf()` names: the commands
 * run against it, what `observe` saved, and the root removed after each test.
 */
export function renderedProject(rootOf) {
  afterEach(() => {
    if (rootOf()) removeTempRoot(rootOf())
  })
  const run = runAgainst(rootOf)
  const json = async (command, ...flags) =>
    JSON.parse((await run(command, ...flags, "--json")).stdout)
  const audit = () => json("audit", "--styles")
  const saved = () => JSON.parse(readFileSync(join(rootOf(), SNAPSHOT), "utf8"))
  return {
    run,
    json,
    audit,
    saved,
    outOfDate: async () => (await audit()).skipped?.renderedOutOfDate,
    // The findings once `observe` read the pages without a word.
    observed: async () => {
      expect(await run("observe")).toMatchObject({ code: 0, stderr: "" })
      return renderedLines((await audit()).findings)
    },
    states: () => saved().components[0].states.map(({ state }) => state),
  }
}
