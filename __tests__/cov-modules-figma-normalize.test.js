/**
 * cov-modules-figma-normalize.test.js — the edges of
 * `src/providers/figma/normalize.mjs` the main normalize suite does not
 * reach: malformed property definitions, unusual raw variable values, color
 * plus opacity pairs that cannot resolve, the cross-file index's guards,
 * paged variables, text style measures, and malformed bindings results.
 */

import {
  censusBindingsFromExecuteResult,
  censusBindingsFromRaw,
  censusComponentsFromRaw,
  censusTokensFromRaw,
  combineVariablePages,
  componentProps,
  indexTokens,
  variablePageOf,
} from "../src/providers/figma/normalize.mjs"

const COLLECTION = {
  id: "C1",
  name: "Colors",
  defaultModeId: "m1",
  modes: [
    { modeId: "m1", name: "Light" },
    { modeId: "m2", name: "Dark" },
  ],
}

const variables = (list, collections = [COLLECTION]) =>
  censusTokensFromRaw(
    { variables: list, variableCollections: collections },
    { tool: "figma_get_variables" },
  )

const alias = id => ({ type: "VARIABLE_ALIAS", id })

describe("censusComponentsFromRaw — property definitions", () => {
  it("drops a definition with no string key or no string name", () => {
    const { components } = censusComponentsFromRaw("F", [
      {
        type: "COMPONENT",
        nodeId: "1:2",
        name: "Widget",
        properties: {
          a: { type: "TEXT", name: "Label" },
          b: { type: "TEXT", key: "b" },
          c: { type: "BOOLEAN", key: "c", name: "Shown" },
        },
      },
    ])
    expect(components).toHaveLength(1)
    expect(components[0].propertyDefinitions).toEqual({
      c: { type: "BOOLEAN", name: "Shown" },
    })
  })
})

describe("componentProps — unmapped types and ties", () => {
  it("skips a property type with no engine equivalent and keeps same-name props", () => {
    expect(
      componentProps({
        propertyDefinitions: {
          a: { name: "x", type: "TEXT" },
          b: { name: "x", type: "BOOLEAN" },
          c: { name: "swap", type: "INSTANCE_SWAP" },
        },
      }),
    ).toEqual([
      { name: "x", type: "string" },
      { name: "x", type: "boolean" },
    ])
  })
})

describe("censusTokensFromRaw — raw variable values", () => {
  it("renders a color with no alpha channel as opaque", () => {
    const { tokens } = variables([
      {
        id: "V:1",
        name: "color/red",
        resolvedType: "COLOR",
        variableCollectionId: "C1",
        valuesByMode: { m1: { r: 1, g: 0, b: 0 } },
      },
    ])
    expect(tokens).toEqual([
      expect.objectContaining({
        name: "color/red",
        value: "#FF0000",
        collection: "Colors",
      }),
    ])
  })

  it("skips a color with a non-numeric channel, a null color, a non-finite duration and no mode map", () => {
    const result = variables([
      {
        id: "V:1",
        name: "color/bad",
        resolvedType: "COLOR",
        variableCollectionId: "C1",
        valuesByMode: { m1: { r: "x", g: 0, b: 0 } },
      },
      {
        id: "V:2",
        name: "color/null",
        resolvedType: "COLOR",
        variableCollectionId: "C1",
        valuesByMode: { m1: null },
      },
      {
        id: "V:3",
        name: "duration/bad",
        resolvedType: "TIMING",
        variableCollectionId: "C1",
        valuesByMode: { m1: Number.NaN },
      },
      {
        id: "V:4",
        name: "size/none",
        resolvedType: "FLOAT",
        variableCollectionId: "C1",
        valuesByMode: null,
      },
      {
        id: "V:5",
        name: "size/null",
        resolvedType: "FLOAT",
        variableCollectionId: "C1",
        valuesByMode: { m1: null },
      },
    ])
    expect(result.tokens).toEqual([])
    expect(result.skipped).toBe(5)
  })

  it("keys a mode its collection does not name by its id, and takes the first mode with no collection", () => {
    const { tokens } = variables(
      [
        {
          id: "V:1",
          name: "size/sm",
          resolvedType: "FLOAT",
          variableCollectionId: "missing",
          valuesByMode: { mX: 4 },
        },
      ],
      [],
    )
    expect(tokens).toEqual([
      {
        name: "size/sm",
        kind: "variable",
        value: "4",
        resolvedType: "FLOAT",
        values: { mX: 4 },
        defaultMode: "mX",
      },
    ])
  })

  it("falls back to the alias itself when its resolved value has no typed form", () => {
    const result = variables([
      {
        id: "V:bad",
        name: "color/bad",
        resolvedType: "COLOR",
        variableCollectionId: "C1",
        valuesByMode: { m1: { r: "x", g: 0, b: 0 } },
      },
      {
        id: "V:ref",
        name: "color/ref",
        resolvedType: "COLOR",
        variableCollectionId: "C1",
        valuesByMode: { m1: alias("V:bad") },
      },
    ])
    expect(result.tokens).toEqual([])
    expect(result.skipped).toBe(2)
  })

  it("reads a payload that is no variables list as invalid when the tool says variables", () => {
    expect(
      censusTokensFromRaw({ foo: 1 }, { tool: "figma_get_variables" }),
    ).toEqual({ tokens: [], skipped: 0, payloadValid: false })
    expect(
      censusTokensFromRaw({ foo: 1 }, { tool: "figma_get_text_styles" }),
    ).toEqual({ tokens: [], skipped: 0, payloadValid: false })
  })
})

