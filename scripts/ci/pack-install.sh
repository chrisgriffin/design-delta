# shellcheck shell=bash
#
# pack-install.sh — sourced by check-action.sh and check-package.sh, which
# both test the PUBLISHED tarball rather than the source tree: pack the
# package exactly as the release would, then install that tarball into a
# throwaway consumer project with no registry auth.
#
# `pack_and_install <consumer-name>`, run from the repo root, leaves the shell
# in the consumer project with the tarball installed. `$WORK` holds both and
# is removed on exit.

pack_and_install() {
  WORK="$(mktemp -d)"
  trap 'rm -rf "$WORK"' EXIT

  echo "==> Packing the package as the release would"
  npm pack --pack-destination "$WORK" >/dev/null
  local tarball
  tarball="$(find "$WORK" -maxdepth 1 -name '*.tgz' -print -quit)"
  if [ -z "$tarball" ]; then
    echo "::error::npm pack produced no tarball" >&2
    exit 1
  fi
  echo "    $(basename "$tarball")"

  echo "==> Installing the tarball into a throwaway consumer project"
  mkdir -p "$WORK/consumer"
  cd "$WORK/consumer"
  printf '{ "name": "%s", "private": true, "type": "module" }\n' "$1" >package.json
  npm install "$tarball" --no-audit --no-fund --loglevel=error
}
