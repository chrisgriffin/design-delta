/**
 * write-or-check.mjs — the one write-or-`--check` tail both doc generators
 * (`generate-config-reference.mjs`, `generate-rules-reference.mjs`) end in.
 *
 * Without `--check` it writes `rendered` to `outPath`. With it, it compares
 * the committed file to `rendered` and fails on any difference, a missing
 * file included, naming `source` as what the doc is stale against and
 * `script` as what regenerates it. Returns the exit code; the caller sets it.
 */

import { readFileSync, writeFileSync } from "node:fs"

export function writeOrCheck(argv, rendered, { outPath, doc, source, script }) {
  if (!argv.includes("--check")) {
    writeFileSync(outPath, rendered)
    console.log(`Wrote ${outPath}`)
    return 0
  }
  let committed = null
  try {
    committed = readFileSync(outPath, "utf8")
  } catch {
    // A missing doc is stale, the same as a differing one.
  }
  if (committed !== rendered) {
    console.error(
      `FAIL  ${doc} is stale relative to ${source}.\n` +
        `      Run: node ${script}`,
    )
    return 1
  }
  console.log(`OK    ${doc} is current`)
  return 0
}
