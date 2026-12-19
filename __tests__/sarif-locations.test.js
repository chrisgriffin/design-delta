/**
 * sarif-locations.test.js — a SARIF result names the file its finding came
 * from, every rule descriptor carries the rule's description, and `report`
 * puts lint findings in the log (issue #153).
 *
 * GitHub code scanning places a result on a PR diff only by a real file path,
 * so a uri that is a component id or a token path annotates nothing.
 */

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"

import { renderFindingsSarif } from "../src/core/report.mjs"
import { runReport } from "../src/cli/commands/report.mjs"
import { buildFullRuleRegistry } from "../src/cli/rule-registry.mjs"
import { createSyntheticProject } from "./helpers/synthetic-project.mjs"

function finding(overrides) {
  return {
    ruleId: "components/prop-missing",
    severity: "warn",
    surface: "components",
    side: "code",
    entity: "badge",
    message: "m",
    ...overrides,
  }
}

// A `paths.tokensFile` directory: each token's file, and no `tokensFile`,
// since a directory is never a uri.
const LOCATIONS = {
  contracts: { badge: "ui/badge/badge.tsx", "nav/menu": "ui/nav/menu.tsx" },
  tokens: { "brand.color.fg": "tokens/brand.json" },
}

function uriOf(log, index = 0) {
  return log.runs[0].results[index].locations[0].physicalLocation
}

function render(findings, options) {
  return JSON.parse(renderFindingsSarif(findings, options))
}

