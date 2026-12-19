/**
 * cov-cmd-lint.test.js — the `design-delta lint` gates and renderings
 * `cli-lint.test.js` and `lint-*.test.js` do not reach through the command:
 * a token census that could not run, the ramp check, contract lint with no
 * name case, design naming with one pattern and an unusable snapshot, `--rule`
 * matching on a delegated rule's own id, and the human renderer's empty and
 * exempted cases.
 */

import { rmSync, writeFileSync } from "node:fs"

import { run } from "../src/cli/main.mjs"
import {
  createSyntheticProject,
  SYNTHETIC_PATHS,
} from "./helpers/synthetic-project.mjs"
import { listProviders } from "../src/providers/index.mjs"

// The one provider the engine ships, by its own registry key — so no
// design tool is named here.
const PROVIDER = listProviders()[0]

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

async function lint(project, argv = []) {
  const c = capture()
  const cwd = process.cwd()
  process.chdir(project.root)
  try {
    const code = await run(
      ["--config", project.configPath, "lint", ...argv],
      c.io,
    )
    return { code, stdout: c.out(), stderr: c.err() }
  } finally {
    process.chdir(cwd)
  }
}

async function lintJson(project, argv = []) {
  const result = await lint(project, ["--json", ...argv])
  return { code: result.code, ...JSON.parse(result.stdout) }
}

async function withProject(overrides, fn) {
  const project = createSyntheticProject(overrides)
  try {
    return await fn(project)
  } finally {
    project.cleanup()
  }
}

describe("lint — token census", () => {
  it("states a missing tokens file and evaluates none of the token rules", async () => {
    await withProject(
      {
        lint: {
          vocabularies: [{ paths: ["acme.color"], values: ["fg"] }],
        },
      },
      async project => {
        rmSync(project.paths.tokensFile)
        const result = await lintJson(project)
        expect(result.code).toBe(0)
        expect(result.findings).toEqual([])
        expect(result.evaluatedRules).toEqual([])
        expect(result.diagnostics).toEqual([
          {
            code: "missing-tokens-file",
            message: `no tokens file at ${SYNTHETIC_PATHS.tokensFile}`,
          },
        ])

        const text = await lint(project)
        expect(text.stdout).toBe(
          "no lint findings\n\n0 error(s), 0 warn(s), 0 review(s)\n" +
            `  [missing-tokens-file] no tokens file at ${SYNTHETIC_PATHS.tokensFile}\n`,
        )
      },
    )
  })

  it("runs the ramp check when rampPaths is configured", async () => {
    await withProject(
      {
        lint: { rampPaths: ["acme.ramp"] },
        tokens: {
          acme: {
            ramp: {
              100: { $type: "color", $value: "#222222" },
              500: { $type: "color", $value: "#ffffff" },
              900: { $type: "color", $value: "#000000" },
            },
          },
        },
      },
      async project => {
        const result = await lintJson(project)
        expect(result.evaluatedRules).toContain("lint/ramp-not-monotonic")
        expect(
          result.findings.filter(f => f.ruleId === "lint/ramp-not-monotonic"),
        ).not.toEqual([])
      },
    )
  })
})

describe("lint — contracts", () => {
  it("with only enum vocabularies, evaluates the enum rule and not the name-case one", async () => {
    await withProject(
      {
        lint: {
          contracts: {
            enumVocabularies: [{ props: ["tone"], values: ["neutral"] }],
          },
        },
      },
      async project => {
        const result = await lintJson(project)
        expect(result.evaluatedRules).toContain("lint/contract-enum-invalid")
        expect(result.evaluatedRules).not.toContain("lint/contract-name-case")
      },
    )
  })
})

