# Plan: design-delta ships the metadata the MCP registry needs to list it

## Technical context

- `server.json` uses the registry schema's `packages` entry (`registryType: npm`, the `publishConfig.registry` base URL, `transport: stdio`, one positional `mcp` argument), so a client runs `npx design-delta mcp`, the command `docs/cli.md` already documents.
- The registry requires `version` on the server and on an npm package. The shared release workflow's `version_files` input sets only a file's first `"version"`, so it would leave the package's stale. `release-pr.yml` instead passes `extra_build_command: npm run release:sync-server-json` and `extra_add_paths: server.json`; `scripts/sync-server-json.mjs` replaces both values in place, keeping formatting, and fails when the file does not hold exactly two. Cost: the extra build step adds the workflow's `npm ci` to each release-PR run.
- The test vendors the registry schema as `__tests__/fixtures/mcp-server.schema.json` and validates with `ajv`, already a dependency. No network in tests.
- Build rung 5: no new dependency; the release workflow's existing hook carries the sync.

## Surfaces touched

- `server.json` (new), `package.json` (`mcpName`, `release:sync-server-json`), `.github/workflows/release-pr.yml`.
- `scripts/sync-server-json.mjs`, `__tests__/mcp-registry.test.js`, `__tests__/fixtures/mcp-server.schema.json` (new).
- `docs/releasing.md` § What this repo ships; `docs/cli.md` § `mcp`. CHANGELOG is written by the release flow.
- Published surface: `package.json`'s `mcpName`. No bin, export or schema change.
- cost — the release-PR run gains `npm ci` (~0.5 min, cached) on each push to `develop`: 60 first-parent pushes in the last 30 days × 0.5 min ≈ 30 billed minutes a month.
