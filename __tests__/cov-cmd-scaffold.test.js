/**
 * cov-cmd-scaffold.test.js — the `design-delta scaffold` paths
 * `cli-scaffold.test.js` does not reach: a component exported with no name,
 * contract files that do not parse or declare no id, a project with no
 * styles suffix, a style file beside a component that renders nothing, and
 * the two ways the final write can fail (a dangling link already at the
 * output path; a name the filesystem will not take).
 */

import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { runScaffold } from "../src/cli/commands/scaffold.mjs"
import { SYNTHETIC_PATHS } from "./helpers/synthetic-project.mjs"
import {
  runCommand,
  withSyntheticProjectOutside,
} from "./helpers/cli-capture.mjs"

const scaffold = (project, argv) =>
  runCommand(runScaffold, argv, { config: project.configPath })

const withProject = (overrides, fn) =>
  withSyntheticProjectOutside(fn, overrides)

const NAMED_TSX = `export type SampleCardProps = { label: string }
export function SampleCard({ label }: SampleCardProps) {
  return <span>{label}</span>
}
`

function readContract(project, id) {
  return JSON.parse(
    readFileSync(join(project.paths.contractsDir, `${id}.spec.json`), "utf8"),
  )
}

describe("scaffold --uncontracted — a component with no exported name", () => {
  it("titles the contract from its file name", async () => {
    await withProject(
      {
        components: [
          {
            name: "sample-card",
            tsx: `export type Props = { label: string }
export default function ({ label }: Props) {
  return <span>{label}</span>
}
`,
          },
        ],
      },
      async project => {
        const { code, stdout } = await scaffold(project, [
          "--uncontracted",
          "--json",
        ])
        expect(code).toBe(0)
        const [record] = JSON.parse(stdout)
        expect(record.title).toBe("SampleCard")
        expect(record.id).toBe("sample-card")
        expect(readContract(project, "sample-card").title).toBe("SampleCard")
      },
    )
  })
})

describe("scaffold — contract files already on disk", () => {
  it("ignores one that does not parse and one that declares no id", async () => {
    await withProject(
      { components: [{ name: "sample-card", tsx: NAMED_TSX }] },
      async project => {
        mkdirSync(project.paths.contractsDir, { recursive: true })
        writeFileSync(
          join(project.paths.contractsDir, "broken.spec.json"),
          "{ not json",
        )
        writeFileSync(join(project.paths.contractsDir, "list.spec.json"), "[]")
        const { code, stderr } = await scaffold(project, ["SampleCard"])
        expect(stderr).toBe("")
        expect(code).toBe(0)
        expect(readContract(project, "sample-card").id).toBe("sample-card")
      },
    )
  })
})

describe("scaffold — styles", () => {
  it("drafts no styles when the path on the suffix is not a readable file (#223)", async () => {
    await withProject(
      { components: [{ name: "sample-card", tsx: NAMED_TSX }] },
      async project => {
        mkdirSync(
          join(
            project.paths.components["sample-card"].dir,
            "sample-card.styles.scss",
          ),
        )
        const { code, stdout } = await scaffold(project, [
          "SampleCard",
          "--json",
        ])
        expect(code).toBe(0)
        expect(JSON.parse(stdout).stylesFile).toBeUndefined()
        expect(readContract(project, "sample-card").styles).toBeUndefined()
      },
    )
  })

  it("drafts no styles when the project configures no styles suffix", async () => {
    await withProject(
      {
        conventions: { stylesSuffix: "" },
        components: [{ name: "sample-card", tsx: NAMED_TSX }],
      },
      async project => {
        const { code, stdout } = await scaffold(project, [
          "SampleCard",
          "--json",
        ])
        expect(code).toBe(0)
        const record = JSON.parse(stdout)
        expect(record.stylesFile).toBeUndefined()
        expect(record.styleElementCount).toBe(0)
        const contract = readContract(project, "sample-card")
        expect(contract.styles).toBeUndefined()
        expect(contract.sources.code.styles).toBeUndefined()
      },
    )
  })

  it("names the style file but drafts no styles when there is no anatomy to key them off", async () => {
    await withProject(
      {
        components: [
          {
            name: "sample-card",
            tsx: `export type SampleCardProps = { label: string }
export function SampleCard({ label }: SampleCardProps) {
  return null
}
`,
            styles: ".sampleCard {\n  color: red;\n}\n",
          },
        ],
      },
      async project => {
        const { code, stdout } = await scaffold(project, [
          "SampleCard",
          "--json",
        ])
        expect(code).toBe(0)
        const record = JSON.parse(stdout)
        expect(record.anatomyNodeCount).toBe(0)
        expect(record.stylesFile).toBe(
          `${SYNTHETIC_PATHS.componentsDir}/sample-card/sample-card.styles.scss`,
        )
        expect(record.styleElementCount).toBe(0)
        const contract = readContract(project, "sample-card")
        expect(contract.anatomy).toBeUndefined()
        expect(contract.styles).toBeUndefined()
      },
    )
  })
})

describe("scaffold — the write itself", () => {
  it("never writes through a dangling link already at the output path", async () => {
    await withProject(
      { components: [{ name: "sample-card", tsx: NAMED_TSX }] },
      async project => {
        mkdirSync(project.paths.contractsDir, { recursive: true })
        const output = join(project.paths.contractsDir, "sample-card.spec.json")
        symlinkSync(join(project.root, "nowhere.json"), output)
        const { code, stdout, stderr } = await scaffold(project, ["SampleCard"])
        expect(code).toBe(1)
        expect(stdout).toBe("")
        expect(stderr).toBe(
          `design-delta scaffold: ${SYNTHETIC_PATHS.contractsDir}/sample-card.spec.json already exists — remove it first, scaffold never overwrites\n`,
        )
      },
    )
  })

  it("throws a write error that is not an existing file", async () => {
    // The kebab-cased id is longer than the PascalCase name, so a component
    // file whose own name fits drafts a contract name the filesystem refuses.
    const name = "Ab".repeat(110)
    await withProject(
      {
        components: [
          {
            name,
            dir: "long",
            tsx: `export type P = { label: string }
export function ${name}({ label }: P) {
  return <span>{label}</span>
}
`,
          },
        ],
      },
      async project => {
        await expect(scaffold(project, [name])).rejects.toMatchObject({
          code: "ENAMETOOLONG",
        })
      },
    )
  })
})