describe("SARIF locations (#153)", () => {
  it("a component finding's uri is its contract's code path", () => {
    const log = render([finding()], { locations: LOCATIONS })
    expect(uriOf(log)).toEqual({
      artifactLocation: { uri: "ui/badge/badge.tsx" },
    })
  })

  it("an element finding (`<id>.<element>`) resolves to its contract, the longest id first", () => {
    const log = render(
      [
        finding({ surface: "anatomy", entity: "badge.label" }),
        finding({ surface: "styles", entity: "nav/menu.item" }),
      ],
      {
        locations: {
          ...LOCATIONS,
          contracts: { ...LOCATIONS.contracts, nav: "ui/nav/nav.tsx" },
        },
      },
    )
    const uris = log.runs[0].results.map(
      r => r.locations[0].physicalLocation.artifactLocation.uri,
    )
    expect(uris.sort()).toEqual(["ui/badge/badge.tsx", "ui/nav/menu.tsx"])
  })

  it("an entity that only shares a prefix with a contract id does not resolve to it", () => {
    const log = render([finding({ entity: "badges" })], {
      locations: LOCATIONS,
    })
    expect(uriOf(log).artifactLocation.uri).toBe("badges")
  })

  it("a token finding's uri is the file the token is authored in, else the tokens file", () => {
    const log = render(
      [
        finding({
          ruleId: "tokens/token-untracked",
          surface: "tokens",
          entity: "--brand-stray",
        }),
      ],
      { locations: { ...LOCATIONS, tokens: {}, tokensFile: "tokens.json" } },
    )
    expect(uriOf(log).artifactLocation.uri).toBe("tokens.json")
  })

  it("a token finding in a tokens directory is never placed on the directory", () => {
    const log = render(
      [
        finding({
          ruleId: "tokens/token-unreferenced",
          surface: "tokens",
          entity: "brand.color.fg",
        }),
        finding({
          ruleId: "tokens/token-untracked",
          surface: "tokens",
          entity: "--brand-stray",
        }),
      ],
      { locations: LOCATIONS },
    )
    const byRule = Object.fromEntries(
      log.runs[0].results.map(r => [
        r.ruleId,
        r.locations[0].physicalLocation.artifactLocation.uri,
      ]),
    )
    expect(byRule).toEqual({
      "tokens/token-unreferenced": "tokens/brand.json",
      "tokens/token-untracked": "--brand-stray",
    })
  })

  it("a token finding whose entity is a var or design name resolves by data.token, then data.tokens", () => {
    // Every shape a tokens-surface finding names its code token in: a CSS
    // var name (`data.token` or `data.tokens`), a design variable name
    // (`data.token`), the token itself (`entity`).
    const tokens = {
      "brand.color.fg": "tokens/brand.json",
      "brand.color.bg": "tokens/base.json",
    }
    const shapes = [
      [
        { entity: "--brand-color-fg", data: { token: "brand.color.fg" } },
        "tokens/brand.json",
      ],
      [
        {
          entity: "--brand-color",
          data: { tokens: ["unknown.id", "brand.color.bg"] },
        },
        "tokens/base.json",
      ],
      [
        {
          entity: "color/fg/default",
          side: "design",
          data: { token: "brand.color.fg", tokens: ["brand.color.bg"] },
        },
        "tokens/brand.json",
      ],
      [{ entity: "brand.color.bg" }, "tokens/base.json"],
      [{ entity: "color/fg/other", side: "design" }, "color/fg/other"],
    ]
    for (const [shape, uri] of shapes) {
      const log = render(
        [finding({ ruleId: "tokens/x", surface: "tokens", ...shape })],
        { locations: { ...LOCATIONS, tokens } },
      )
      expect({ shape, uri: uriOf(log).artifactLocation.uri }).toEqual({
        shape,
        uri,
      })
    }
  })

  it("a finding that carries data.path is placed on that file, never on a contract it shares a prefix with", () => {
    // `coverage/uncontracted-component`: the entity is the file, which no
    // contract owns, though `badge/` starts with the contract id `badge`.
    const log = render(
      [
        finding({
          ruleId: "coverage/uncontracted-component",
          surface: "coverage",
          entity: "badge/badge-group.tsx",
          data: { path: "badge/badge-group.tsx" },
        }),
      ],
      { locations: { ...LOCATIONS, base: "packages/ds" } },
    )
    expect(uriOf(log)).toEqual({
      artifactLocation: { uri: "packages/ds/badge/badge-group.tsx" },
    })
  })

  it("a token lint finding's data.path is a token path, never a file", () => {
    const log = render(
      [
        finding({
          ruleId: "lint/unknown-dollar-field",
          surface: "lint",
          entity: "brand.color.fg.$typo",
          data: { path: "brand.color.fg", key: "$typo" },
        }),
      ],
      { locations: { ...LOCATIONS, tokens: {}, tokensFile: "tokens.json" } },
    )
    expect(uriOf(log).artifactLocation.uri).toBe("tokens.json")
  })

  it("data.file and data.line still win, with the line as the region", () => {
    const log = render(
      [
        finding({
          ruleId: "lint/token-rule",
          surface: "lint",
          entity: "brand.color.fg",
          data: { file: "tokens/brand.json", line: 7 },
        }),
      ],
      { locations: LOCATIONS },
    )
    expect(uriOf(log)).toEqual({
      artifactLocation: { uri: "tokens/brand.json" },
      region: { startLine: 7 },
    })
  })

  it("a token lint finding with no data.file resolves as a token finding, never to a contract", () => {
    // Every token-side lint rule: side `code`, entity a token id (or a path).
    const TOKEN_LINT = [
      "lint/tier-alias-inverted",
      "lint/tier-alias-missing",
      "lint/unknown-dollar-field",
      "lint/vocabulary-invalid",
      "lint/ramp-not-monotonic",
    ]
    const single = { ...LOCATIONS, tokens: {}, tokensFile: "tokens.json" }
    for (const ruleId of TOKEN_LINT) {
      const log = render(
        [
          // `badge.bg` also starts with the contract id `badge`.
          finding({ ruleId, surface: "lint", entity: "badge.bg" }),
          finding({ ruleId, surface: "lint", entity: "color.bg" }),
        ],
        { locations: single },
      )
      for (const r of log.runs[0].results)
        expect({
          ruleId,
          uri: r.locations[0].physicalLocation.artifactLocation.uri,
        }).toEqual({ ruleId, uri: "tokens.json" })

      const directory = render(
        [finding({ ruleId, surface: "lint", entity: "brand.color.fg" })],
        { locations: LOCATIONS },
      )
      expect(uriOf(directory).artifactLocation.uri).toBe("tokens/brand.json")
    }
  })

  it("a contract-side lint finding resolves to its contract", () => {
    const log = render(
      [
        finding({
          ruleId: "lint/contract-name-case",
          surface: "lint",
          side: "spec",
          entity: "badge",
        }),
      ],
      { locations: LOCATIONS },
    )
    expect(uriOf(log).artifactLocation.uri).toBe("ui/badge/badge.tsx")
  })

  it("prefixes every file uri with the project's base, never an entity fallback", () => {
    const log = render(
      [
        finding(),
        finding({
          ruleId: "tokens/token-untracked",
          surface: "tokens",
          entity: "--brand-stray",
        }),
        finding({
          ruleId: "lint/token-rule",
          surface: "lint",
          entity: "brand.color.fg",
          data: { file: "tokens/brand.json", line: 7 },
        }),
        finding({ entity: "unmapped" }),
      ],
      { locations: { ...LOCATIONS, base: "packages/ds" } },
    )
    const uris = log.runs[0].results.map(
      r => r.locations[0].physicalLocation.artifactLocation.uri,
    )
    expect(uris.sort()).toEqual([
      "--brand-stray",
      "packages/ds/tokens/brand.json",
      "packages/ds/ui/badge/badge.tsx",
      "unmapped",
    ])
  })

  it("never adds a region the finding does not carry", () => {
    const log = render([finding()], { locations: LOCATIONS })
    expect(uriOf(log).region).toBeUndefined()
  })
})

