/**
 * plugin-marketplace.test.js (issue #150) — this repo is its own Claude Code
 * plugin marketplace, so `/plugin marketplace add chrisgriffin/design-delta`
 * installs the packaged skills without npm.
 *
 * - `.claude-plugin/marketplace.json` lists one plugin whose source is the
 *   repo root. With no `plugin.json`, that entry is the plugin's manifest.
 * - The entry names its skills one by one. For a plugin at the marketplace
 *   root, a `skills` list replaces the scan of `skills/`, so a skill added
 *   there loads only once it is listed — which is what this test enforces.
 * - The list is every skill under `skills/` except the maintainer's own
 *   (`design-delta-doctor`, which `dock` does not link either), and it is
 *   exactly the router plus `LINKED_SKILLS`: the plugin and `dock` hand a
 *   consumer the same set.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { LINKED_SKILLS } from "../src/cli/commands/dock.mjs"

const ROOT = join(import.meta.dirname, "..")
const MARKETPLACE = JSON.parse(
  readFileSync(join(ROOT, ".claude-plugin", "marketplace.json"), "utf8"),
)
const PACKAGE = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"))

/** Skills for the maintainer, not a consumer: shipped, never installed. */
const MAINTAINER_ONLY = ["design-delta-doctor"]

const SKILL_DIRS = readdirSync(join(ROOT, "skills"), { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)

const plugin = MARKETPLACE.plugins?.[0]
const listed = (plugin?.skills ?? []).map(path =>
  path.replace(/^\.\/skills\//, ""),
)

describe("#150 the plugin marketplace file", () => {
  it("has the fields Claude Code requires", () => {
    expect(MARKETPLACE.name).toBe("design-delta")
    expect(MARKETPLACE.owner?.name).toEqual(expect.any(String))
    expect(MARKETPLACE.plugins).toHaveLength(1)
  })

  it("lists this repo's root as the design-delta plugin", () => {
    expect(plugin.name).toBe(PACKAGE.name)
    expect(plugin.source).toBe("./")
    expect(plugin.description).toEqual(expect.any(String))
    expect(plugin.license).toBe(PACKAGE.license)
  })

  it("has no plugin.json for the entry to conflict with", () => {
    expect(existsSync(join(ROOT, ".claude-plugin", "plugin.json"))).toBe(false)
  })

  it("carries no version, so a release needs no bump here", () => {
    expect(plugin).not.toHaveProperty("version")
  })

  it("names each skill by a path under ./skills/ that holds a SKILL.md", () => {
    expect(plugin.skills.length).toBeGreaterThan(0)
    for (const path of plugin.skills) {
      expect(path).toMatch(/^\.\/skills\/[a-z0-9-]+$/)
      expect(existsSync(join(ROOT, path, "SKILL.md"))).toBe(true)
    }
  })

  it("lists every consumer-facing skill under skills/", () => {
    const expected = SKILL_DIRS.filter(name => !MAINTAINER_ONLY.includes(name))
    const unlisted = expected.filter(name => !listed.includes(name))
    if (unlisted.length) {
      throw new Error(
        `skills/ holds ${unlisted.join(", ")}, which .claude-plugin/marketplace.json ` +
          "does not list, so the plugin would not install it. Add its path to the " +
          "entry's `skills`, or to MAINTAINER_ONLY here if it is not for consumers.",
      )
    }
    expect([...listed].sort()).toEqual([...expected].sort())
  })

  it("lists no maintainer-only skill", () => {
    for (const name of MAINTAINER_ONLY) {
      expect(SKILL_DIRS).toContain(name)
      expect(listed).not.toContain(name)
    }
  })

  it("installs the same skills dock links", () => {
    expect([...listed].sort()).toEqual(
      ["design-delta", ...LINKED_SKILLS].sort(),
    )
  })
})
