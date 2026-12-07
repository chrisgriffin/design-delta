# Spec: Every stub calls the workflows bodies at develop, and the gate stub is the bytes every fleet repo carries

Issue: [#118](https://github.com/chrisgriffin/design-delta/issues/118). Part of the operator's accepted rebuild plan (decision 2: chrisgriffin/workflows cuts no releases), which is the spec for this work.

## Success criteria

- [x] Every stub in `.github/workflows/` calls its chrisgriffin/workflows body at `@develop`, and none names `@v1`.
- [x] `evaluator-gate.yml` is the gate stub [workflows#124](https://github.com/chrisgriffin/workflows/issues/124) makes generic, byte for byte, but with `workflows: [CI]` and its line `TARGET_TOKEN: ${{ secrets.RELEASE_PR_TOKEN }}`.
- [x] Every stub passes only secrets its body declares at `develop`: `release-pr.yml` passes neither `OPS_GH_TOKEN` nor `TARGET_TOKEN`.
- [x] **Runnable:** `! grep -rqE "_reusable-[a-z-]+\.yml@v1" .github/workflows && ! grep -qE "OPS_GH_TOKEN|TARGET_TOKEN" .github/workflows/release-pr.yml` exits 0 (exits 1 on `develop` today).
