/**
 * scripts/ci/check-ruleset.mjs — the network wrapper around the pure
 * comparison `check-ruleset.test.js` covers. Every GitHub response here is a
 * fake `fetch`; no test reaches the network, and every token and proxy
 * variable is cleared from `process.env` for the run.
 */
import { jest } from "@jest/globals"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { cli, main, requiredContexts } from "../scripts/ci/check-ruleset.mjs"
import {
  OTHER_REQUIRED_CHECKS,
  REQUIRED_CHECKS,
} from "../scripts/ci/required-checks.mjs"
import { runAsMain } from "./helpers/cov-scripts-run-as-main.mjs"

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "scripts",
  "ci",
  "check-ruleset.mjs",
)
const PINNED = [...REQUIRED_CHECKS, ...Object.keys(OTHER_REQUIRED_CHECKS)]
const CLEARED = [
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "HTTPS_PROXY",
  "https_proxy",
  "NODE_USE_ENV_PROXY",
]
const TOKEN = { GH_TOKEN: "test-token" }

const savedEnv = {}
let dir
let log
let error
beforeEach(() => {
  for (const key of CLEARED) {
    savedEnv[key] = process.env[key]
    delete process.env[key]
  }
  dir = mkdtempSync(join(tmpdir(), "check-ruleset-"))
  writePackage({
    repository: { url: "git+https://github.com/example/repo.git" },
  })
  log = jest.spyOn(console, "log").mockImplementation(() => {})
  error = jest.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  for (const key of CLEARED) {
    if (savedEnv[key] === undefined) delete process.env[key]
    else process.env[key] = savedEnv[key]
  }
  log.mockRestore()
  error.mockRestore()
  rmSync(dir, { recursive: true, force: true })
})

function writePackage(pkg) {
  writeFileSync(join(dir, "package.json"), JSON.stringify(pkg))
}

const ruleset = contexts => ({
  rules: [
    { type: "deletion" },
    {
      type: "required_status_checks",
      parameters: {
        required_status_checks: contexts.map(context => ({ context })),
      },
    },
  ],
})

// A fake GitHub: `routes` maps an API path to its JSON body, or to a
// `{ status, text }` failure. Records every request it serves.
function fakeFetch(routes) {
  const requests = []
  const fetchImpl = async (url, init) => {
    requests.push({ url, init })
    const route = routes[url.replace("https://api.github.com", "")]
    if (route?.status) {
      return { ok: false, status: route.status, text: async () => route.text }
    }
    return { ok: true, json: async () => route }
  }
  return { fetchImpl, requests }
}

const LIST = "/repos/example/repo/rulesets?per_page=100"

describe("requiredContexts", () => {
  it("reads nothing from a required-checks rule with no parameters or no list", () => {
    expect(
      requiredContexts({
        rules: [
          { type: "required_status_checks" },
          { type: "required_status_checks", parameters: {} },
          {
            type: "required_status_checks",
            parameters: { required_status_checks: [{ context: "kept" }] },
          },
        ],
      }),
    ).toEqual(["kept"])
  })
})

