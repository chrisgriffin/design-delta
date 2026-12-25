/**
 * cov-cli-staged-blank-stderr.test.js — `stagedFileScope` when the `git` it
 * runs fails with nothing but blank lines on stderr.
 *
 * No real input reaches this from inside Jest: the child process inherits
 * the runner's own PATH, not the test's `process.env`, so a stand-in `git`
 * cannot be put in front of the real one. `node:child_process` is mocked for
 * this one shape only — the error a wrapper script exiting non-zero with a
 * blank stderr produces.
 */

import { jest } from "@jest/globals"

const calls = []
jest.unstable_mockModule("node:child_process", () => ({
  execFileSync: (...args) => {
    calls.push(args)
    const error = new Error("Command failed: git diff")
    error.stderr = "  \n \n"
    throw error
  },
}))

const { stagedFileScope } = await import("../src/cli/staged.mjs")

describe("stagedFileScope with a blank stderr", () => {
  it("reports the failure with no detail rather than an empty one", () => {
    expect(stagedFileScope("/project")).toEqual({
      error: "--staged: could not read the staged file list",
    })
    expect(calls).toEqual([
      [
        "git",
        ["diff", "--staged", "--name-only", "--relative"],
        {
          cwd: "/project",
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        },
      ],
    ])
  })
})
