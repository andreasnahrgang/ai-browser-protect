#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DIST="${DIST:-$ROOT/dist}"
IMAGE="pg-test6:local"
CONTAINER="pg-test6-local"
PORT="${TEST6_PORT:-9338}"

if [ ! -f "$DIST/manifest.json" ]; then
  echo "No extension build at $DIST. Run: npm run build:ext:enterprise" >&2
  exit 2
fi

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

cleanup
docker build -t "$IMAGE" "$ROOT/tools/test6"
docker run -d --name "$CONTAINER" --rm \
  -p "${PORT}:9223" \
  -v "$DIST:/ext/dist:ro" \
  --add-host chatgpt.com:127.0.0.1 \
  "$IMAGE"

for _ in $(seq 1 60); do
  if curl -sf "http://127.0.0.1:${PORT}/json/version" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

TEST6_CDP="http://127.0.0.1:${PORT}" node "$ROOT/tools/test6/run-test6.mjs"