describe("censusTokensFromRaw — color plus opacity pairs", () => {
  const pair = (name, raw) => ({
    id: `V:${name}`,
    name,
    resolvedType: "COLOR",
    variableCollectionId: "C1",
    valuesByMode: { m1: raw },
  })

  it("reports an opacity alias cycle as unresolved", () => {
    const result = variables([
      {
        id: "V:a",
        name: "opacity/a",
        resolvedType: "FLOAT",
        variableCollectionId: "C1",
        valuesByMode: { m1: alias("V:b") },
      },
      {
        id: "V:b",
        name: "opacity/b",
        resolvedType: "FLOAT",
        variableCollectionId: "C1",
        valuesByMode: { m1: alias("V:a") },
      },
      pair("bg/scrim", { color: { r: 0, g: 0, b: 0 }, opacity: alias("V:a") }),
    ])
    expect(result.unresolved.map(entry => entry.name)).toEqual(["bg/scrim"])
    expect(result.tokens.map(token => token.name)).not.toContain("bg/scrim")
  })

  it("reports a color half that is not a color, or has a non-numeric channel, as unresolved", () => {
    const result = variables([
      pair("bg/word", { color: "red", opacity: 50 }),
      pair("bg/nan", { color: { r: "x", g: 0, b: 0 }, opacity: 50 }),
    ])
    expect(result.unresolved.map(entry => entry.name)).toEqual([
      "bg/nan",
      "bg/word",
    ])
  })

  it("treats a color half with no alpha as opaque before applying the opacity", () => {
    const { tokens } = variables([
      pair("bg/half", { color: { r: 1, g: 1, b: 1 }, opacity: 50 }),
    ])
    expect(tokens[0].value).toBe("#FFFFFF80")
  })

  it("names the alias by its id when the aliased color has no name", () => {
    const result = variables([
      {
        id: "V:c",
        resolvedType: "COLOR",
        variableCollectionId: "C1",
        valuesByMode: { m1: { r: 0, g: 0, b: 1 } },
      },
      {
        id: "V:p",
        name: "bg/blue",
        resolvedType: "COLOR",
        variableCollectionId: "C1",
        valuesByMode: {
          m1: { color: alias("V:c"), opacity: 100 },
          m2: { color: alias("V:c"), opacity: 100 },
        },
      },
    ])
    expect(result.tokens).toEqual([
      expect.objectContaining({
        name: "bg/blue",
        value: "#0000FF",
        values: { Light: "#0000FF", Dark: "#0000FF" },
        aliasOf: "V:c",
      }),
    ])
    expect(result.skipped).toBe(1)
  })
})

describe("indexTokens — guards", () => {
  it("answers nothing with no payloads", () => {
    const index = indexTokens(undefined)
    expect(index.valueById.get("VariableID:k/1:2")).toBeUndefined()
  })

  it("indexes bare payloads by key, first wins, and skips what it cannot key", () => {
    const index = indexTokens([
      {
        variables: [
          { id: 9, key: "k0", name: "no/id", valuesByMode: { m: 1 } },
          { id: "V:1", name: "no/key", valuesByMode: { m: 2 } },
          { id: "V:2", key: "", name: "empty/key", valuesByMode: { m: 3 } },
          { id: "V:3", key: "k3", name: "first", valuesByMode: { m: 4 } },
          { id: "V:4", key: "k3", name: "second", valuesByMode: { m: 5 } },
          { id: "V:5", key: "k5", valuesByMode: null },
        ],
      },
    ])
    expect(index.valueById.get("VariableID:k0/1:1")).toBeUndefined()
    expect(index.valueById.get("VariableID:k3/1:1")).toBe(4)
    expect(index.nameById.get("VariableID:k3/1:1")).toBe("first")
    expect(index.valueById.get("VariableID:k5/1:1")).toBeUndefined()
    expect(index.nameById.get("VariableID:k5/1:1")).toBeUndefined()
    expect(index.valueById.get(42)).toBeUndefined()
    expect(index.valueById.get("VariableID:k3")).toBeUndefined()
  })
})

