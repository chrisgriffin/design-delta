/**
 * cov-cmd-mcp-transport.test.js — `design-delta mcp`'s stdio transport
 * (`src/cli/commands/mcp.mjs`) under the failures no real tool call
 * produces: a handler that throws something other than an Error, a stdout
 * stream that reports a write failure as an `error` event, and a ctx with no
 * stdin (the process's own is read). The server is replaced with one whose
 * `handle` does what each case needs; the transport around it is real.
 */

import { jest } from "@jest/globals"
import { EventEmitter } from "node:events"
import { Readable } from "node:stream"

let handle = async () => null
const serverOptions = []

jest.unstable_mockModule("../src/cli/mcp-server.mjs", () => ({
  createMcpServer: options => {
    serverOptions.push(options)
    return { handle: message => handle(message) }
  },
}))

const { runMcp } = await import("../src/cli/commands/mcp.mjs")

afterEach(() => {
  handle = async () => null
  serverOptions.length = 0
})

function sink() {
  const writes = []
  return { stream: { write: chunk => writes.push(String(chunk)) }, writes }
}

function lines(writes) {
  return writes
    .join("")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map(line => JSON.parse(line))
}

describe("mcp — a handler that throws", () => {
  it("answers a request with -32603 carrying the thrown value, and stays silent for a notification", async () => {
    handle = async () => {
      throw "plain failure"
    }
    const stdout = sink()
    const stderr = sink()
    const code = await runMcp([], {
      io: {
        stdout: stdout.stream,
        stderr: stderr.stream,
        stdin: Readable.from([
          "\n",
          '{"jsonrpc":"2.0","method":"notifications/initialized"}\n',
          "   \n",
          '{"jsonrpc":"2.0","id":7,"method":"tools/call"}\n',
          '{"jsonrpc":"2.0","id":null,"method":"ping"}\n',
        ]),
      },
    })
    expect(code).toBe(0)
    expect(lines(stdout.writes)).toEqual([
      {
        jsonrpc: "2.0",
        id: 7,
        error: { code: -32603, message: "plain failure" },
      },
    ])
    expect(stderr.writes).toEqual([
      "design-delta mcp: plain failure\n",
      "design-delta mcp: plain failure\n",
      "design-delta mcp: plain failure\n",
    ])
    // No globalOpts in ctx: the server is built with an empty set.
    expect(serverOptions[0].globalOpts).toEqual({})
  })
})

describe("mcp — stdout failures", () => {
  it("a write that throws a non-Error ends the session with exit 1, naming it", async () => {
    handle = async message => ({ jsonrpc: "2.0", id: message.id, result: {} })
    const stderr = sink()
    const code = await runMcp([], {
      io: {
        stdout: {
          write: () => {
            throw "pipe closed"
          },
        },
        stderr: stderr.stream,
        stdin: Readable.from(['{"jsonrpc":"2.0","id":1,"method":"ping"}\n']),
      },
    })
    expect(code).toBe(1)
    // The response write throws inside the handler's own try (so it is
    // logged as a handler failure), then the error response's write throws
    // too, which is what marks the transport broken.
    expect(stderr.writes).toEqual([
      "design-delta mcp: pipe closed\n",
      "design-delta mcp: stdout write failed: pipe closed\n",
    ])
  })

  it.each([
    ["an Error with no code", new Error("socket gone"), "socket gone"],
    ["a bare value", "EPIPE-ish", "EPIPE-ish"],
  ])(
    "an error event carrying %s ends the session with exit 1 and stops reading",
    async (_label, emitted, named) => {
      const stdout = new EventEmitter()
      stdout.write = () => true
      const stderr = sink()
      // Never ends on its own: only the error handler's destroy() lets the
      // session close.
      const stdin = new Readable({ read() {} })
      const done = runMcp([], {
        io: { stdout, stderr: stderr.stream, stdin },
      })
      stdout.emit("error", emitted)
      expect(await done).toBe(1)
      expect(stdin.destroyed).toBe(true)
      expect(stderr.writes).toEqual([
        `design-delta mcp: stdout write failed: ${named}\n`,
      ])
    },
  )
})

describe("mcp — no stdin in ctx", () => {
  it("reads the process's own stdin", async () => {
    handle = async message => ({ jsonrpc: "2.0", id: message.id, result: {} })
    const descriptor = Object.getOwnPropertyDescriptor(process, "stdin")
    const fakeStdin = Readable.from([
      '{"jsonrpc":"2.0","id":3,"method":"ping"}\n',
    ])
    Object.defineProperty(process, "stdin", {
      configurable: true,
      get: () => fakeStdin,
    })
    try {
      const stdout = sink()
      const code = await runMcp([], {
        io: { stdout: stdout.stream, stderr: sink().stream },
        globalOpts: { config: "elsewhere.json" },
      })
      expect(code).toBe(0)
      expect(lines(stdout.writes)).toEqual([
        { jsonrpc: "2.0", id: 3, result: {} },
      ])
      expect(serverOptions[0].globalOpts).toEqual({ config: "elsewhere.json" })
    } finally {
      Object.defineProperty(process, "stdin", descriptor)
    }
  })
})
