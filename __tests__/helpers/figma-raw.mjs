/**
 * figma-raw.mjs — raw tool responses in the shapes read from real Figma files,
 * shared by the suites of the normalizer and of `ingest`.
 */

/** A component set with one VARIANT property. */
export const EYEBROW = {
  name: "Eyebrow",
  nodeId: "41:250",
  type: "COMPONENT_SET",
  pageId: "1:37",
  pageName: "Eyebrow",
  hasVariants: true,
  properties: {
    size: {
      name: "size",
      type: "VARIANT",
      key: "size",
      variantOptions: ["lg", "sm"],
      defaultValue: "lg",
    },
  },
  childInstanceTags: [],
  instanceCount: 0,
  dependencies: [],
  assetKey: "578097e9b76869a67e572a1ce9729e49ec8a0b31",
}

// The shapes below are the LIVE ones, read out of the two connected Figma
// files (2026-09-17): a color variable whose alias has its opacity bound to a
// FLOAT variable stores `{color, opacity}` per mode, resolves to `null` in the
// tool's own `resolvedValuesByMode`, and both halves alias variables in
// ANOTHER file — by `VariableID:<that variable's key>/<local part>`, where the
// local part is not the target's own id.
export const WEB_VARIABLES = {
  data: {
    variables: [
      {
        id: "VariableID:503:3",
        name: "bg/scrim/default",
        key: "d7a2d6a5e95ba0a3c73dccad2180f8c2dfcbb213",
        resolvedType: "COLOR",
        valuesByMode: {
          "1:0": {
            color: {
              type: "VARIABLE_ALIAS",
              id: "VariableID:84b565bff05faca753d0366c5621c39a55fd2fd0/3312:466",
            },
            opacity: { type: "VARIABLE_ALIAS", id: "VariableID:1034:2901" },
          },
        },
        resolvedValuesByMode: { dark: { value: null } },
        variableCollectionId: "VariableCollectionId:1:2",
      },
      {
        id: "VariableID:1034:2901",
        name: "opacity/scrim",
        key: "09be25cda8b773882fb89a476e7e05a4ff463f9d",
        resolvedType: "FLOAT",
        valuesByMode: {
          "440:2": {
            type: "VARIABLE_ALIAS",
            id: "VariableID:82ca732192b29b454c7196383741a16b89281d75/3263:143",
          },
        },
        variableCollectionId: "VariableCollectionId:440:10",
      },
    ],
    variableCollections: [
      {
        id: "VariableCollectionId:1:2",
        name: "theme",
        defaultModeId: "1:0",
        modes: [{ modeId: "1:0", name: "dark" }],
      },
      {
        id: "VariableCollectionId:440:10",
        name: "static",
        defaultModeId: "440:2",
        modes: [{ modeId: "440:2", name: "Mode 1" }],
      },
    ],
  },
}

/** The file `WEB_VARIABLES` takes both halves from. */
export const GLOBAL_VARIABLES = {
  data: {
    variables: [
      {
        id: "VariableID:3312:14",
        name: "color/black/100",
        key: "84b565bff05faca753d0366c5621c39a55fd2fd0",
        resolvedType: "COLOR",
        valuesByMode: { "1785:2": { r: 0, g: 0, b: 0, a: 1 } },
        variableCollectionId: "VariableCollectionId:1785:1296",
      },
      {
        id: "VariableID:2121:380",
        name: "opacity/90",
        key: "82ca732192b29b454c7196383741a16b89281d75",
        resolvedType: "FLOAT",
        valuesByMode: { "1785:2": 90 },
        variableCollectionId: "VariableCollectionId:1785:1296",
      },
    ],
    variableCollections: [
      {
        id: "VariableCollectionId:1785:1296",
        name: "base",
        defaultModeId: "1785:2",
        modes: [{ modeId: "1785:2", name: "Value" }],
      },
    ],
  },
}
