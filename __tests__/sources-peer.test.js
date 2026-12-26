/**
 * sources-peer.test.js — which install an optional peer is loaded from
 * (`src/sources/peer.mjs`). `ajv` stands in for a peer only the engine has.
 */

import { join } from "node:path"

import { loadFirstPeer } from "../src/sources/peer.mjs"
import { makeTempRoot, removeTempRoot } from "./helpers/temp-dir.mjs"

let root
afterEach(() => removeTempRoot(root))

// The two calls a Plug'n'Play runtime answers: `findPnpApi`, null for a path
// outside a Plug'n'Play project, and `resolveRequest`, which throws for a
// name the package does not declare. `declared` maps a name to its file.
function pnpRuntime(project, declared) {
  return path =>
    path.startsWith(project)
      ? {
          resolveRequest(name, issuer) {
            if (issuer === join(project, "package.json") && declared[name])
              return declared[name]
            throw new Error(`${name} isn't declared in your dependencies`)
          },
        }
      : null
}

describe("a peer in a Plug'n'Play project", () => {
  const setUp = () => {
    root = makeTempRoot("dd-peer-", {
      "project/package.json": "{}",
      "cache/typescript.js": "module.exports = { version: 'project' }",
      "plain/node_modules/typescript/index.js":
        "module.exports = { version: 'plain' }",
    })
    const project = join(root, "project")
    return {
      project,
      findPnpApi: pnpRuntime(project, {
        typescript: join(root, "cache/typescript.js"),
      }),
    }
  }

  it("is the one the project declares, though no node_modules holds it", () => {
    const { project, findPnpApi } = setUp()
    expect(
      loadFirstPeer(["typescript"], { root: project, findPnpApi }),
    ).toEqual({ version: "project" })
  })

  it("is the engine's own when the project declares none", () => {
    const { project, findPnpApi } = setUp()
    expect(
      loadFirstPeer(["ajv"], { root: project, findPnpApi }),
    ).toBeInstanceOf(Function)
  })

  it("comes from node_modules for a project outside the Plug'n'Play one", () => {
    const { findPnpApi } = setUp()
    expect(
      loadFirstPeer(["typescript"], { root: join(root, "plain"), findPnpApi }),
    ).toEqual({ version: "plain" })
  })

  it("falls back to node_modules and the engine when the runtime throws", () => {
    setUp()
    const findPnpApi = () => {
      throw new Error("cannot load .pnp.cjs")
    }
    const plain = join(root, "plain")
    expect(loadFirstPeer(["typescript"], { root: plain, findPnpApi })).toEqual({
      version: "plain",
    })
    expect(loadFirstPeer(["ajv"], { root: plain, findPnpApi })).toBeInstanceOf(
      Function,
    )
  })
})