describe("lint — design naming", () => {
  it("states a pattern that does not compile as a config diagnostic", async () => {
    await withProject(
      {
        design: { provider: PROVIDER },
        lint: { designNames: { variablePattern: "(" } },
      },
      async project => {
        const result = await lintJson(project)
        const invalid = result.diagnostics.filter(
          d => d.code === "invalid-config",
        )
        expect(invalid).toHaveLength(1)
        expect(invalid[0].message).toMatch(
          /^lint\.designNames\.variablePattern is not a valid pattern: /,
        )
      },
    )
  })

  it("a component pattern alone, over a census that will not parse, checks nothing and says why", async () => {
    await withProject(
      {
        design: { provider: PROVIDER },
        lint: { designNames: { componentPattern: "^[A-Z]" } },
      },
      async project => {
        writeFileSync(project.paths.designComponentsFile, "{ not json")
        const result = await lintJson(project)
        expect(result.evaluatedRules).not.toContain("lint/design-name-invalid")
        const diagnostic = result.diagnostics.find(
          d => d.code === "design-side-unavailable",
        )
        expect(diagnostic.message).toMatch(
          /^design naming lint: design-components\.json is unreadable \(.+\) — design components names not checked$/,
        )
        // The variables snapshot was never read: no pattern asked for it.
        expect(
          result.diagnostics.filter(d => d.message.includes("design-tokens")),
        ).toEqual([])
      },
    )
  })

  it("a variable pattern alone, with no tokens snapshot, says it is not present", async () => {
    await withProject(
      {
        design: { provider: PROVIDER },
        lint: { designNames: { variablePattern: "^[a-z]" } },
      },
      async project => {
        rmSync(project.paths.designTokensFile)
        const result = await lintJson(project)
        expect(result.evaluatedRules).not.toContain("lint/design-name-invalid")
        expect(result.diagnostics).toContainEqual({
          code: "design-side-unavailable",
          message:
            "design naming lint: design-tokens.json is not present — design variables names not checked",
        })
      },
    )
  })
})

describe("lint --rule", () => {
  it("matches a ported rule's finding by its rule id", async () => {
    await withProject(
      {
        lint: { vocabularies: [{ paths: ["acme.color"], values: ["fg"] }] },
      },
      async project => {
        const result = await lintJson(project, [
          "--rule",
          "lint/vocabulary-invalid",
        ])
        expect(result.findings.map(f => f.entity)).toEqual([
          "acme.color.bg",
          "acme.color.danger",
        ])
        expect(
          result.findings.every(f => f.ruleId === "lint/vocabulary-invalid"),
        ).toBe(true)
        expect(result.evaluatedRules).toEqual(["lint/vocabulary-invalid"])
      },
    )
  })

  it("matches a delegated finding by the rule id it carries", async () => {
    await withProject(
      {
        lint: { rules: { "core/valid-color": "error" } },
        tokens: { acme: { color: { broken: { $type: "color", $value: 42 } } } },
      },
      async project => {
        const all = await lintJson(project)
        const delegated = all.findings.filter(
          f => f.data?.rule === "core/valid-color",
        )
        expect(delegated).not.toEqual([])

        const narrowed = await lintJson(project, ["--rule", "core/valid-color"])
        expect(narrowed.findings).toEqual(delegated)
      },
    )
  })

  it("keeps a named rule that ran in the evaluated set, and prints no findings", async () => {
    await withProject({}, async project => {
      const json = await lintJson(project, [
        "--rule",
        "lint/tier-alias-inverted",
      ])
      expect(json.evaluatedRules).toEqual(["lint/tier-alias-inverted"])
      expect(json.findings).toEqual([])

      const text = await lint(project, ["--rule", "lint/tier-alias-inverted"])
      expect(text.code).toBe(0)
      expect(text.stdout).toBe(
        "no lint findings\n\n0 error(s), 0 warn(s), 0 review(s)\n",
      )
    })
  })
})

describe("lint — human output", () => {
  it("lists every exempted finding with its decision", async () => {
    await withProject(
      {
        lint: { vocabularies: [{ paths: ["acme.color"], values: ["fg"] }] },
        exemptions: { "lint/vocabulary-invalid": ["acme.color.danger"] },
      },
      async project => {
        const { code, stdout } = await lint(project)
        expect(code).toBe(0)
        expect(stdout).toBe(
          'warn   acme.color.bg  token "acme.color.bg" has leaf "bg", which is not in the configured vocabulary (fg)\n' +
            "\n" +
            "0 error(s), 1 warn(s), 0 review(s)\n" +
            "\n" +
            "DECISIONS — 1\n" +
            "  waived (1)\n" +
            "    acme.color.danger  lint/vocabulary-invalid\n",
        )
      },
    )
  })
})
