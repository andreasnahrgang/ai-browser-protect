# Test 6 — managed policy survives a raw local write

Regression test for the content-script policy path. A real Chromium loads the
enterprise build and a managed policy with `enabled: false`, then a raw
`chrome.storage.local` write sets `enabled: true`. The content script must
re-read through `loadSettings()`, keep the managed value, and not intercept the
next paste.

## Requirements

- Docker Desktop (or another Docker daemon)
- Node.js dependencies installed (`npm ci`), including Playwright
- An enterprise extension build: `npm run build:ext:enterprise`

## Run

```bash
npm run build:ext:enterprise
npm run test:test6
```

`TEST6_PORT` overrides the default CDP port `9338`. `DIST` overrides the build
directory.

The runner builds a small Debian/Chromium image, starts a local HTTPS fixture at
the exact `https://chatgpt.com/` origin, mounts the policy at
`/etc/chromium/policies/managed/pg.json`, connects over CDP, and cleans up the
container.

## What it checks

| Step | Expected |
|---|---|
| Open the fixture with policy `enabled: false` | Chip says "Protection is off" |
| Read `chrome.storage.managed.get(null)` | `enabled: false`, `minConfidence: 0.9` |
| Raw-write `pg_settings.enabled = true`, `minConfidence = 0.31` from the service worker | Local values change |
| Wait for the content-script storage listener | Chip stays "Protection is off" |
| Re-read managed policy | Still `enabled: false` |
| Dispatch a paste into the composer | Not prevented |

## Scope

This verifies the policy precedence and content-script regression path in a real
Chromium with real managed storage. The page is a synthetic fixture at the exact
origin, not the real ChatGPT DOM. The real-site smoke test remains part of the
pilot checklist in `../../docs/release/smoke-test-checklist.md`.

## Result (2026-11-26)

Build `c835dbe`, Debian bookworm Chromium, extension ID
`gpjhocajjbfabmaamiabdnnmckfapbkl`:

```text
PASS Test 6
  chip before : Protection is off
  chip after  : Protection is off
  local raw write: enabled=true, minConfidence=0.31
  managed policy: enabled=false
  paste: prevented=false, observedPrevented=false
```
