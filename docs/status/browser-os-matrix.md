# Browser and OS coverage matrix

The pilot must not assume that an extension that works in one browser/OS pair
works everywhere. This page records what CI actually exercises and what remains
manual.

## Browser matrix

| Browser | OS | Status | Evidence |
|---|---|---|---|
| Chromium (Playwright bundled) | Ubuntu, macOS | CI | `DAST smoke` matrix, `PG_BROWSER=chromium` |
| Google Chrome (channel) | Ubuntu, Windows | CI | `DAST smoke` matrix, `PG_BROWSER=chrome` |
| Microsoft Edge (channel) | Windows | CI | `DAST smoke` matrix, `PG_BROWSER=msedge` |
| Chrome/Edge | Windows | Installer | `Build Company Secrets` Windows workflow |
| Firefox ESR | — | **Not supported/not validated** | Optional in D6; see limits |

The harness launches the unpacked build with the extension loaded. It is a
smoke of the built artifact, not the Chrome Web Store or Edge Add-ons listing.

## OS matrix

| OS | Tests | Evidence |
|---|---|---|
| Ubuntu | Jest, Rust, Go, Go NMH, browser harness | `validate`, `go` matrix, `dast` matrix |
| Windows | Go NMH (DPAPI), installer/uninstaller, Chrome/Edge harness | `go` matrix, `Build Company Secrets`, `dast` matrix |
| macOS | Go NMH (Keychain), browser harness | `go` matrix, `dast` matrix |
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
PG_BROWSER=chrome npm run test:e2e:harness
PG_BROWSER=msedge npm run test:e2e:harness
```

Playwright installs the requested channel with
`npx playwright install <browser>`; CI does this per matrix entry.

## Limits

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

- `.github/workflows/ci.yml` → `go` matrix (OS) and `dast` matrix (browser).
- `.github/workflows/build-company-secrets.yml` → Windows installer and
  uninstall integration test.
