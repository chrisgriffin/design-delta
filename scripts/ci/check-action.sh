#!/usr/bin/env bash
#
# check-action.sh — CI guard over action.yml, exercised against the PUBLISHED
# tarball rather than the source tree.
#
# action.yml's steps never `require` the source tree directly — they shell
# out to `npx design-delta`, exactly like a consumer's own CI
# job would after installing the package. Running those same commands
# straight out of `src/` would prove nothing about whether the tarball a
# consumer actually installs behaves the same way (the same gap
# check-package.sh closes for the CLI itself — see its header).
#
# So: pack the package as the release would, install it into a throwaway
# consumer project (no registry auth — the same npx invocation an installed
# package resolves locally, without a network fetch), and run the two
# commands action.yml's steps run against it.
#
# The command surface below is CHECKED against action.yml rather than merely
# restated: a renamed input or a changed flag over there fails this guard
# instead of leaving it green against a stale copy.
#
# Runnable locally, same as in CI: bash scripts/ci/check-action.sh

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

# The commands this script exercises. Kept in sync with action.yml by the
# derivation checks immediately below, not by hand.
REPORT_CMD=(report --format sarif --config design-delta.json --out drift-report.sarif)
VERIFY_CMD=(verify --json --config design-delta.json --fail-on error)
# A non-default --dir, so the check-skills step's `dock-dir` pass-through is
# what is exercised, not the default it falls back to.
DOCK_CMD=(dock --check --dir agent-config)

echo "==> Deriving action.yml's surface and checking this script covers it"

# 1. Every input the steps reference is one the action declares. Miss this and
#    a renamed input silently resolves to the empty string at run time — the
#    flag it feeds just disappears, with no error anywhere.
DECLARED_INPUTS="$(sed -n '/^inputs:/,/^runs:/p' action.yml |
  grep -oE '^  [a-z0-9-]+:' | tr -d ' :' | sort -u)"
REFERENCED_INPUTS="$(sed -n '/^runs:/,$p' action.yml |
  grep -oE 'inputs\.[a-z0-9-]+' | sed 's/^inputs\.//' | sort -u)"
for input in $REFERENCED_INPUTS; do
  if ! printf '%s\n' "$DECLARED_INPUTS" | grep -qx "$input"; then
    echo "::error::action.yml references \`inputs.$input\`, which it does not declare" >&2
    exit 1
  fi
done
echo "OK    every referenced input is declared"

# 2. Every subcommand and flag action.yml's steps assemble is one this script
#    actually runs. Values interpolated from inputs ("$CONFIG_PATH") are
#    skipped — this checks the CLI surface, which is what a released action
#    can get wrong without any test noticing.
ACTION_TOKENS="$(grep -oE '^[[:space:]]*args\+?=\(.*' action.yml |
  sed -E 's/.*\(//; s/\)$//' | tr ' ' '\n' |
  grep -E '^(--[a-z-]+|[a-z]+)$' | sort -u)"
EXERCISED=" ${REPORT_CMD[*]} ${VERIFY_CMD[*]} ${DOCK_CMD[*]} "
for token in $ACTION_TOKENS; do
  case "$EXERCISED" in
  *" $token "*) ;;
  *)
    echo "::error::action.yml runs \`$token\`, which check-action.sh does not exercise" >&2
    echo "::error::update REPORT_CMD/VERIFY_CMD/DOCK_CMD in this script to match action.yml" >&2
    exit 1
    ;;
  esac
done
echo "OK    every subcommand and flag action.yml runs is exercised below"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "==> Packing the package as the release would"
npm pack --pack-destination "$WORK" >/dev/null
TARBALL="$(find "$WORK" -maxdepth 1 -name '*.tgz' -print -quit)"
if [ -z "$TARBALL" ]; then
  echo "::error::npm pack produced no tarball" >&2
  exit 1
fi
echo "    $(basename "$TARBALL")"

echo "==> Installing the tarball into a throwaway consumer project"
mkdir -p "$WORK/consumer"
cd "$WORK/consumer"
cat >package.json <<'JSON'
{ "name": "design-delta-action-check", "private": true, "type": "module" }
JSON
npm install "$TARBALL" --no-audit --no-fund --loglevel=error

