/**
 * cli-audit.mjs — what `cli-audit.test.js` and `cli-staged.test.js` share:
 * the `audit` and `verify` runs against a synthetic project, and the design
 * snapshots and drift both suites assert on.
 */

import { runMain } from "./cli-capture.mjs"
import { SYNTHETIC_FILE_KEYS } from "./synthetic-project.mjs"

// `design-delta audit <flags> --config <the project's config>`.
export const audit = (project, ...flags) =>
  runMain(["audit", ...flags, "--config", project.configPath])

// The same run with its stdout parsed; the flags carry `--json`.
export async function auditJson(project, ...flags) {
  const result = await audit(project, ...flags)
  return { ...result, payload: JSON.parse(result.stdout) }
}

// `design-delta verify <flags> --config <the project's config>`.
export const verify = (project, ...flags) =>
  runMain(["verify", ...flags, "--config", project.configPath])

// Every finding's rule id, in report order.
export const ruleIds = payload =>
  payload.findings.map(finding => finding.ruleId)

// The synthetic fixture's one deliberate code-side drift: the badge contract
// declares a "lg" size the component does not ship.
export const BADGE_SIZE_DRIFT = {
  ruleId: "components/enum-values-mismatch",
  entity: "badge",
  data: {
    prop: "size",
    added: [],
    removed: ["lg"],
    subject: { prop: "size" },
  },
}

// A design component no contract maps, for `coverage/design-only`.
export const orphanDesignComponent = () => ({
  fileKey: SYNTHETIC_FILE_KEYS.components,
  nodeId: "99:99",
  name: "Orphan",
  type: "COMPONENT",
  treeHash: "orphan-v1",
})

// Project overrides: a figma provider whose snapshot holds only the orphan.
export const orphanDesignOverrides = () => ({
  design: { provider: "figma" },
  designComponents: { components: [orphanDesignComponent()] },
})

// Project overrides: a figma provider whose `Field` variant set carries a
// `Ghost` text layer the contract's anatomy does not declare. A variant
// set's children are its variants (issue #658).
export const ghostLayerDesignOverrides = () => ({
  design: { provider: "figma" },
  designComponents: {
    components: [
      {
        fileKey: SYNTHETIC_FILE_KEYS.components,
        nodeId: "10:20",
        name: "Field",
        type: "COMPONENT_SET",
        treeHash: "field-layers-v1",
        layers: {
          name: "Field",
          type: "container",
          children: [
            {
              name: "tone=neutral",
              type: "container",
              children: [{ name: "Ghost", type: "text" }],
            },
          ],
        },
      },
    ],
  },
})
