/**
 * cov-cmd-impact.test.js — the `design-delta impact` answers
 * `cli-impact.test.js` does not reach: an ambiguous component name, a
 * component nothing imports, a token census that could not run, and two
 * references to one token inside the same file.
 */

import { rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { runImpact } from "../src/cli/commands/impact.mjs"
import {
  createSyntheticProject,
  SYNTHETIC_PATHS,
} from "./helpers/synthetic-project.mjs"

function capture() {
  const out = []
  const err = []
  return {
    io: {
      stdout: { write: chunk => out.push(String(chunk)) },
      stderr: { write: chunk => err.push(String(chunk)) },
    },
    out: () => out.join(""),
    err: () => err.join(""),
  }
}

async function impact(project, argv) {
  const c = capture()
  const code = await runImpact(argv, {
    io: c.io,
    globalOpts: { config: project.configPath },
  })
  return { code, stdout: c.out(), stderr: c.err() }
}

async function withProject(overrides, fn) {
  const project = createSyntheticProject(overrides)
  try {
    return await fn(project)
  } finally {
    project.cleanup()
  }
}

describe("impact — component entity", () => {
  it("refuses to guess when two component files share the name", async () => {
    await withProject(
      {
        components: [
          {
            name: "sample-chip",
            dir: "sample-chip",
            tsx: "export function SampleChip() { return null }\n",
          },
          {
            name: "sample-chip",
            dir: "legacy",
            tsx: "export function SampleChip() { return null }\n",
          },
        ],
      },
      async project => {
        const { code, stdout, stderr } = await impact(project, ["SampleChip"])
        expect(code).toBe(1)
        expect(stdout).toBe("")
        expect(stderr).toBe(
          `design-delta impact: "SampleChip" matches more than one file, refusing to guess:\n` +
            `  ${join(project.root, SYNTHETIC_PATHS.componentsDir, "legacy/sample-chip.tsx")}\n` +
            `  ${join(project.root, SYNTHETIC_PATHS.componentsDir, "sample-chip/sample-chip.tsx")}\n`,
        )
      },
    )
  })

  it("says nothing references a component no other file imports", async () => {
    await withProject(
      {
        components: [
          {
            name: "sample-chip",
            dir: "sample-chip",
            tsx: "export function SampleChip() { return null }\n",
          },
        ],
      },
      async project => {
        const text = await impact(project, ["SampleChip"])
        expect(text.code).toBe(0)
        expect(text.stdout).toBe(
          'nothing under the scanned tree references "SampleChip"\n',
        )

        const json = await impact(project, ["SampleChip", "--json"])
        expect(JSON.parse(json.stdout)).toEqual({
          command: "impact",
          entity: "SampleChip",
          kind: "component",
          file: `${SYNTHETIC_PATHS.componentsDir}/sample-chip/sample-chip.tsx`,
          usedBy: [],
        })
      },
    )
  })
})

describe("impact — token entity", () => {
  it("exits 1 with the census's own reason when the tokens file is missing", async () => {
    await withProject({}, async project => {
      rmSync(project.paths.tokensFile)
      const { code, stdout, stderr } = await impact(project, ["acme.color.fg"])
      expect(code).toBe(1)
      expect(stdout).toBe("")
      expect(stderr).toBe(
        `design-delta impact: no tokens file at ${SYNTHETIC_PATHS.tokensFile}\n`,
      )
    })
  })

  it("orders two references in one file by line", async () => {
    await withProject({}, async project => {
      const styles = join(
        project.paths.components.badge.dir,
        "badge.styles.scss",
      )
      writeFileSync(
        styles,
        ".badge {\n  color: var(--acme-color-fg);\n  border-color: var(--acme-color-fg);\n}\n",
      )
      const { code, stdout } = await impact(project, [
        "acme.color.fg",
        "--json",
      ])
      expect(code).toBe(0)
      const badge = `${SYNTHETIC_PATHS.componentsDir}/badge/badge.styles.scss`
      const field = `${SYNTHETIC_PATHS.componentsDir}/field/field.styles.scss`
      expect(JSON.parse(stdout).usedBy).toEqual([
        { file: badge, line: 2 },
        { file: badge, line: 3 },
        { file: field, line: 2 },
      ])
    })
  })
})