describe("main", () => {
  it("exits 2 with no token, before reading anything", async () => {
    const { fetchImpl, requests } = fakeFetch({})
    expect(await main({ env: {}, fetchImpl, repoRoot: dir })).toBe(2)
    expect(requests).toEqual([])
    expect(error.mock.calls[0][0]).toMatch(
      /^check-ruleset: set GH_TOKEN or GITHUB_TOKEN/,
    )
  })

  it("reads process.env by default", async () => {
    expect(await main()).toBe(2)
  })

  it("agrees when the active rulesets require exactly the pin, skipping inactive ones, and sends the token", async () => {
    const { fetchImpl, requests } = fakeFetch({
      [LIST]: [
        { id: 1, name: "both", enforcement: "active" },
        { id: 2, name: "trial", enforcement: "evaluate" },
        { id: 3, name: "main", enforcement: "active" },
      ],
      "/repos/example/repo/rulesets/1": ruleset(PINNED),
      "/repos/example/repo/rulesets/3": ruleset(REQUIRED_CHECKS),
    })
    expect(
      await main({
        env: { GITHUB_TOKEN: "gh-token" },
        fetchImpl,
        repoRoot: dir,
      }),
    ).toBe(0)
    expect(requests.map(r => r.url)).toEqual([
      `https://api.github.com${LIST}`,
      "https://api.github.com/repos/example/repo/rulesets/1",
      "https://api.github.com/repos/example/repo/rulesets/3",
    ])
    expect(requests[0].init.headers).toEqual({
      Authorization: "Bearer gh-token",
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    })
    expect(log).toHaveBeenCalledWith(
      "check-ruleset: 2 active ruleset(s) on example/repo agree with scripts/ci/required-checks.mjs",
    )
    expect(error).not.toHaveBeenCalled()
  })

  it("exits 1 naming each disagreement in both directions", async () => {
    const { fetchImpl } = fakeFetch({
      [LIST]: [{ id: 7, name: "only", enforcement: "active" }],
      "/repos/example/repo/rulesets/7": ruleset([
        ...PINNED.slice(1),
        "lint / ci",
      ]),
    })
    expect(await main({ env: TOKEN, fetchImpl, repoRoot: dir })).toBe(1)
    expect(error.mock.calls.map(c => c[0])).toEqual([
      'check-ruleset: required but not pinned: "lint / ci" — required by 7 "only"',
      `check-ruleset: pinned but no longer required: "${PINNED[0]}" — not required by 7 "only"`,
      "check-ruleset: update scripts/ci/required-checks.mjs or the ruleset — a ruleset edit lands before the workflow change (docs/ci.md)",
    ])
  })

  it("rejects on a failed API call, with its status and body", async () => {
    const { fetchImpl } = fakeFetch({
      [LIST]: { status: 404, text: "Not Found" },
    })
    await expect(
      main({ env: TOKEN, fetchImpl, repoRoot: dir }),
    ).rejects.toThrow(`GET ${LIST} → 404 Not Found`)
  })

  it.each([
    ["no repository", {}],
    ["a repository with no url", { repository: {} }],
    [
      "a non-GitHub url",
      { repository: { url: "https://example.com/a/b.git" } },
    ],
  ])("rejects when package.json has %s", async (_, pkg) => {
    writePackage(pkg)
    const { fetchImpl, requests } = fakeFetch({})
    await expect(
      main({ env: TOKEN, fetchImpl, repoRoot: dir }),
    ).rejects.toThrow("package.json repository.url names no GitHub repo")
    expect(requests).toEqual([])
  })

  it("reads an scp-style GitHub url too", async () => {
    writePackage({ repository: { url: "git@github.com:example/repo.git" } })
    const { fetchImpl } = fakeFetch({ [LIST]: [] })
    // No active ruleset requires anything, so every pinned context is stale.
    expect(await main({ env: TOKEN, fetchImpl, repoRoot: dir })).toBe(1)
    expect(error).toHaveBeenCalledTimes(PINNED.length + 1)
  })
})

describe("cli", () => {
  it("returns main's exit code", async () => {
    const { fetchImpl } = fakeFetch({ [LIST]: [] })
    expect(await cli({ env: TOKEN, fetchImpl, repoRoot: dir })).toBe(1)
  })

  it("turns a thrown error into exit 2 with its message", async () => {
    const { fetchImpl } = fakeFetch({ [LIST]: { status: 500, text: "boom" } })
    expect(await cli({ env: TOKEN, fetchImpl, repoRoot: dir })).toBe(2)
    expect(error).toHaveBeenCalledWith(`check-ruleset: GET ${LIST} → 500 boom`)
  })

  it("runs in-process when the proxy is already enabled", async () => {
    expect(
      await cli({
        env: { HTTPS_PROXY: "http://127.0.0.1:9", NODE_USE_ENV_PROXY: "1" },
        repoRoot: dir,
      }),
    ).toBe(2)
    expect(error.mock.calls[0][0]).toMatch(/^check-ruleset: set GH_TOKEN/)
  })

  describe("behind a proxy, re-runs argv once with NODE_USE_ENV_PROXY set", () => {
    function child(source) {
      const script = join(dir, "child.mjs")
      writeFileSync(script, source)
      return ["node", script]
    }

    it.each(["HTTPS_PROXY", "https_proxy"])(
      "returns the re-run's exit code (%s)",
      async variable => {
        const argv = child(
          "process.exit(process.env.NODE_USE_ENV_PROXY === '1' ? 3 : 4)",
        )
        expect(
          await cli({ env: { [variable]: "http://127.0.0.1:9" }, argv }),
        ).toBe(3)
      },
    )

    it("returns 1 when the re-run is killed by a signal", async () => {
      const argv = child("process.kill(process.pid, 'SIGKILL')")
      expect(
        await cli({ env: { HTTPS_PROXY: "http://127.0.0.1:9" }, argv }),
      ).toBe(1)
    })
  })

  it("reads process.env and process.argv by default", async () => {
    expect(await cli()).toBe(2)
  })
})

describe("CLI", () => {
  it("exits with cli's code when run directly", async () => {
    const exit = jest.spyOn(process, "exit").mockImplementation(() => {})
    try {
      await runAsMain(SCRIPT)
      expect(exit).toHaveBeenCalledWith(2)
    } finally {
      exit.mockRestore()
    }
  })
})
