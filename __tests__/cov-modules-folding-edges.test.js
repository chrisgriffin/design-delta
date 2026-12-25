/**
 * cov-modules-folding-edges.test.js — `foldDesignName`'s skip paths: a rule
 * whose segment is out of range, a `when` naming neither test, and `{n^~}`
 * read at a segment its rule did not match.
 */

import { foldDesignName } from "../src/modules/token-folding.mjs"

describe("foldDesignName — rules that do not match", () => {
  it("skips a rule whose `when.index` is past the last segment", () => {
    const rules = {
      groups: {
        size: [
          { when: { index: 3, equals: "x" }, template: "never" },
          { when: { index: 0, equals: "md" }, template: "medium" },
        ],
      },
    }
    expect(foldDesignName("size/md", rules)).toBe("size.medium")
    expect(foldDesignName("size", rules)).toBeNull()
  })

  it("skips a `when` that names neither `equals` nor `endsWith`", () => {
    const rules = {
      groups: { size: [{ when: { index: 0 }, template: "{0}" }] },
    }
    expect(foldDesignName("size/md", rules)).toBeNull()
  })
})

describe("foldDesignName — {n^~} at a segment the rule did not match", () => {
  it("strips nothing when the rule matched another index", () => {
    const rules = {
      groups: {
        color: [
          { when: { index: 0, endsWith: "-vivid" }, template: "{1^~}.{0}" },
        ],
      },
    }
    expect(foldDesignName("color/blue-vivid/sky-vivid", rules)).toBe(
      "color.SkyVivid.blue-vivid",
    )
  })

  it("strips nothing when the rule matched by `equals`", () => {
    const rules = {
      groups: {
        color: [{ when: { index: 0, equals: "deep-sea" }, template: "{0^~}" }],
      },
    }
    expect(foldDesignName("color/deep-sea", rules)).toBe("color.DeepSea")
  })
})
