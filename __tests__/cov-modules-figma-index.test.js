/**
 * cov-modules-figma-index.test.js — the edges of
 * `src/providers/figma/index.mjs` the main provider suite does not reach:
 * an empty file key in a design address, and the stale-shape probe on a
 * snapshot with no token list.
 */

import {
  designAddress,
  normalizationSince,
} from "../src/providers/figma/index.mjs"

describe("designAddress — file key edges", () => {
  it("is null for an empty file key", () => {
    expect(designAddress({ fileKey: "", nodeId: "1:2" })).toBeNull()
  })

  it("is null for a non-string file key", () => {
    expect(designAddress({ fileKey: 7, nodeId: "1:2" })).toBeNull()
  })

  it("resolves a well-formed address", () => {
    expect(designAddress({ fileKey: "FileKey0001", nodeId: "1-2" })).toBe(
      "FileKey0001:1:2",
    )
  })
})

describe("normalizationSince.tokens.staleShape", () => {
  const { staleShape } = normalizationSince.tokens

  it("is false for a missing snapshot or one with no tokens", () => {
    expect(staleShape(undefined)).toBe(false)
    expect(staleShape({})).toBe(false)
  })

  it("is true for a TIMING token still carrying a bare number", () => {
    expect(staleShape({ tokens: [{ resolvedType: "TIMING", value: 2 }] })).toBe(
      true,
    )
    expect(
      staleShape({ tokens: [{ resolvedType: "TIMING", value: "2s" }] }),
    ).toBe(false)
  })
})