describe("SARIF rule descriptions (#153)", () => {
  it("carries each rule's description, its first sentence as the short one", () => {
    const log = render([finding()], {
      ruleDescriptions: {
        "components/prop-missing":
          "A contract declares a prop the code lacks, e.g. a renamed one. Fix the code.",
      },
    })
    expect(log.runs[0].tool.driver.rules).toEqual([
      {
        id: "components/prop-missing",
        shortDescription: {
          text: "A contract declares a prop the code lacks, e.g. a renamed one.",
        },
        fullDescription: {
          text: "A contract declares a prop the code lacks, e.g. a renamed one. Fix the code.",
        },
      },
    ])
  })

  it("a description with no sentence end is its own short description", () => {
    const log = render([finding()], {
      ruleDescriptions: { "components/prop-missing": "no  period here" },
    })
    expect(log.runs[0].tool.driver.rules[0].shortDescription).toEqual({
      text: "no period here",
    })
  })

  it("a rule with no description carries only its id", () => {
    const log = render([finding()], {
      ruleDescriptions: { "components/prop-missing": "" },
    })
    expect(log.runs[0].tool.driver.rules).toEqual([
      { id: "components/prop-missing" },
    ])
  })

  it("every registered rule has a description to carry", () => {
    const registry = buildFullRuleRegistry()
    for (const id of registry.ids())
      expect(registry.get(id).description).toEqual(expect.any(String))
  })
})

// ---------------------------------------------------------------------------
// Through the command, on the synthetic project.
// ---------------------------------------------------------------------------

async function reportSarif(project, argv = []) {
  const err = []
  const cwd = process.cwd()
  process.chdir(project.root)
  try {
    const code = await runReport(
      ["--format", "sarif", "--no-timestamp", ...argv],
      {
        io: {
          stdout: { write: () => true },
          stderr: { write: c => (err.push(c), true) },
        },
        globalOpts: { config: project.configPath },
      },
    )
    expect({ code, stderr: err.join("") }).toMatchObject({ code: 0 })
    return JSON.parse(
      readFileSync(
        join(
          project.root,
          project.config.paths.reportDir,
          "drift-report.sarif",
        ),
        "utf8",
      ),
    )
  } finally {
    process.chdir(cwd)
  }
}

// An invalid duration, which the delegated `core/valid-duration` reports
// with the line it sits on.
const LINTED = {
  tokens: {
    acme: { duration: { fast: { $type: "duration", $value: "soon" } } },
  },
  lint: { rules: { "core/valid-duration": "error" } },
}

