/**
 * scripts/generate-config-reference.mjs — renders a config schema into the
 * config reference. Driven with synthetic schemas so every shape the walker
 * handles is pinned, plus the real CLI's `--check` against the committed doc.
 */
import { jest } from "@jest/globals"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { listProviders } from "../src/providers/index.mjs"
import {
  loadProviderOptions,
  renderConfigReference,
} from "../scripts/generate-config-reference.mjs"
import { runAsMain } from "./helpers/cov-scripts-run-as-main.mjs"

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "scripts",
  "generate-config-reference.mjs",
)

const BANNER =
  "Generated from [`schema/config.schema.json`](../schema/config.schema.json) — " +
  "**do not hand-edit this file**, it is overwritten by " +
  "`node scripts/generate-config-reference.mjs` (checked in CI via the same " +
  "script's `--check` flag)."

describe("renderConfigReference", () => {
  it("renders a minimal schema exactly: title, banner, description, field index, one section", () => {
    const schema = {
      description: "A schema.",
      properties: { name: { type: "string", description: "The name." } },
    }
    expect(renderConfigReference(schema, [])).toBe(
      [
        "# Config reference",
        "",
        BANNER,
        "",
        "A schema.",
        "",
        "## Fields",
        "",
        "- [`name`](#name)",
        "",
        "## `name`",
        "",
        "The name.",
        "",
        "**Type:** string",
        "",
      ].join("\n"),
    )
  })

  it("collapses the missing schema description and strips `$` from an anchor", () => {
    const out = renderConfigReference(
      { properties: { $Schema: { type: "string" } } },
      [],
    )
    expect(out).toContain(`${BANNER}\n\n## Fields`)
    expect(out).toContain("- [`$Schema`](#schema)")
    // No description: the section goes straight to its type line.
    expect(out).toContain("## `$Schema`\n\n**Type:** string")
  })

  it("labels every type shape, renders defaults, and escapes pipes and newlines in cells", () => {
    const schema = {
      $defs: {
        mode: { enum: ["a", "b"], description: "Shared mode." },
      },
      properties: {
        block: {
          type: "object",
          description: "A block.",
          default: {},
          properties: {
            choice: { enum: ["x", 1] },
            either: { oneOf: [{ type: "string" }, { type: "number" }] },
            list: { type: "array", items: { type: "string" } },
            bare: { type: "array" },
            nested: { type: "object" },
            loose: {},
            refd: { $ref: "#/$defs/mode" },
            refdLocal: {
              $ref: "#/$defs/mode",
              description: "Local | text\nhere.",
            },
            counted: { type: "integer", default: 3 },
          },
        },
      },
    }
    const out = renderConfigReference(schema, [])
    expect(out).toContain("**Type:** object Default: `{}`.")
    expect(out).toContain(
      '| `choice` | enum: `"x"`, `1` |  |\n' +
        "| `either` | one of several shapes — see description |  |\n" +
        "| `list` | array of string |  |\n" +
        "| `bare` | array |  |\n" +
        "| `nested` | object |  |\n" +
        "| `loose` | any |  |\n" +
        '| `refd` | enum: `"a"`, `"b"` | Shared mode. |\n' +
        '| `refdLocal` | enum: `"a"`, `"b"` | Local \\| text here. |\n' +
        "| `counted` | integer |  Default: `3`. |",
    )
  })

  it("spells out an array-of-objects entry shape, marking optional fields, only when the entries are objects with properties", () => {
    const schema = {
      $defs: {
        entry: { type: "object", properties: { id: { type: "string" } } },
      },
      properties: {
        block: {
          type: "object",
          properties: {
            withRequired: {
              type: "array",
              items: {
                type: "object",
                required: ["id"],
                properties: {
                  id: { type: "string" },
                  kind: { enum: ["a", "b"] },
                },
              },
            },
            noRequired: { type: "array", items: { $ref: "#/$defs/entry" } },
            scalarItems: { type: "array", items: { type: "string" } },
            emptyObjects: { type: "array", items: { type: "object" } },
          },
        },
      },
    }
    const out = renderConfigReference(schema, [])
    expect(out).toContain(
      '| `withRequired` | array of object | <br>Each entry: `{ id: string, kind?: enum: `"a"`, `"b"` }` |',
    )
    expect(out).toContain(
      "| `noRequired` | array of object | <br>Each entry: `{ id?: string }` |",
    )
    expect(out).toContain("| `scalarItems` | array of string |  |")
    expect(out).toContain("| `emptyObjects` | array of object |  |")
  })

  it("renders an array-of-objects top-level field as an entry table, and nothing more for other arrays", () => {
    const schema = {
      properties: {
        rows: {
          type: "array",
          items: { type: "object", properties: { id: { type: "string" } } },
        },
        tags: { type: "array", items: { type: "string" } },
        untyped: { type: "array" },
      },
    }
    const out = renderConfigReference(schema, [])
    expect(out).toContain(
      "## `rows`\n\n**Type:** array of object\n\nEach entry:\n\n" +
        "| Field | Type | Description |\n| --- | --- | --- |\n| `id` | string |  |",
    )
    expect(out).toContain(
      "## `tags`\n\n**Type:** array of string\n\n## `untyped`",
    )
    expect(out).toMatch(/## `untyped`\n\n\*\*Type:\*\* array\n$/)
  })

  it("renders a map field's value description from its referenced shape, and nothing for other maps", () => {
    const schema = {
      $defs: {
        described: { type: "object", description: "One rule's setting." },
        silent: { type: "object" },
      },
      properties: {
        rules: {
          type: "object",
          additionalProperties: { $ref: "#/$defs/described" },
        },
        quiet: {
          type: "object",
          additionalProperties: { $ref: "#/$defs/silent" },
        },
        inline: { type: "object", additionalProperties: { type: "string" } },
      },
    }
    const out = renderConfigReference(schema, [])
    expect(out).toContain(
      "## `rules`\n\n**Type:** object\n\nEach value: One rule's setting.\n\n## `quiet`",
    )
    expect(out).toContain("## `quiet`\n\n**Type:** object\n\n## `inline`")
    expect(out).toMatch(/## `inline`\n\n\*\*Type:\*\* object\n$/)
  })

  it("renders one provider options table after the `design` section only", () => {
    const schema = {
      $defs: { flag: { type: "boolean", description: "A flag." } },
      properties: {
        design: { type: "object", description: "Design block." },
        other: { type: "string" },
      },
    }
    const out = renderConfigReference(schema, [
      ["alpha", { token: { type: "string", description: "A token." } }],
      ["beta", { on: { $ref: "#/$defs/flag" } }],
    ])
    expect(out).toContain(
      "### `design.options` — provider `alpha`\n\n" +
        "| Field | Type | Description |\n| --- | --- | --- |\n" +
        "| `token` | string | A token. |\n\n" +
        "### `design.options` — provider `beta`\n\n" +
        "| Field | Type | Description |\n| --- | --- | --- |\n" +
        "| `on` | boolean | A flag. |\n\n## `other`",
    )
  })

  it("throws on a $ref naming no def, with or without a $defs block", () => {
    expect(() =>
      renderConfigReference(
        { properties: { a: { $ref: "#/$defs/nope" } } },
        [],
      ),
    ).toThrow("unresolved $ref: #/$defs/nope")
    expect(() =>
      renderConfigReference(
        { $defs: { yes: {} }, properties: { a: { $ref: "#/$defs/nope" } } },
        [],
      ),
    ).toThrow("unresolved $ref: #/$defs/nope")
  })
})

describe("loadProviderOptions", () => {
  it("keeps only providers that load and declare configSchema properties, in key order", async () => {
    const results = {
      loads: {
        ok: true,
        provider: { configSchema: { properties: { a: {} } } },
      },
      fails: { ok: false },
      noSchema: { ok: true, provider: {} },
      noProps: { ok: true, provider: { configSchema: {} } },
      alsoLoads: {
        ok: true,
        provider: { configSchema: { properties: { b: {} } } },
      },
    }
    const seen = []
    const load = async config => {
      seen.push(config)
      return results[config.design.provider]
    }
    expect(await loadProviderOptions(Object.keys(results), load)).toEqual([
      ["loads", { a: {} }],
      ["alsoLoads", { b: {} }],
    ])
    expect(seen).toEqual(
      Object.keys(results).map(provider => ({ design: { provider } })),
    )
  })

  it("defaults to every registered provider", async () => {
    const options = await loadProviderOptions()
    expect(options.length).toBeGreaterThan(0)
    for (const [key, properties] of options) {
      expect(listProviders()).toContain(key)
      expect(typeof properties).toBe("object")
    }
  })
})

describe("CLI", () => {
  it("--check passes against the committed docs/config-reference.md", async () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {})
    try {
      expect(await runAsMain(SCRIPT, ["--check"])).toBe(0)
      expect(log).toHaveBeenCalledWith(
        "OK    docs/config-reference.md is current",
      )
    } finally {
      log.mockRestore()
    }
  })
})
