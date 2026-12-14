/**
 * cov-cmd-scaffold-unreadable-structure.test.js — `design-delta scaffold`
 * when the structural census fails outright (`ok: false`) for a component
 * whose props census read fine. Anatomy is never a refusal reason, so the
 * contract is still written, with no anatomy. Both censuses parse the same
 * file through the same finder, so no file on disk makes one fail and not
 * the other; the framework registry is wrapped so the structural reader
 * reports the failure.
 */

import { jest } from "@jest/globals"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import * as realFrameworks from "../src/sources/frameworks.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"

jest.unstable_mockModule("../src/sources/frameworks.mjs", () => ({
  ...realFrameworks,
  resolveFramework: config => ({
    ...realFrameworks.resolveFramework(config),
    extractJsxComponent: (_file, { label }) => ({
      ok: false,
      component: null,
      diagnostics: [
        {
          code: "typescript-error",
          file: label,
          message: `TypeScript could not process ${label}`,
        },
      ],
    }),
  }),
}))

const { runScaffold } = await import("../src/cli/commands/scaffold.mjs")

it("writes the contract without anatomy or styles", async () => {
  const project = createSyntheticProject({
    components: [
      {
        name: "sample-card",
        tsx: `export type SampleCardProps = { label: string }
export function SampleCard({ label }: SampleCardProps) {
  return <span>{label}</span>
}
`,
        styles: ".sampleCard {\n  color: red;\n}\n",
      },
    ],
  })
  try {
    const out = []
    const err = []
    const code = await runScaffold(["SampleCard", "--json"], {
      io: {
        stdout: { write: chunk => out.push(String(chunk)) },
        stderr: { write: chunk => err.push(String(chunk)) },
      },
      globalOpts: { config: project.configPath },
    })
    expect(err.join("")).toBe("")
    expect(code).toBe(0)
    const record = JSON.parse(out.join(""))
    expect(record.propCount).toBe(1)
    expect(record.anatomyNodeCount).toBe(0)
    expect(record.anatomyPartial).toBe(false)
    const contract = JSON.parse(
      readFileSync(
        join(project.paths.contractsDir, "sample-card.spec.json"),
        "utf8",
      ),
    )
    expect(contract.anatomy).toBeUndefined()
    expect(contract.styles).toBeUndefined()
    expect(Object.keys(contract.props)).toEqual(["label"])
  } finally {
    project.cleanup()
  }
})
