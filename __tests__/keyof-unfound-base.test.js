/**
 * keyof-unfound-base.test.js — issue #343: `keyof` an interface whose base
 * type was not found lists only the keys the interface adds itself. Those are
 * not every key it has, so the prop's type could not be read: it is
 * `components/prop-type-unresolved` at review, never an enum a contract that
 * lists every key disagrees with.
 */

import { auditJson } from "./helpers/cli-audit.mjs"
import { withSyntheticProject } from "./helpers/cli-capture.mjs"
import { SYNTHETIC_PATHS } from "./helpers/synthetic-project.mjs"
import { writeUnder } from "./helpers/temp-dir.mjs"

const FILE = `${SYNTHETIC_PATHS.componentsDir}/keys/keys.tsx`

// The audit's findings on the prop `k` of a component whose one prop `k` is typed `type`,
// contracted as an enum of `a`, `b` and `c`.
const auditKeys = ({ prelude, type }) =>
  withSyntheticProject(
    async project => {
      writeUnder(
        project.root,
        "src/base.ts",
        "export interface Found { b: string; c: string }\n",
      )
      writeUnder(
        project.root,
        "node_modules/keyed/index.d.ts",
        [
          'import type { Gone } from "gone-peer"',
          "export interface Packaged { a: string; b: string; c: string }",
          "export type PackagedKey = keyof Packaged",
          "export type StrKey<T> = keyof T & string",
          "export interface PkgGone extends Gone { a: string }",
          "export interface PkgFound extends Packaged {}",
          "",
        ].join("\n"),
      )
      const { code, payload } = await auditJson(
        project,
        "--components",
        "--json",
      )
      return {
        code,
        findings: payload.findings
          .filter(({ data }) => data?.prop === "k")
          .map(({ ruleId, severity }) => ({ ruleId, severity })),
      }
    },
    {
      components: [
        {
          name: "keys",
          dir: "keys",
          tsx: `${prelude}
export function Keys(props: { k: ${type} }) {
  return <div />
}
`,
          contract: {
            id: "keys",
            title: "Keys",
            status: "published",
            sources: { code: { path: FILE } },
            props: {
              k: { type: "enum", values: ["a", "b", "c"], required: true },
            },
          },
        },
      ],
    },
  )

const UNFOUND = `import type { Missing } from "@/not/there"
import { Gone } from "@/not/there/either"
import type { PkgGone, StrKey } from "keyed"
interface Bc { b: string; c: string }
class Cls extends Gone { a = "" }
interface OverPkg extends PkgGone {}
type Fwd<T> = KeyOf<T>
interface Ext extends Missing { a: string }
interface Outer extends Ext {}
type ExtKey = keyof Ext
type ExtAlias = Ext
type WithExtra = Ext & { z: string }
type KeyOf<T> = keyof T
type KeyOfDefault<T = Ext> = keyof T
const ext = {} as Ext
type Loop = Loop`

describe("issue #343 — keyof an interface whose base type was not found", () => {
  it.each([
    ["the interface itself", "keyof Ext"],
    ["in parentheses", "(keyof (Ext))"],
    ["as one arm of a union", 'keyof Ext | "z"'],
    ["through the project's own alias", "ExtKey"],
    ["of an alias of the interface", "keyof ExtAlias"],
    ["through an interface that extends it", "keyof Outer"],
    ["narrowed to strings", "keyof Ext & string"],
    ["inside a helper", "Extract<keyof Ext, string>"],
    ["through a generic alias of keyof", "KeyOf<Ext>"],
    ["through a generic alias's default", "KeyOfDefault"],
    ["of an intersection with it", "keyof (Ext & { z: string })"],
    ["of an alias of an intersection with it", "keyof WithExtra"],
    ["of a value of it", "keyof typeof ext"],
    ["when the type itself was not found", "keyof Missing"],
    ["through an alias that names itself, without looping", "Loop"],
    ["through a generic alias's second use", "KeyOf<Bc> | KeyOf<Ext>"],
    ["through a generic alias that forwards to one", "Fwd<Ext>"],
    ["of a class whose base was not found", "keyof Cls"],
    ["of Required of it", "keyof Required<Ext>"],
    ["of Partial of it", "keyof Partial<Ext>"],
    ["through a package's generic alias", "StrKey<Ext>"],
    ["of a package interface whose base was not found", "keyof PkgGone"],
    ["of an interface that extends such a package interface", "keyof OverPkg"],
  ])(
    "reports prop-type-unresolved at review, no enum mismatch: %s",
    async (_, type) => {
      const { code, findings } = await auditKeys({ prelude: UNFOUND, type })
      expect(code).toBe(0)
      expect(findings).toEqual([
        { ruleId: "components/prop-type-unresolved", severity: "review" },
      ])
    },
  )

  it.each([
    [
      "a base in the project",
      `import type { Found } from "../../base"
interface Ext extends Found { a: string }`,
      "keyof Ext",
    ],
    [
      "a base in the same file",
      `interface Found { b: string; c: string }
interface Ext extends Found { a: string }`,
      "keyof Ext",
    ],
    [
      "one base by two paths",
      `import type { Found } from "../../base"
interface Left extends Found { a: string }
interface Right extends Found {}
interface Ext extends Left, Right {}`,
      "keyof Ext",
    ],
    [
      "an interface from a package",
      'import type { Packaged } from "keyed"',
      "keyof Packaged",
    ],
    ["a class", 'class Ext { a = ""; b = ""; c = "" }', "keyof Ext"],
    [
      "a list through a recursive alias",
      "type Heads<T> = T extends [infer H, ...infer R] ? H | Heads<R> : never",
      'Heads<["a", "b", "c"]>',
    ],
    [
      "a generic alias given a found interface",
      `interface Found { b: string; c: string }
interface Ext extends Found { a: string }
type KeyOf<T> = keyof T`,
      "KeyOf<Ext>",
    ],
    ["an object written out", "", "keyof { a: string; b: string; c: string }"],
    [
      "a class with a found base",
      'class Base { b = ""; c = "" }\nclass Ext extends Base { a = "" }',
      "keyof Ext",
    ],
    [
      "Required of an interface with a found base",
      `interface Found { b: string; c: string }
interface Ext extends Found { a: string }`,
      "keyof Required<Ext>",
    ],
    [
      "a package interface with a found base",
      'import type { PkgFound } from "keyed"',
      "keyof PkgFound",
    ],
    [
      "literals beside a name that was not found, with no keyof",
      "",
      'Extract<"a" | "b" | "c", Nowhere>',
    ],
    [
      "a package's generic alias given a found interface",
      'import type { Packaged, StrKey } from "keyed"',
      "StrKey<Packaged>",
    ],
    [
      "a package's own alias",
      'import type { PackagedKey } from "keyed"',
      "PackagedKey",
    ],
  ])("still reads every key of %s", async (_, prelude, type) => {
    const { code, findings } = await auditKeys({ prelude, type })
    expect(code).toBe(0)
    expect(findings).toEqual([])
  })
})
