/**
 * cov-sources-react-ts-range.test.js — how the supported `typescript` range is
 * read from the engine's own package.json. That file is fixed in the repo, so
 * `node:module`'s `createRequire` is replaced to serve other manifests and a
 * compiler of a chosen version.
 */

import { createRequire as realCreateRequire } from "node:module"

import { jest } from "@jest/globals"

let manifest
const compiler = { version: "99.0.0" }

jest.unstable_mockModule("node:module", () => ({
  default: {},
  createRequire: url => {
    const real = realCreateRequire(url)
    return id => {
      if (id === "fake-typescript") return compiler
      if (id.endsWith("package.json") && id.startsWith("../")) {
        if (manifest instanceof Error) throw manifest
        return manifest
      }
      return real(id)
    }
  },
}))

const { resolveTypeScript } = await import("../src/sources/react/extract.mjs")

const resolve = () => resolveTypeScript({ tsModuleName: "fake-typescript" })

describe("supported typescript range", () => {
  it("rejects a major outside a readable range", () => {
    manifest = { peerDependencies: { typescript: ">=5.0.0 <7.0.0" } }
    expect(resolve()).toMatchObject({
      ts: null,
      code: "typescript-unsupported-version",
    })
  })

  it("admits any version when no range is declared", () => {
    manifest = { peerDependencies: {} }
    expect(resolve().ts).toBe(compiler)
    manifest = {}
    expect(resolve().ts).toBe(compiler)
  })

  it("admits any version when the range is not the >=A <B form", () => {
    manifest = { peerDependencies: { typescript: "^5.0.0" } }
    expect(resolve().ts).toBe(compiler)
  })

  it("admits any version when the manifest cannot be read", () => {
    manifest = new Error("unreadable")
    expect(resolve().ts).toBe(compiler)
  })
})
