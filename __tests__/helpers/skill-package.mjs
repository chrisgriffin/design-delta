/**
 * skill-package.mjs — a stand-in for the installed package, holding the skills
 * `dock` reads.
 */

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { LINKED_SKILLS } from "../../src/cli/commands/dock.mjs"

const ONE_LINE = "---\nname: x\ndescription: One line.\n---\n\n# x\n"

/**
 * Every stub's skill with a one-line description, `overrides` aside.
 *
 * @param {Record<string, string>} [overrides] a skill's whole file, by name
 * @returns {string} the package's folder, which the caller removes
 */
export function makeSkillPackage(overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), "design-delta-dock-pkg-"))
  for (const name of ["design-delta", ...LINKED_SKILLS]) {
    const file = join(dir, "skills", name, "SKILL.md")
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, overrides[name] ?? ONE_LINE)
  }
  return dir
}
