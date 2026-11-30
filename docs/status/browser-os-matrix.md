# Browser and OS coverage matrix

The pilot must not assume that an extension that works in one browser/OS pair
works everywhere. This page records what CI actually exercises and what remains
manual.

## Browser matrix

| Browser | OS | Status | Evidence |
|---|---|---|---|
| Chromium / Chrome for Testing (Playwright) | Ubuntu (PRs), Windows (main tier), macOS (developer machine) | CI tiers | `DAST smoke` matrix, `PG_BROWSER=chromium`; see [ci-minutes-budget.md](ci-minutes-budget.md) |
| Google Chrome (branded) | Windows/macOS/Linux | **Manual/pilot** | Packaged install; branded builds block `--load-extension` |
| Microsoft Edge (branded) | Windows | **Manual/pilot** | Edge Add-ons (hidden) or self-hosted CRX via policy; developer-mode sideload only for the pilot |
| Firefox ESR | — | **Not supported/not validated** | Optional in D6; see limits |

The automated harness launches an unpacked build in Chromium (Chrome for
Testing). Google Chrome and Edge branded builds no longer accept
`--load-extension`, so those browsers need the packaged extension from the
store, an enterprise policy, or a manual developer-mode install. They remain a
manual pilot smoke, not a CI claim.

## OS matrix

| OS | Tests | Evidence |
|---|---|---|
| Ubuntu | Jest, Rust, Go, Go NMH, browser harness | `validate`, `go` matrix, `dast` matrix |
| Windows | Go NMH (DPAPI), installer/uninstaller, Chrome/Edge harness | `go` matrix, `Build Company Secrets`, `dast` matrix |
| macOS | Go NMH (Keychain), browser harness | developer machine (`go test ./...`, extension harness), manual pilot; no CI leg (billed at 10x, see [ci-minutes-budget.md](ci-minutes-budget.md)) |
| Linux | Go NMH (libsecret), browser harness | `go` matrix, `dast` matrix |

Native host installation is packaged and integration-tested on Windows. macOS
and Linux use the built binary and the OS keystore; they are covered by native
Go tests and the browser harness, but there is no MSI/Intune installer for them
yet.

## Running locally

```bash
npm ci
npm run build:ext

# bundled Chromium
npm run test:e2e:harness

# channel browsers
PG_BROWSER=chrome npm run test:e2e:harness   # only where the branded build allows loading
PG_BROWSER=msedge npm run test:e2e:harness   # only where the branded build allows loading
```

Playwright installs the requested channel with
`npx playwright install <browser>`; CI does this per matrix entry.

## Limits

- **Branded Chrome/Edge are not automated in CI.** Recent branded builds
  disable `--load-extension`; the CI harness uses Chromium/Chrome for Testing.
  A real Chrome/Edge packaged-install smoke remains manual.
- **Edge is a separate channel.** A Chrome Web Store listing reaches Edge only
  through a per-user "allow extensions from other stores" opt-in that no
  policy sets. Edge fleets use an Edge Add-ons listing (public or hidden) or a
  self-hosted CRX; Edge only force-installs a self-hosted extension on
  AD-joined Windows or MDM-managed macOS. See
  [ADR 0005](../adr/0005-extension-distribution.md#amendment-2026-11-29-edge-is-not-served-by-the-chrome-web-store).
- **Firefox ESR is not claimed.** The extension uses Chrome MV3 APIs, native
  messaging paths, and Playwright's Chromium extension loading. A Firefox port
  needs a separate packaging and test track.
- The browser matrix is a smoke test of the harness pages, not every supported
  chat provider. Real-account smoke remains a pilot checklist item.
- macOS/Linux do not have a signed installer in this repository; administrators
  deploy the extension and host binary through their own tooling.
- CI runners are not customer images. Browser extensions, proxies, and MDM
  policies can still differ on managed endpoints.
- A green matrix is evidence, not a compliance certification.

## CI references

- `.github/workflows/ci.yml` → `go` matrix (OS) and `dast` matrix (browser);
  pull requests run the Linux `dast` leg, `main` and dispatch add the Windows
  leg. Cost tiers: [ci-minutes-budget.md](ci-minutes-budget.md).
- `.github/workflows/docs.yml` → docs gate for Markdown-only pull requests.
- `.github/workflows/build-company-secrets.yml` → Windows installer and
  uninstall integration test.
