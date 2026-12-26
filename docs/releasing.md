# Releasing

A release of this repo publishes the `design-delta` package to
the public npm registry, at a `vX.Y.Z` tag with a GitHub Release.

## How a release happens

1. Work merges into `develop` through a PR.
2. Every push to `develop` runs `release-pr.yml`. It computes the next
   version from the Conventional Commits since the last `vX.Y.Z` tag,
   updates `package.json` and `CHANGELOG.md`, and keeps one rolling
   `release/next` PR into `main` up to date. A push that only merges `main`
   back into `develop` has nothing to release and changes nothing.
3. A human merges `release/next` into `main`. That merge is the release.
4. The merge runs `create-github-release.yml`, which tags `vX.Y.Z` and
   creates the GitHub Release from that version's `CHANGELOG.md` entry,
   along with anything this repo builds or publishes (below).
5. `sync-main-to-develop.yml` merges `main` back into `develop`. When the
   merge conflicts, or `develop`'s ruleset refuses the push, it opens a
   `sync/main-to-develop-*` PR instead, for a human to merge.

All three files are thin stubs calling the shared release workflows in the
public `chrisgriffin/workflows` repo.

## Versioning

- `feat` is a minor bump; `fix`, `perf` and every other type are a patch; a
  `type!:` subject or a `BREAKING CHANGE:` footer is a major, or a minor
  while the version is below `1.0.0`.
- Tags are bare `vX.Y.Z`.
- `release-pr.yml` pushes and opens the release PR with `RELEASE_PR_TOKEN`,
  a personal access token, because GitHub starts no workflows for events
  created by the built-in `GITHUB_TOKEN`: without it, the release PR's
  checks never run on their own.

## Hotfixes

A hotfix is only a change the maintainer calls a hotfix. It branches off `main` as
`hotfix/<name>`, opens its PR into `main`, and bumps the patch version and
adds its `CHANGELOG.md` entry in that same PR, because it never passes
through `release-pr.yml`. Merging it runs steps 4 and 5 above.

## What this repo ships

- The `design-delta` npm package, published to the public npm registry
  (`https://registry.npmjs.org`, unscoped) by step 4's own job —
  not a separate workflow reacting to `release: published`, for the same
  `GITHUB_TOKEN` reason the fixed text gives above. How that job signs in to
  npm: [Signing in to npm](#signing-in-to-npm).
- The package carries `src/`, `schema/`, `docs/` and `skills/`
  (`package.json`'s `files`), and exposes the single `design-delta` bin.
- `server.json`, at the repo root, describes the `design-delta mcp` server
  to the [MCP registry](https://registry.modelcontextprotocol.io), which
  checks it against `package.json`'s `mcpName`. Its two versions, the
  server's and its npm package's, are set from `package.json` by
  `release-pr.yml` (`npm run release:sync-server-json`) and committed with
  the release, so neither is bumped by hand. Submitting it to the registry is
  not part of the release.
- The tag is also what a consumer pins `action.yml`, this repo's composite
  GitHub Action, to — see [the GitHub Action reference](./github-action.md).

## Signing in to npm

The publish signs in as the workflow run itself, through npm's
[trusted publishing](https://docs.npmjs.com/trusted-publishers), and no secret is stored. npm
allows it once the package's settings on npmjs.com, under Trusted publishing,
name this repo as a GitHub Actions publisher:

| Field                | Value                       |
| -------------------- | --------------------------- |
| Organization or user | `chrisgriffin`              |
| Repository           | `design-delta`              |
| Workflow filename    | `create-github-release.yml` |
| Environment name     | leave empty                 |
| Allowed actions      | turn on `npm publish`       |

A new setting expires unless a release uses it within 2 days, so add it just
before merging `release/next`. A release whose run carries no "Trusted
publishing" warning used it.

Until then the job publishes with the `NPM_TOKEN` secret and leaves that
warning, with npm's reason. npm [plans to stop accepting that kind of
token](https://docs.npmjs.com/about-access-tokens#direct-publishing-is-being-deprecated)
for a publish in January 2027; delete the secret once a release has published
without it.

## Manual steps

- None in the normal path, once npm knows this repo (above): merging
  `release/next` tags, releases and publishes in one job.
- To retry step 4's publish without re-cutting the release, run Create
  GitHub Release from `main` in the Actions tab. The called workflow
  publishes `main`'s version, and skips one the registry already has.
- Never hand-bump `version`, and never write a `BREAKING CHANGE:` footer or a
  `type!:` subject (decided 2026-08-03). This package stays `0.x` until it is
  stable, and `0.x` promises no compatibility, so the marker adds nothing
  below `1.0.0`, where the rules above make it a minor. Describe a breaking
  change in the commit body and the PR instead.
