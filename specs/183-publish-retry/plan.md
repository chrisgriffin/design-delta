# Plan: Retire publish.yml: the shared release body retries a failed publish

## Technical context

- The retry moves to the shared body's `republish` job, which a called workflow evaluates against the caller's event, so the stub only has to take `workflow_dispatch` and let it past its own `if:`. The body runs it only from `main` and only with `npm_registry_url` set, which this stub passes.
- `merged == true` stays for the `pull_request` path: a closed-unmerged PR must not reach `NPM_TOKEN`.
- `workflow-timeouts.test.js` kept `publish.yml` as the one plain job that made its real-files guard non-vacuous. With every job a call, that guard becomes "no plain job here", which is what `build / ci` will enforce, and the inline cases keep `missingTimeouts` proven.

## Surfaces touched

- `.github/workflows/publish.yml` (deleted), `.github/workflows/create-github-release.yml`.
- `__tests__/workflow-stubs.test.js`, `__tests__/workflow-timeouts.test.js`, `__tests__/registry-url.test.js`.
- `CLAUDE.md` (the registry-URL coupling row), `docs/architecture.md`, `docs/releasing.md`.
- No required check changes: `ci.yml` is untouched.
