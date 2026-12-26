/**
 * rendered-pages.mjs — what the suites that read a real page in a headless
 * browser share: a local server for their pages, and the CLI run against a
 * temporary project, quiet, with its findings as `rule: message` lines.
 */

import { createServer } from "node:http"
import { join } from "node:path"

import { runMain } from "./cli-capture.mjs"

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
