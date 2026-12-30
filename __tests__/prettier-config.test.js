/**
 * prettier-config.test.js (issue #111) — Prettier reads the fleet's shared
 * settings from `@chrisgriffinio/config/prettier`, named in `package.json`.
 * A local `.prettierrc` (or any other config file) outranks that key, so one
 * added back would silently drop the shared rules, `proseWrap: "never"` first.
 */
import { join } from "node:path"
import { resolveConfig, resolveConfigFile } from "prettier"

const ROOT = join(import.meta.dirname, "..")

test("reads the shared Prettier config, with no local override", async () => {
  const file = join(ROOT, "README.md")
  expect(await resolveConfigFile(file)).toBe(join(ROOT, "package.json"))
  const config = await resolveConfig(file, { editorconfig: false })
  expect(config).toMatchObject({ proseWrap: "never", semi: false })
})
