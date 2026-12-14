# Spec: design-delta ships the metadata the MCP registry needs to list it

**Issue**: [#149](https://github.com/chrisgriffin/design-delta/issues/149)

## Overview

The official MCP registry (https://registry.modelcontextprotocol.io) lists a server from a `server.json` its publisher submits, and checks the published npm package's `mcpName` to prove ownership. design-delta's `mcp` subcommand has neither, so it cannot be listed.

## User scenarios

- A maintainer publishing to the registry submits the committed `server.json` as it stands after a release, with no edit.
- An agent or a design-system team browsing the registry finds design-delta and installs it with `npx design-delta mcp`.

## Functional requirements

- FR-001: `server.json` at the repo root is valid against the registry's 2025-12-11 `server.json` schema and describes the `design-delta` npm package, run as `design-delta mcp` over stdio.
- FR-002: `package.json`'s `mcpName` equals `server.json`'s `name`, `io.github.chrisgriffin/design-delta`.
- FR-003: The release sets both of `server.json`'s versions (the server's and its npm package's, both required by the registry) to the bumped `package.json` version, and commits the file with the release.

## Success criteria

- [x] A `server.json` at the repo root describes the `design-delta` npm package's MCP server, in the registry's `server.json` format.
- [x] `package.json` carries an `mcpName` equal to `server.json`'s `name`.
- [x] `server.json`'s version matches `package.json`'s after every release, with no hand bump.
- [x] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/mcp-registry.test.js` passes (the work adds this file).

## Out of scope

- Publishing to the registry itself, and automating that publish: parent #144.
- `server.json` in the npm package: the registry reads it from the publisher, not the tarball.
