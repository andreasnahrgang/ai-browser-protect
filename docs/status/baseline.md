<!-- doc-face: evidence -->
# Baseline-Report

Snapshot des Repository-Zustands, bevor die Enterprise-Readiness-Arbeit beginnt.
Diese Datei wird als Teil von Phase 0.2 des Enterprise-Plans erzeugt.

| Feld | Wert |
|---|---|
| Datum (UTC) | 2026-11-26T12:39:29Z |
| Branch | `main` (trackt `b2b/main`) |
| Commit | `d44f932` — docs: Add comprehensive README, test report, deployment guide, architecture docs |
| Working Tree | **dirty** — 25 getrackte Dateien geändert (221 Einfügungen, 2.678 Löschungen), 19 untracked Dateien |
| Plattform | macOS (darwin, arm64) |
| Node.js | v22.22.3 |
| npm | 10.9.8 |
| Go | go1.27.1 darwin/arm64 |
| Rust | **nicht installiert** auf dieser Maschine (`rustc` / `cargo` nicht verfügbar) |

## Verifizierte Ergebnisse

| Prüfung | Befehl | Ergebnis |
|---|---|---|
| TypeScript | `npx tsc --noEmit -p tsconfig.json` | **PASS** (Exit 0) |
| Jest-Suites | `npm test -- --runInBand` | **PASS** — 81 / 81 Suites |
| Jest-Tests | `npm test -- --runInBand` | **PASS** — 936 / 936 Tests |
| Snapshots | `npm test -- --runInBand` | 0 |
| Laufzeit | `npm test -- --runInBand` | ~16 s |

## In diesem Snapshot nicht verifiziert

| Prüfung | Grund |
|---|---|
| `cargo test` (`npm run test:rust`) | Rust-Toolchain auf der Baseline-Maschine nicht installiert |
| `npm run build:ext` | Während der Baseline-Erfassung nicht ausgeführt |
| `npm run check:svelte` | Während der Baseline-Erfassung nicht ausgeführt |
| `npm run check:permissions` | Während der Baseline-Erfassung nicht ausgeführt |
| `npm run check:privacy-boundary` | Während der Baseline-Erfassung nicht ausgeführt |
| `npm run validate:ci` | Während der Baseline-Erfassung nicht ausgeführt |
| Playwright / Live-E2E | Benötigt Chrome und Modell-Assets; nicht ausgeführt |

## Zustand des Working Tree

Der Working Tree enthält einen laufenden Refactor, der noch nicht committet ist:

- 5 umbenannte und geänderte Dateien (`src/benchmark/*` → `benchmark/*`)
- 20 geänderte Dateien (Service Worker, Content Script, NER-Provider, Options-/Popup-Modelle, Tests, Webpack-Config)
- 19 untracked Dateien, darunter neue Background-Module:
  - `src/background/icon-manager.ts`
  - `src/background/local-ai-warmup.ts`
  - `src/background/message-router.ts`
  - `src/background/offscreen-lifecycle.ts`
  - `src/background/system-check-orchestrator.ts`
  - weitere neue Content-/Offscreen-/Shared-Module

**Konsequenz:** Das obige grüne Testergebnis gilt für den dirty Tree, nicht für `d44f932`.
Phase 0.1 muss diesen Zustand committen oder stashen, bevor ein Baseline-Tag erstellt wird.

## Zur Baseline bestätigte bekannte Lücken

- Kein `storage.managed_schema` in `manifest.json`; `loadSettings()` liest nur `chrome.storage.local`.
- `manifest.json` fehlen die Berechtigungen `alarms` und `nativeMessaging`, obwohl der Code beide APIs aufruft.
- Kein stabiler Extension-`key`; das Manifest des Native-Messaging-Host enthält noch `<EXTENSION_ID>`.
- Firmenregeln leben nur in der Offscreen-WASM-Instanz und werden nach dem Schließen des Offscreen-Dokuments nicht erneut angewendet.
- Keine Tests für `company-secrets-sync`, Managed Policy oder den Native-Messaging-Host.
- Es existiert nur ein GitHub-Actions-Workflow (`.github/workflows/build-company-secrets.yml`); er enthält Bash-Syntax in einem PowerShell-Schritt.
- `TEST_REPORT.md` und `README.md` verweisen auf Dateien, Skripte, Workflows und Ergebnisse, die im Repository nicht existieren.

## Fortschritt nach der Baseline (2026-11-26)

Der obige Snapshot zeichnet `d44f932` plus den dirty Tree auf. Seitdem ist die folgende P0-Arbeit auf `main` gelandet:

