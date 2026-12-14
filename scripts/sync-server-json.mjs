/**
 * sync-server-json.mjs — sets `server.json`'s versions to `package.json`'s.
 *
 * `server.json` describes this package's MCP server to the MCP registry and
 * carries the version twice: the server's own and its npm package's, both
 * required. `release-pr.yml` runs this after `npm version` bumps
 * `package.json`, from the repo root, and commits the result with the
 * release, so neither is ever bumped by hand (#149).
 *
 * Each `"version": "…"` value is replaced in place, so the file keeps its
 * formatting. Fails, naming the file, unless it holds exactly the two the
 * registry needs: a release never ships a version it did not set.
 */

import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { isMain } from "../src/cli/flags.mjs"

const VERSION = /("version"\s*:\s*")[^"]*"/g

export function syncServerJson(dir) {
  const path = join(dir, "server.json")
  const { version } = JSON.parse(
    readFileSync(join(dir, "package.json"), "utf8"),
  )
  const text = readFileSync(path, "utf8")
  const found = text.match(VERSION)?.length ?? 0
  if (found !== 2) {
    throw new Error(
      `server.json: expected 2 "version" keys (the server's and its package's), found ${found}`,
    )
  }
  writeFileSync(path, text.replace(VERSION, `$1${version}"`))
  return version
}

if (isMain(import.meta.url)) {
  console.log(`server.json set to ${syncServerJson(process.cwd())}`)
}