# `{}` is a valid, vacuous config (validateConfig's own docs: no field is
# required) — a stand-in for a consumer with no contracts authored yet.
# Vacuous is exactly the case a smoke test should not choke on.
echo '{}' >design-delta.json

echo "==> design-delta ${REPORT_CMD[*]} (action.yml's sarif: \"true\" step)"
npx --yes design-delta "${REPORT_CMD[@]}"
if [ ! -f drift-report.sarif ]; then
  echo "::error::report --format sarif did not write drift-report.sarif" >&2
  exit 1
fi
if ! grep -q '"version": "2.1.0"' drift-report.sarif; then
  echo "::error::drift-report.sarif does not look like a SARIF 2.1.0 log" >&2
  cat drift-report.sarif >&2
  exit 1
fi
echo "OK    drift-report.sarif written"

# A vacuous config loads no contract, so verify checked nothing and must say
# so by failing (issue #130); `--allow-skipped` is the one way past it. The
# action hands verify's JSON to scripts/action/verify-summary.mjs (#154), so
# that script runs here against the tarball's real payload, from the source
# tree, as it runs from the action's own checkout.
SUMMARY_SCRIPT="$REPO_ROOT/scripts/action/verify-summary.mjs"
echo "==> design-delta ${VERIFY_CMD[*]} (action.yml's verify step)"
status=0
npx --yes design-delta "${VERIFY_CMD[@]}" >verify.json || status=$?
if [ "$status" -eq 0 ]; then
  echo "::error::verify exited 0 against a vacuous config that loads no contract" >&2
  exit 1
fi
if ! grep -q '"reason": "no contract loaded' verify.json; then
  echo "::error::verify failed on a vacuous config without naming the missing contracts" >&2
  cat verify.json >&2
  exit 1
fi
echo "OK    verify failed, naming that no contract loaded"
: >outputs
: >summary
if GITHUB_OUTPUT=outputs GITHUB_STEP_SUMMARY=summary node "$SUMMARY_SCRIPT" verify.json "$status" >/dev/null; then
  echo "::error::verify-summary.mjs exited 0 on a failed verify" >&2
  exit 1
fi
# Every output, from the tarball's real payload: a key verify --json does not
# emit would otherwise reach $GITHUB_OUTPUT as `undefined` (#154).
for output in error-count=0 warn-count=0 review-count=0 exempted-count=0 finding-count=0; do
  if ! grep -qx "$output" outputs; then
    echo "::error::verify-summary.mjs did not write \`$output\` from verify's payload" >&2
    cat outputs summary >&2
    exit 1
  fi
done
if ! grep -q '^health-score=' outputs || grep -q 'undefined' outputs summary ||
  ! grep -q 'design-delta verify: failed' summary; then
  echo "::error::verify-summary.mjs wrote no outputs or summary from verify's payload" >&2
  cat outputs summary >&2
  exit 1
fi
echo "OK    verify-summary.mjs wrote the outputs and the summary, and kept the failure"
if ! npx --yes design-delta "${VERIFY_CMD[@]}" --allow-skipped >verify.json; then
  echo "::error::verify --allow-skipped exited non-zero against a vacuous config" >&2
  exit 1
fi
if ! node "$SUMMARY_SCRIPT" verify.json 0 >/dev/null; then
  echo "::error::verify-summary.mjs failed a passing verify" >&2
  exit 1
fi
echo "OK    verify --allow-skipped passed"

echo "==> design-delta ${DOCK_CMD[*]} (action.yml's check-skills step)"
if npx --yes design-delta "${DOCK_CMD[@]}" >/dev/null; then
  echo "::error::dock --check exited 0 before dock had written anything" >&2
  exit 1
fi
npx --yes design-delta dock --dir agent-config >/dev/null
if ! npx --yes design-delta "${DOCK_CMD[@]}"; then
  echo "::error::dock --check exited non-zero right after dock wrote the same --dir" >&2
  exit 1
fi
echo "OK    dock --check passed on the --dir dock wrote"

echo
echo "Action integrity checks passed — the commands action.yml runs work"
echo "against the published tarball."