describe("variable pages", () => {
  it("is not a page when the current page is below 1", () => {
    expect(
      variablePageOf({ pagination: { currentPage: 0, totalPages: 2 } }),
    ).toBeNull()
  })

  it("joins top-level pages, ignores a repeated page and one with no variable list", () => {
    const page = (n, extra) => ({
      rawPath: `raw/p${n}.json`,
      envelope: {
        tool: "figma_get_variables",
        fileKey: "F",
        payload: { pagination: { currentPage: n, totalPages: 3 }, ...extra },
      },
    })
    const { list, skipped } = combineVariablePages([
      page(1, {
        variables: [{ id: "V:1" }],
        variableCollections: [COLLECTION],
      }),
      page(1, { variables: [{ id: "V:dup" }] }),
      page(2, { variableCollections: [COLLECTION] }),
      page(3, { variables: [{ id: "V:3" }] }),
    ])
    expect(skipped).toEqual([])
    expect(list).toHaveLength(1)
    expect(list[0].rawPath).toBe("raw/p1.json, raw/p2.json, raw/p3.json")
    const { data } = list[0].envelope.payload
    expect(data.variables.map(v => v.id)).toEqual(["V:1", "V:3"])
    expect(data.variableCollections).toEqual([COLLECTION])
    expect(list[0].envelope.payload.pagination).toBeUndefined()
  })
})

describe("text styles — measures and skips", () => {
  it("renders percent, pixel and unitless measures, and skips an unsized or unnamed style", () => {
    const result = censusTokensFromRaw(
      {
        styles: [
          {
            name: "body",
            fontFamily: "Sans",
            fontStyle: "Regular",
            fontSize: 16,
            lineHeight: { value: 150, unit: "PERCENT" },
            letterSpacing: { value: 1, unit: "PIXELS" },
          },
          {
            name: "caption",
            fontFamily: "Sans",
            fontStyle: "Regular",
            fontSize: 12,
            lineHeight: { value: 2, unit: "EM" },
          },
          { name: "broken", fontSize: "big" },
          { name: "", fontSize: 12 },
        ],
      },
      { tool: "figma_get_text_styles" },
    )
    expect(result.skipped).toBe(2)
    expect(result.tokens.map(token => token.value)).toEqual([
      'Font(family: "Sans", style: Regular, size: 16, lineHeight: 150%, letterSpacing: 1px)',
      'Font(family: "Sans", style: Regular, size: 12, lineHeight: 2, letterSpacing: auto)',
    ])
  })
})

describe("censusBindingsFromRaw — names and combinations", () => {
  it("ignores a non-object binding value and variant names that are not assignments", () => {
    const result = censusBindingsFromRaw({
      id: "1:2",
      boundVariables: { fill: { name: "color/a" }, width: 5 },
      children: [
        { name: "size=sm, loose" },
        { name: "__proto__=x" },
        { name: "size=sm" },
      ],
    })
    expect(result).toEqual({
      usedVars: ["color/a"],
      variantCombinations: [{ size: "sm" }],
      payloadValid: true,
    })
  })
})

describe("censusBindingsFromExecuteResult — malformed results", () => {
  it("states a failed run with no error text", () => {
    expect(censusBindingsFromExecuteResult({ success: false })).toEqual({
      entries: [],
      payloadValid: false,
      error: "the script failed",
    })
  })

  it("is not a result document when its keys are not node ids", () => {
    expect(censusBindingsFromExecuteResult({ foo: {} })).toEqual({
      entries: [],
      payloadValid: false,
    })
  })

  it("names a non-object per-node result and reads non-list fields as empty", () => {
    expect(
      censusBindingsFromExecuteResult({
        "1:2": null,
        "1:3": [1],
        "1:4": { usedVars: "nope", unresolved: "nope", variantChildren: 3 },
      }),
    ).toEqual({
      entries: [
        { nodeId: "1:2", error: "not a per-node result object" },
        { nodeId: "1:3", error: "not a per-node result object" },
        { nodeId: "1:4", usedVars: [], variantCombinations: [] },
      ],
      payloadValid: true,
    })
  })
})
