/**
 * package-metadata.test.js (issue #214) — what npm shows beside the package:
 * its author, its homepage and its keywords. Without `homepage`, npm falls
 * back to the GitHub README.
 *
 * The README links to the same page. The test reads the URL from
 * `package.json`, so moving both together needs no edit here, and moving one
 * alone fails.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"

const ROOT = join(import.meta.dirname, "..")
const read = file => readFileSync(join(ROOT, file), "utf8")
const pkg = JSON.parse(read("package.json"))

describe("the npm package's metadata (#214)", () => {
  it("names the author and the project page", () => {
    expect(pkg.author).toEqual({
      name: "Chris Griffin",
      url: "https://chrisgriffin.io",
    })
    expect(pkg.homepage).toMatch(/^https:\/\/chrisgriffin\.io\/projects\//)
  })

  it("has keywords, none repeated", () => {
    expect(pkg.keywords?.length).toBeGreaterThan(0)
    expect(new Set(pkg.keywords).size).toBe(pkg.keywords.length)
  })
})

describe("the README's introduction (#214)", () => {
  it("links to the package's homepage before the first section", () => {
    const [introduction] = read("README.md").split(/^## /m)
    expect(introduction).toContain(`](${pkg.homepage})`)
  })
})
