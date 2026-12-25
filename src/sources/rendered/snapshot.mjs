/**
 * snapshot.mjs — the shape of `rendered-styles.json` (ADR-007).
 */

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import Ajv from "ajv/dist/2020.js"

const PACKAGE_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
)

/** The snapshot's name, under `paths.snapshotDir`. */
export const RENDERED_FILE = "rendered-styles.json"

export const RENDERED_SCHEMA_FILE = join(
  PACKAGE_ROOT,
  "schema",
  "rendered-styles.schema.json",
)

const runSchema = new Ajv({ allErrors: true, strict: false }).compile(
  JSON.parse(readFileSync(RENDERED_SCHEMA_FILE, "utf8")),
)

/**
 * @param {unknown} snapshot
 * @returns {{valid: boolean, errors: string[]}}
 */
export function validateRenderedStyles(snapshot) {
  const valid = runSchema(snapshot)
  return {
    valid,
    errors: valid
      ? []
      : runSchema.errors.map(
          err => `${err.instancePath || "(root)"} ${err.message}`,
        ),
  }
}