describe("design-delta report --format sarif (#153)", () => {
  it("places every result on a file in the project", async () => {
    const project = createSyntheticProject(LINTED)
    try {
      const log = await reportSarif(project)
      const { results } = log.runs[0]
      expect(results.length).toBeGreaterThan(0)
      for (const result of results) {
        const { uri } = result.locations[0].physicalLocation.artifactLocation
        expect({
          ruleId: result.ruleId,
          uri,
          exists: existsSync(join(project.root, uri)),
        }).toEqual({ ruleId: result.ruleId, uri, exists: true })
      }
    } finally {
      project.cleanup()
    }
  })

  it("puts a component finding on its contract's code path", async () => {
    const project = createSyntheticProject()
    try {
      const log = await reportSarif(project)
      const result = log.runs[0].results.find(
        r => r.ruleId === "components/enum-values-mismatch",
      )
      expect(result).toBeDefined()
      expect(result.locations[0].physicalLocation.artifactLocation.uri).toMatch(
        /\/badge\.tsx$/,
      )
    } finally {
      project.cleanup()
    }
  })

  it("includes lint findings, with the tokens file and the violation's line", async () => {
    const project = createSyntheticProject(LINTED)
    try {
      const log = await reportSarif(project)
      const lint = log.runs[0].results.filter(
        r => r.ruleId === "lint/token-rule",
      )
      expect(lint).toHaveLength(1)
      expect(lint[0].locations[0].physicalLocation).toEqual({
        artifactLocation: { uri: project.config.paths.tokensFile },
        region: { startLine: expect.any(Number) },
      })
    } finally {
      project.cleanup()
    }
  })

  it("leaves lint out of a run scoped away from tokens", async () => {
    const project = createSyntheticProject(LINTED)
    try {
      const log = await reportSarif(project, ["--components"])
      expect(
        log.runs[0].results.some(r => r.ruleId === "lint/token-rule"),
      ).toBe(false)
    } finally {
      project.cleanup()
    }
  })

  it("puts lint on the tokens file however the config spells it", async () => {
    // `lint` carries the tokens file as written: `./design/tokens.json`, or
    // an absolute path, are the same project file as every other token
    // result's.
    for (const spell of [
      file => `./${file}`,
      (file, root) => join(root, file),
    ]) {
      const project = createSyntheticProject(LINTED)
      try {
        const { tokensFile } = project.config.paths
        const config = JSON.parse(readFileSync(project.configPath, "utf8"))
        config.paths.tokensFile = spell(tokensFile, project.root)
        writeFileSync(project.configPath, JSON.stringify(config))
        const log = await reportSarif(project)
        const lint = log.runs[0].results.find(
          r => r.ruleId === "lint/token-rule",
        )
        expect({
          spelled: config.paths.tokensFile,
          uri: lint.locations[0].physicalLocation.artifactLocation.uri,
        }).toEqual({ spelled: config.paths.tokensFile, uri: tokensFile })
      } finally {
        project.cleanup()
      }
    }
  })

  it("gives every rule descriptor its registry description", async () => {
    const project = createSyntheticProject(LINTED)
    try {
      const log = await reportSarif(project)
      const registry = buildFullRuleRegistry()
      for (const rule of log.runs[0].tool.driver.rules)
        expect(rule.fullDescription.text).toBe(
          registry.get(rule.id).description,
        )
    } finally {
      project.cleanup()
    }
  })

  it("puts a contract with no code path on its own file", async () => {
    const project = createSyntheticProject()
    try {
      const { contractsDir } = project.config.paths
      const suffix = project.config.conventions.contractSuffix
      writeFileSync(
        join(project.root, contractsDir, `ghost${suffix}`),
        JSON.stringify({
          id: "ghost",
          title: "Ghost",
          _scaffold: "draft",
        }),
      )
      const log = await reportSarif(project)
      const ghost = log.runs[0].results.filter(
        r => r.ruleId === "coverage/unfinished-contract",
      )
      expect(ghost.length).toBeGreaterThan(0)
      for (const r of ghost)
        expect(r.locations[0].physicalLocation.artifactLocation.uri).toBe(
          `${contractsDir}/ghost${suffix}`,
        )
    } finally {
      project.cleanup()
    }
  })
})

describe("design-delta report --format sarif — a project in a repository subfolder (#153)", () => {
  // The Action's `config-path: packages/ds/design-delta.json`: the project
  // root is a folder of the repository, and code scanning resolves every uri
  // against the repository checkout.
  function inSubfolder(project) {
    const repo = mkdtempSync(join(tmpdir(), "design-delta-repo-"))
    mkdirSync(join(repo, ".git"))
    mkdirSync(join(repo, "packages"))
    const root = join(repo, "packages", "ds")
    renameSync(project.root, root)
    return {
      ...project,
      repo,
      root,
      configPath: join(root, relative(project.root, project.configPath)),
      cleanup: () => rmSync(repo, { recursive: true, force: true }),
    }
  }

  it("makes every uri relative to the repository, a file in it", async () => {
    const project = inSubfolder(createSyntheticProject(LINTED))
    try {
      // A component no contract references, whose path starts with the
      // contract id `badge`: its finding names the file, not badge's.
      const { componentsDir } = project.config.paths
      writeFileSync(
        join(project.root, componentsDir, "badge", "badge-group.tsx"),
        "export function BadgeGroup() {\n  return <div />\n}\n",
      )
      const log = await reportSarif(project)
      const { results } = log.runs[0]
      expect(results.length).toBeGreaterThan(0)
      for (const result of results) {
        const { uri } = result.locations[0].physicalLocation.artifactLocation
        expect({
          ruleId: result.ruleId,
          uri,
          exists:
            uri.startsWith("packages/ds/") &&
            existsSync(join(project.repo, uri)),
        }).toEqual({ ruleId: result.ruleId, uri, exists: true })
      }
      expect(
        results
          .filter(r => r.ruleId === "coverage/uncontracted-component")
          .map(r => r.locations[0].physicalLocation.artifactLocation.uri),
      ).toEqual([`packages/ds/${componentsDir}/badge/badge-group.tsx`])
    } finally {
      project.cleanup()
    }
  })
})

