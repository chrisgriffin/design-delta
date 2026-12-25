# Spec: An audit parses each source file once

## Overview

An audit reads every component file several times, and each read parses the file's whole import tree again, type libraries included. On a project of 85 contracts that takes tens of seconds, and the agent hook `dock` installs runs `verify` after every edit. Each file should be parsed once per run.

## User scenarios

1. A project of 85 contracts runs `audit` and gets the same report in a fraction of the time.
2. An agent edits a component, then asks the MCP server for findings again in the same process, and gets findings about the edited file.

## Success criteria

- [ ] One `audit` parses each source file once, however many components import it and however many surfaces read it.
- [ ] `audit --json` is byte-identical before and after on real projects.
- [ ] A file changed on disk between two runs in one process is read again, so the MCP server never answers from an old parse.
- [ ] **Runnable:** `NODE_OPTIONS=--experimental-vm-modules npx jest __tests__/sources-parse-once.test.js` exits 0 (the work adds this file; today it exits 1 with "No tests found").
