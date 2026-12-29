/**
 * scaffold-shared-class.test.js: a class two props could own is drafted for
 * neither, so a scaffolded contract audits with no `styles/variant-unmapped`.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { runAudit } from "../src/cli/commands/audit.mjs"
import { runScaffold } from "../src/cli/commands/scaffold.mjs"
import { SYNTHETIC_PATHS } from "./helpers/synthetic-project.mjs"
import { runCommand, withSyntheticProject } from "./helpers/cli-capture.mjs"

// `size` and `gap` both have the value `sm`, and `lg` is only `size`'s. The
// boolean `md` is written as `.md`, as `gap: "md"` is.
const TSX = `export type ChipProps = {
  label: string
  size?: "sm" | "lg"
  gap?: "sm" | "md"
  md?: boolean
}

export function Chip({ label }: ChipProps) {
  return (
    <button className="acmeChip">
      <span>{label}</span>
    </button>
  )
}
`

// The styles scaffold drafts for a chip with this stylesheet, and the rules
// the drafted contract's first styles audit reports.
async function scaffoldThenAudit(styles) {
  let result
  await withSyntheticProject(
    async project => {
      const opts = { config: project.configPath }
      expect((await runCommand(runScaffold, ["Chip"], opts)).code).toBe(0)
      const file = join(
        project.root,
        SYNTHETIC_PATHS.contractsDir,
        "chip.spec.json",
      )
      const audit = await runCommand(runAudit, ["--styles", "--json"], opts)
      expect(audit.code).toBe(0)
      result = {
        styles: JSON.parse(readFileSync(file, "utf8")).styles,
        rules: JSON.parse(audit.stdout)
          .findings.filter(({ entity }) => entity.startsWith("chip"))
          .map(({ ruleId }) => ruleId),
      }
    },
    {
      components: [
        { name: "chip", dir: "chip", tsx: TSX, styles, contract: undefined },
      ],
    },
  )
  return result
}

const whensOf = element => (element?.variants ?? []).map(({ when }) => when)

describe("scaffold — a class two props could own (#312)", () => {
  it("drafts no variant for it, and still drafts the class one prop owns", async () => {
    const { styles, rules } = await scaffoldThenAudit(
      `.acmeChip { padding: 4px; &.sm { padding: 2px; } &.lg { padding: 8px; } }`,
    )
    expect(rules).not.toContain("styles/variant-unmapped")
    expect(whensOf(styles.root)).toEqual([{ size: "lg" }])
  })

  it("drafts no variant for a class a boolean prop could own too", async () => {
    const { styles } = await scaffoldThenAudit(
      `.acmeChip { padding: 4px; &.md { padding: 2px; } &.lg { padding: 8px; } }`,
    )
    expect(whensOf(styles.root)).toEqual([{ size: "lg" }])
  })

  it("drafts both props where each has a class of its own", async () => {
    const { styles, rules } = await scaffoldThenAudit(
      `.acmeChip { padding: 4px; &.sm { padding: 2px; } &.gapSm { padding: 1px; } }`,
    )
    expect(rules).not.toContain("styles/variant-unmapped")
    expect(whensOf(styles.root)).toEqual([{ gap: "sm" }, { size: "sm" }])
  })

  // The child's only rule is under the shared class, so it is the child's
  // base, as the styles check reads it, and its binding is drafted there.
  it("drafts the base from it for a child styled only under it", async () => {
    const { styles, rules } = await scaffoldThenAudit(
      `.acmeChip { padding: 4px; &.sm { .span { color: var(--acme-color-fg); } } }`,
    )
    expect(rules).not.toContain("styles/variant-unmapped")
    expect(rules).not.toContain("styles/binding-unexpected")
    expect(styles.span.variants).toBeUndefined()
    expect(styles.span.base).toBeDefined()
  })
})
