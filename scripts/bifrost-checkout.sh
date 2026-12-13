#!/usr/bin/env bash
# Prepare a pinned Bifrost checkout and the exact Go toolchain for the native
# plugin block. Shallow clone at the recorded commit; safe to re-run.
#
# Usage: scripts/bifrost-checkout.sh [target-dir]
# Env:   BIFROST_REPO, BIFROST_REF, BIFROST_DIR, GO_TOOLCHAIN
set -euo pipefail

BIFROST_REPO="${BIFROST_REPO:-https://github.com/maximhq/bifrost}"
BIFROST_REF="${BIFROST_REF:-1b9b36db030e7370cf0964d67373746f4c9c95d2}"
TARGET="${1:-${BIFROST_DIR:-$(pwd)/.bifrost}}"
GO_TOOLCHAIN="${GO_TOOLCHAIN:-go1.27.4}"

if [ ! -d "$TARGET/.git" ]; then
  mkdir -p "$TARGET"
  git -C "$TARGET" init -q
  git -C "$TARGET" remote add origin "$BIFROST_REPO"
fi

git -C "$TARGET" fetch --depth 1 origin "$BIFROST_REF"
git -C "$TARGET" checkout --force FETCH_HEAD
git -C "$TARGET" submodule update --init --recursive

echo "Bifrost at $(git -C "$TARGET" rev-parse --short HEAD) in $TARGET"
GOTOOLCHAIN="$GO_TOOLCHAIN" go version
