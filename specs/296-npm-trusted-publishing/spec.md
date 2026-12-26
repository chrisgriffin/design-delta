# Spec: Publish design-delta to npm with trusted publishing

## Overview

A release publishes `design-delta` to npm with a stored token, `NPM_TOKEN`. npm [plans to stop accepting direct publishes from such tokens in January 2027](https://docs.npmjs.com/about-access-tokens#direct-publishing-is-being-deprecated). The shared release workflow can sign in with the run's own GitHub identity instead, once this repo's stub grants it ([chrisgriffin/workflows#200](https://github.com/chrisgriffin/workflows/issues/200)).

## Success criteria

- [x] The release job lets the run sign in to npm with its own identity, and still passes `NPM_TOKEN` as the fallback.
- [x] A test fails when the stub drops that permission.
- [x] `docs/releasing.md` says how the package is published, what the npmjs.com setting is, and how to tell that a release used it.
- [x] **Runnable:** `grep -q "id-token: write" .github/workflows/create-github-release.yml` exits 0. It exits 1 on `develop` today.