describe("design-delta report --format sarif — lint under a scope flag (#153)", () => {
  // `lint` runs three kinds of check: token lint (side `code`), contract lint
  // (side `spec`) and design-name lint (side `design`). Each follows the
  // surface it reads, as `audit`'s own scope flags do.
  const SCOPED = {
    ...LINTED,
    design: { provider: "figma" },
    lint: {
      ...LINTED.lint,
      contracts: {
        enumVocabularies: [{ props: ["size"], values: ["xs"] }],
      },
      designNames: {
        variablePattern: "^[a-z]+_[a-z]+$",
        componentPattern: "^[a-z]",
      },
    },
  }

  function kinds(log) {
    const lint = log.runs[0].results.filter(r => r.ruleId.startsWith("lint/"))
    const names = new Set()
    for (const r of lint) {
      if (r.ruleId === "lint/token-rule") names.add("token")
      if (r.ruleId === "lint/contract-enum-invalid") names.add("contract")
      if (r.ruleId === "lint/design-name-invalid")
        names.add(
          /^design variable/.test(r.message.text) ? "variable" : "component",
        )
    }
    return [...names].sort()
  }

  it.each([
    [[], ["component", "contract", "token", "variable"]],
    [["--code-only"], ["contract", "token"]],
    [["--tokens"], ["token", "variable"]],
    [["--components"], ["component", "contract"]],
    [["--styles"], []],
    [["--tokens", "--code-only"], ["token"]],
  ])("report %j keeps the lint kinds %j", async (argv, expected) => {
    const project = createSyntheticProject(SCOPED)
    try {
      expect(kinds(await reportSarif(project, argv))).toEqual(expected)
    } finally {
      project.cleanup()
    }
  })
})

describe("design-delta report --format sarif — a tokens directory (#153)", () => {
  // `paths.tokensFile` naming a directory: each token's finding lands on the
  // file it is authored in.
  function asDirectory(project) {
    const file = join(project.root, project.config.paths.tokensFile)
    const dir = `${file}.d`
    mkdirSync(dir)
    renameSync(file, join(dir, "color.json"))
    const config = JSON.parse(readFileSync(project.configPath, "utf8"))
    config.paths.tokensFile = `${project.config.paths.tokensFile}.d`
    writeFileSync(project.configPath, JSON.stringify(config))
    return config.paths.tokensFile
  }

  it("puts a token finding on the file in the directory that holds it", async () => {
    const project = createSyntheticProject()
    try {
      const dir = asDirectory(project)
      const log = await reportSarif(project)
      const tokenResults = log.runs[0].results.filter(r =>
        r.ruleId.startsWith("tokens/"),
      )
      expect(tokenResults.length).toBeGreaterThan(0)
      for (const r of tokenResults)
        expect(r.locations[0].physicalLocation.artifactLocation.uri).not.toBe(
          dir,
        )
      expect(
        tokenResults.some(
          r =>
            r.locations[0].physicalLocation.artifactLocation.uri ===
            `${dir}/color.json`,
        ),
      ).toBe(true)
    } finally {
      project.cleanup()
    }
  })

  it("falls back to the directory when the census cannot read it", async () => {
    const project = createSyntheticProject()
    try {
      const dir = asDirectory(project)
      writeFileSync(join(project.root, dir, "color.json"), "{ not json")
      const log = await reportSarif(project)
      // The tokens surface is skipped, so nothing may name a file inside it.
      for (const r of log.runs[0].results)
        expect(
          r.locations[0].physicalLocation.artifactLocation.uri.startsWith(
            `${dir}/`,
          ),
        ).toBe(false)
    } finally {
      project.cleanup()
    }
  })
})