| Issue | Änderung | PR |
|---|---|---|
| #14 | Public-/Enterprise-Manifest-Varianten, `alarms`, Managed Schema, minimale Chrome-Version; stabiler Extension-Key in #183 | #174, #183 |
| #15 | Managed-Policy-Merge, Locks, UI und Enforcement; Test 6 offen | #175 |
| #16 | Chrome-kompatibles Managed-Policy-Schema | #175 |
| #17 | Firmenregeln nach einem Offscreen-Neustart erneut angewendet | #176 |
| #18 | Native-Messaging-Host-Protokoll v2, Signatur, ACLs, Installer | #177 |
| #92 | Least Privilege des Native Host und optionales Rules-Service-Konto | #202 |
| #37 | Rule-Validierungs-CLI, Dry-Run-Korpus, Konflikterkennung | #204 |
| #39 | Rule-Signing-Key-Ring und -Rotation | #205 |
| #34 | Fleet-Inventory-Status und MDM-Reader | #206 |
| #33 | Policy-Admin-CLI, Diff, Simulator, Beispiel-Tenant | #207 |
| #30 | Signierte Policy-Bundles mit Ablauf und Rollback | #208 |
| #31 | Notfall-Kill-Switch und Revocation-Audit | #209 |
| #41 | Rule-Lebenszyklus, Vier-Augen, hash-verkettetes Ledger | #210 |
| #42 | Rule-Verteilungskanäle und 7-Tage-Offline-Grace | #211 |
| #43 | Rule-Diagnose und datenschutzsichere Trefferzähler | #212 |
| #44 | Custom-Entity-Labels Ende-zu-Ende | #213 |
| #32 | Enforcement-Modi und per-Site-Policy | #214 |
| #56 | Bypass-Resistenz für Paste/Drop/IME/Kontextmenü | #215 |
| #45 | Rule-Test-Konsole | #216 |
| #58 | Weitere Seiten und Policy-Custom-Domains | #217 |
| #62 | Adapter-Health-Canary und -Diagnose | #218 |
| #61 | OS-Coverage-Matrix | dieser PR |
| #60 | Chromium-Browser-Matrix (Chrome/Edge manuell) | dieser PR, teilweise |
| #20 | Company-Secrets-, Policy- und NMH-Tests | #178 |
| #21 | CI-Baseline bei jedem PR und auf `main` | #178 |
| #24 | Exaktes Origin-Matching für kuratierte Seiten | #180 |
| #25 | Sichtbarer `protected`/`degraded`/`unprotected`-Seitenstatus und ein managed `failClosed`-Paste-Gate | #184 |
| #23 | Optionale AES-256-GCM-Vault-Envelope, Passphrase-Wrap, Lock/Unlock, Migration, Privacy-/DPIA-Docs | #186 |
| #22 | Lokales inhaltsfreies Audit-Log mit Hash-Kette, HMAC-Checkpoint, Retention, JSON-Export, Offline-Verifier | #187 |
| #19 | README-/Claim-Matrix-Bereinigung, `check:docs`-Gate, generierter `TEST_REPORT.md` | #189 |
| #15 | Automatisierte Test-6-Exact-Origin-Fixture | #190 |
| #185a | Idle-Auto-Lock löscht den Vault-Session-Key und zeichnet ein metadata-only Event auf | #191 |
| #185b | OS-Keystore-Vault-Key-Wrap über NMH (DPAPI/Keychain/libsecret) mit Passphrase-Fallback | #192 |
| #72/#91/#121 | Signierte Build-Artefakte, CycloneDX-SBOM, Sigstore-Bundles und Verifikations-Docs | #195 |
| #86 | Absendergebundene Runtime-Nachrichtenvalidierung | #196 |
| #38 | Regex-Sicherheit, ReDoS-Caps und Korpus | #197 |
| #88 | SAST (Semgrep) und DAST-Extension-Harness | #198 |
| #116 | Globale und modulweise Coverage-Gates | #199 |
| #40 | Atomares Anwenden von Firmenregeln, LKG und Rollback | #200 |
| #36 | Firmenregel-Schema v2 und v1-Migration | #201 |

Aktuelles `main` nach der Browser/OS-Matrix:

| Prüfung | Ergebnis |
|---|---|
| Jest | 1286 / 1286 Tests, 122 Suites |
| Rust | 93 Tests |
| Go | 93 Tests |
| `tsc --noEmit` | pass |
| `check:svelte` | 0 Fehler, 0 Warnungen |
| `check:docs` | pass (Links, Claims, generierter Report) |
| `check:extension-id` | pass, ID `gpjhocajjbfabmaamiabdnnmckfapbkl` |
| CI | `validate`, `go`, `scans` bei jedem PR; Artefakt-Job auf `main` |

Offen: Test 6 (#15). Der oben beschriebene dirty Tree ist weiterhin uncommittet und nicht Teil dieser Ergebnisse.

## Reproduktion

```bash
git rev-parse --short HEAD
git status --porcelain
npx tsc --noEmit -p tsconfig.json
npm test -- --runInBand
```
