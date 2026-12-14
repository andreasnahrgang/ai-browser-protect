<!-- doc-face: evidence -->
# Browser- und OS-Coverage-Matrix

Der Pilot darf nicht annehmen, dass eine Extension, die in einem Browser/OS-Paar
funktioniert, überall funktioniert. Diese Seite zeichnet auf, was CI tatsächlich
übt und was manuell bleibt.

## Browser-Matrix

| Browser | OS | Status | Evidenz |
|---|---|---|---|
| Chromium / Chrome for Testing (Playwright) | Ubuntu, Windows (alle CI-Tiers), macOS (Entwicklermaschine) | CI | `DAST smoke`-Matrix, `PG_BROWSER=chromium`; siehe [ci-minutes-budget.md](ci-minutes-budget.md) |
| Google Chrome (gebrandet) | Windows/macOS/Linux | **Manuell/Pilot** | Paketierte Installation; gebrandete Builds blocken `--load-extension` |
| Microsoft Edge (gebrandet) | Windows | **Manuell/Pilot** | Edge Add-ons (versteckt) oder selbst gehostetes CRX per Policy; Developer-Mode-Sideload nur für den Pilot; API-Abdeckung: [browser-support-matrix.md](browser-support-matrix.md) |

Der automatisierte Harness startet einen unpacked Build in Chromium (Chrome for
Testing). Gebrandete Builds von Google Chrome und Edge akzeptieren
`--load-extension` nicht mehr, daher brauchen diese Browser die paketierte Extension aus
dem Store, eine Enterprise-Policy oder eine manuelle Developer-Mode-Installation. Sie bleiben ein
manueller Pilot-Smoke-Test, keine CI-Aussage.

## OS-Matrix

| OS | Tests | Evidenz |
|---|---|---|
| Ubuntu | Jest, Rust, Go, Go NMH, Browser-Harness | `validate`, `go`-Matrix, `dast`-Matrix |
| Windows | Go NMH (DPAPI), Installer/Uninstaller, Chrome/Edge-Harness | `go`-Matrix, `Build Company Secrets`, `dast`-Matrix |
| macOS | Go NMH (Keychain), Browser-Harness | Entwicklermaschine (`go test ./...`, Extension-Harness), manueller Pilot; kein CI-Leg (mit 10x abgerechnet, siehe [ci-minutes-budget.md](ci-minutes-budget.md)) |
| Linux | Go NMH (libsecret), Browser-Harness | `go`-Matrix, `dast`-Matrix |

Die Installation des Native Host ist auf Windows paketiert und per Integrationstest geprüft. macOS
und Linux nutzen das gebaute Binary und den OS-Keystore; sie werden durch native
Go-Tests und den Browser-Harness abgedeckt, aber es gibt noch keinen MSI/Intune-Installer für sie.

## Lokal ausführen

```bash
npm ci
npm run build:ext

# gebündeltes Chromium
npm run test:e2e:harness

# Channel-Browser
PG_BROWSER=chrome npm run test:e2e:harness   # nur wo der gebrandete Build das Laden erlaubt
PG_BROWSER=msedge npm run test:e2e:harness   # nur wo der gebrandete Build das Laden erlaubt
```

Playwright installiert den angeforderten Channel mit
`npx playwright install <browser>`; CI tut das pro Matrix-Eintrag.

## Grenzen

- **Gebrandetes Chrome/Edge werden in CI nicht automatisiert.** Neuere gebrandete Builds
  deaktivieren `--load-extension`; der CI-Harness nutzt Chromium/Chrome for Testing.
  Ein echter Paketinstall-Smoke-Test für Chrome/Edge bleibt manuell.
- **Edge ist ein separater Kanal.** Ein Chrome-Web-Store-Listing erreicht Edge nur
  über ein per-user „allow extensions from other stores“-Opt-in, das keine
  Policy setzt. Edge-Flotten nutzen ein Edge-Add-ons-Listing (öffentlich oder versteckt) oder ein
  selbst gehostetes CRX; Edge erzwingt die Installation einer selbst gehosteten Extension nur auf
  AD-beigetretenem Windows oder MDM-verwaltetem macOS. Siehe
  [ADR 0005](../adr/0005-extension-distribution.md#amendment-2026-11-29-edge-is-not-served-by-the-chrome-web-store).
- **Firefox ist dauerhaft außerhalb des Geltungsbereichs.** Die Extension nutzt Chrome-MV3-APIs
  und Native Messaging, und kein Business Case finanziert einen separaten Firefox-
  Packaging-, Signing- und Test-Track. Siehe
  [ADR 0004](../adr/0004-platform-scope.md#amendment-2026-11-29-firefox-is-permanently-out-of-scope).
- Die Browser-Matrix ist ein Smoke-Test der Harness-Seiten, nicht jedes unterstützten
  Chat-Providers. Der Real-Account-Smoke-Test bleibt ein Punkt der Pilot-Checkliste.
- macOS/Linux haben in diesem Repository keinen signierten Installer; Administratoren
  deployen die Extension und das Host-Binary über ihre eigene Tooling-Umgebung.
- CI-Runner sind keine Kunden-Images. Browser-Extensions, Proxies und MDM-
  Policies können auf verwalteten Endpunkten trotzdem abweichen.
- Eine grüne Matrix ist Evidenz, keine Compliance-Zertifizierung.

## CI-Referenzen

- `.github/workflows/ci.yml` → `go`-Matrix (OS) und `dast`-Matrix (Browser),
  Linux und Windows auf jedem Tier. Kostentiers:
  [ci-minutes-budget.md](ci-minutes-budget.md).
- `.github/workflows/docs.yml` → Docs-Gate für reine Markdown-Pull-Requests.
- `.github/workflows/build-company-secrets.yml` → Windows-Installer- und
  Uninstall-Integrationstest.
