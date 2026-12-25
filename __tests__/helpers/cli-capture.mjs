/**
 * cli-capture.mjs — run a `design-delta` subcommand in-process and capture
 * what it writes, the way the `cli-*` suites drive the CLI.
 *
 * Every suite here used to carry its own copy of these few functions; they
 * live once so a change to how the CLI takes its streams or its global
 * options is one edit.
 */

import { run } from "../../src/cli/main.mjs"
import { createSyntheticProject } from "./synthetic-project.mjs"

// A writable stand-in that records every chunk. `write` returns true, as a
// stream that never asks the writer to wait would.
export function fakeStream() {
  const writes = []
  return {
    stream: {
      write(chunk) {
        writes.push(chunk)
        return true
      },
    },
    writes,
  }
}

// An `io` pair to hand a subcommand, with what each stream has received so
// far: `stdout()` and `stderr()` can be read while the command still runs.
export function captureIo() {
  const out = fakeStream()
  const err = fakeStream()
  return {
    io: { stdout: out.stream, stderr: err.stream },
    stdout: () => out.writes.join(""),
    stderr: () => err.writes.join(""),
  }
}

// `main.mjs`'s `run` for a subcommand that finishes synchronously.
export function runMainSync(argv) {
  const { io, stdout, stderr } = captureIo()
  const code = run(argv, io)
  return { code, stdout: stdout(), stderr: stderr() }
}

// `main.mjs`'s `run`, the whole path a consumer takes: global flags,
// dispatch, the subcommand's own flags and the exit code.
export async function runMain(argv) {
  const { io, stdout, stderr } = captureIo()
  const code = await run(argv, io)
  return { code, stdout: stdout(), stderr: stderr() }
}

// One subcommand's own `run*` export, called with `--config` as the global
// option and no event bus.
export async function runCommand(command, cmdArgv, { config } = {}) {
  const { io, stdout, stderr } = captureIo()
  const code = await command(cmdArgv, {
    globalOpts: { config },
    io,
    bus: undefined,
  })
  return { code, stdout: stdout(), stderr: stderr() }
}

// Runs `fn` with the working directory set to `project.root`, restoring the
// real one afterward even on failure. The CLI reads paths from the cwd, as it
// does when a consumer runs it from their project root.
export async function inProject(project, fn) {
  const originalCwd = process.cwd()
  process.chdir(project.root)
  try {
    return await fn(project)
  } finally {
    process.chdir(originalCwd)
  }
}

// A fresh synthetic project (`overrides` as `createSyntheticProject` takes
// them), handed to `fn` with the working directory left where it is, removed
// afterward. A suite that checks a command finds the project through its
// `--config` alone uses this, so a fallback to the cwd fails it.
export async function withSyntheticProjectOutside(fn, overrides) {
  const project = createSyntheticProject(overrides)
  try {
    return await fn(project)
  } finally {
    project.cleanup()
  }
}

// The same, with `fn` run inside the project (`inProject`).
export function withSyntheticProject(fn, overrides) {
  return withSyntheticProjectOutside(
    project => inProject(project, fn),
    overrides,
  )
}
