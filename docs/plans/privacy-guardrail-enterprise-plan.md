<!-- doc-face: internal -->
> Interner Arbeitsplan (ADR 0013) — keine externen Claims. Begriffe in diesem Plan beschreiben Ziele und Backlog, nicht den Ist-Zustand des Produkts.
# Privacy Guardrail — Enterprise-Readiness-Plan und GitHub-Issue-Backlog

| Feld | Wert |
|---|---|
| Repository | `/Users/andreasnahrgang/Github/pii-guardrail-browser-extension` |
| Branch / Stand | `main`, getrackt gegen `b2b/main`; letzter Commit `d44f932` |
| Baseline | Public Beta `0.5.0` + B2B-Commit `e9373ed` + uncommitteter Refactor |
| Datum | 2026-11-26 |
| Status | **Backlog angelegt** (125 Issues, #3-#127) in [andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets). Phase 0 gestartet. |
| Ziel | Vom assistiven Public-Beta-Plugin zur enterprisefähigen, administrierbaren und auditierbaren Lösung |

> **Interpretation „Pfeil“:** Jeder Datenfluss/Pfeil in den Architekturdiagrammen (README, `docs/ARCHITECTURE.md` (internes, nicht versioniertes Dokument)) sowie jedes Modul und jede Dokumentationsaussage wurde gegen den Code geprüft.

---

## 0. Management Summary

Das Repo hat eine gute lokale Detection-Basis, aber die B2B-/Enterprise-Schicht ist überwiegend **dokumentiert, nicht implementiert oder nicht verdrahtet**. Die zehn größten Blocker:

| # | Blocker | Evidenz | Wirkung |
|---|---------|---------|---------|
| 1 | Managed Policy nicht angeschlossen | `manifest.json` ohne `storage.managed_schema`; `loadSettings()` liest nur `chrome.storage.local` | Intune/GPO-Policy wird ignoriert |
| 2 | Fehlende Permissions | Manifest: nur `storage`, `offscreen`, `tabs`; Code nutzt `chrome.alarms`, `sendNativeMessage` | Service Worker kann beim Laden sterben; Sync/NMH kaputt |
| 3 | Company Rules gehen verloren | Regeln nur im WASM-Speicher; Offscreen-Idle schließt Dokument; `ensureOffscreen()` rehydriert nicht | Company Secrets stillschweigend inaktiv |
| 4 | Managed-Policy-Schema falsch | Wrapper `{name,description,version,schema}`; Chrome erwartet JSON-Schema auf Root; `companySecrets.additionalProperties:false` ohne `rules` | Policy-Validierung schlägt fehl |
| 5 | Extension-ID instabil | Kein `key` im Manifest; NMH-Manifest mit `<EXTENSION_ID>` | Native Messaging blockiert |
| 6 | Kein Audit/SIEM | Doku verspricht `audit-logger.ts`, `incident-reporter.ts`, Hash-Chain, mTLS; Code enthält nichts davon | NIS2/KRITIS-/AI-Act-Nachweise nicht belastbar |
| 7 | Doku überzeichnet | README/ARCHITECTURE/TEST_REPORT verweisen auf nicht existierende Dateien, Skripte, Workflows, Tests | Rechtliches Risiko, Vertrauensverlust |
| 8 | Keine Company-Secrets-Tests | Keine `company-secrets-sync.test.ts`; TEST_REPORT behauptet 5 Tests | Regressionen unentdeckt |
| 9 | NMH ungehärtet | Keine Signaturprüfung, kein `io.ReadFull`, keine ACLs, Platzhalter-ID, fehlerhaftes Build-Skript | Supply-Chain-/Tamper-Risiko |
| 10 | Kein Enforcement | Assistiv; „paste-original“ möglich; Doku behauptet „non-bypassable“ | Enterprise-DLP-Anforderung nicht erfüllt |

**Sofortmaßnahme:** Arbeitsbaum stabilisieren (25 geänderte Dateien, 2.678 Deletions, viele untracked Module), dann P0-Blocker abarbeiten.

---

## 1. Repo-Stand

| Punkt | Befund |
|---|---|
| Branch | `main`, Tracking `b2b/main` |
| Commits | `d44f932` Doku, `e9373ed` Company Secrets, `867306f` Public 0.5.0 |
| Arbeitsbaum | 25 geänderte Dateien, 2.678 Deletions, zahlreiche untracked Module |
| Tests | 81 Suites, ~748 deklarierte Testfälle; `npx tsc --noEmit` läuft sauber |
| Modelle | `generated/models/...` fehlt; `dist/` 39 MB ohne NER-Modell |
| CI | Nur `.github/workflows/build-company-secrets.yml`; kein `ci.yml`, kein `release.yml` |
| Lizenz | MIT; Enterprise-Vertrieb/DPA/SLA nicht vorbereitet |

---

## 2. Pfeil-/Datenfluss-Analyse

Legende: ✅ implementiert · 🟡 teilweise/fragil · ❌ fehlt oder kaputt

| # | Pfeil / Datenfluss | Implementierung | Status | Risiko / Lücke |
|---|---|---|---|---|
| 1 | Nutzer-Paste → Content Script | `src/content/paste-interceptor.ts` | ✅ | Tippen, Drag&Drop, IME, Kontextmenü teils ungedeckt |
| 2 | Content → Background (`DETECT_PII`) | `src/background/message-router.ts` | ✅ | Keine Sender-/Origin-Validierung |
| 3 | Background → Offscreen | `offscreen-lifecycle.ts` | ✅ | Offscreen-Close verliert Company Rules |
| 4 | Offscreen → WASM | `src/offscreen/wasm-bridge.ts`, `crate/src/lib.rs` | ✅ | Keine Laufzeit-Integritätsprüfung |
| 5 | WASM → NER | `src/offscreen/detection.ts`, `ner-provider.ts` | ✅ | Modellversion/-herkunft nicht signiert |
| 6 | Offscreen → Background (`PII_RESULT`) | `src/offscreen/offscreen.ts` | ✅ | Fehler → leere Spans (fail open) |
| 7 | Background → Content | `content-script.ts` | ✅ | Kein Schutz gegen manipulierte Antworten |
| 8 | Content → Review-Overlay | `ReviewOverlay.svelte` | ✅ | Dismissbar; „non-bypassable“ falsch |
| 9 | Content → Anonymizer/Vault | `anonymizer.ts`, `identity-vault.ts` | ✅ | Vault im Klartext in `storage.local` |
| 10 | Content → `storage.local/session` | `src/shared/storage.ts` | ✅ | Keine Verschlüsselung/Retention/Integrität |
| 11 | Content → Composer | `site-adapters/*` | ✅ | Nur 4 Sites; Adapter-Brüche |
| 12 | Response Observer → Banner | `response-observer.ts`, `de-anon-banner.ts` | ✅ | Kein Audit |
| 13 | Background → `storage.managed` | `company-secrets-sync.ts` | 🟡 | Kein `managed_schema`; `loadSettings()` ignoriert managed |
| 14 | Background → `storage.local/session` | `storage.ts`, `service-worker.ts` | ✅ | Session-Zugriff global freigeschaltet |
| 15 | Background → NMH | `sendNativeMessage(...)` | ❌ | `nativeMessaging` fehlt; Extension-ID Platzhalter |
| 16 | NMH → `company-secrets.json` | `native-messaging-host/main.go` | 🟡 | Keine Signatur/ACL; `os.Stdin.Read` statt `io.ReadFull` |
| 17 | Intune → Managed Policy | Doku: OMA-URI | ❌ | Falscher/unverifizierter Pfad; Schema falsch |
| 18 | Intune → Win32 App | `install.ps1`, `build-intune.ps1` | 🟡 | Bash-Syntax in PowerShell; keine Signierung/ACL |
| 19 | Background → Audit-Log | Doku: `audit-logger.ts` | ❌ | Existiert nicht; nur lokales Sync-Array |
| 20 | Background → SIEM | Doku: `incident-reporter.ts` | ❌ | Keine Netzwerk-/Queue-/mTLS-Implementierung |
| 21 | Background → JWT-Refresh | Doku: Alarm `token-refresh` | ❌ | Kein JWT, kein Token, kein Alarm |
| 22 | Offscreen → Vault | Doku-Diagramm | ❌ | Vault wird von Content/Shared genutzt |
| 23 | Content → Clipboard-Toast | `clipboard-interceptor.ts` | ✅ | Kein Audit von Copy/Reveal |
| 24 | Extension → Update-Kanal | keine `update_url`, kein CRX | ❌ | Kein Enterprise-Update/Rollback |
| 25 | Extension → Edge-Store | Doku: `delivery:edge` | ❌ | Skript existiert nicht |

---

## 3. Dokumentations-Audit

| Dokument | Behauptung | Realität | Konsequenz |
|---|---|---|---|
| `README.md` | „Enterprise-grade“, „KRITIS/BSI-compliant“, „EU AI Act High-Risk“ | Keine Zertifizierung; `SECURITY.md` sagt „not a compliance product“ | Rechtliches Risiko; Positioning korrigieren |
| `README.md` | Docs `ENGINE_API.md`, `TRAINING_GUIDE.md`, `DEPLOYMENT.md`, `SBOM.md`, `TROUBLESHOOTING.md` | Alle fünf fehlen | Linkcheck + Claim-Matrix |
| `README.md` | `pnpm`, Git LFS, `pnpm run sbom`, `delivery:edge` | npm/`package-lock.json`, kein `.gitattributes`, kein `sbom`-Script | Doku korrigieren oder Skripte bauen |
| `README.md` | 983 Tests, 100 % grün | TEST_REPORT: 936/3 failed; Repo: ~748 Testfälle; keine Company-Secrets-Tests | Testreport generieren |
| `README.md` | Hash-chained Audit-Log | Nicht vorhanden | Implementieren oder entfernen |
| `docs/ARCHITECTURE.md` (internes, nicht versioniertes Dokument) | `audit-logger.ts`, `incident-reporter.ts`, `docs/ai-act/risk-management.md` | Fehlen | Wie oben |
| `docs/ARCHITECTURE.md` (internes, nicht versioniertes Dokument) | JWT-Refresh, Drift Detection, SIEM | Fehlen | Wie oben |
| `docs/ARCHITECTURE.md` (internes, nicht versioniertes Dokument) | „ReviewOverlay mandatory (non-bypassable)“ | „paste-original“ möglich | Enforcement-Entscheidung |
| `docs/ARCHITECTURE.md` (internes, nicht versioniertes Dokument) | „AES-256 (OS)“ | Chrome Storage ist nicht durch die Extension AES-256-verschlüsselt | Aussage korrigieren oder Vault verschlüsseln |
| `docs/DEPLOYMENT_B2B.md` | OMA-URI `.../Extensions/{ID}/companySecrets` | Chrome Managed Storage nutzt `3rdparty.extensions.<id>.storage`/Extension-Policy | Gegen Chromium-Policy-Liste verifizieren |
| `docs/DEPLOYMENT_B2B.md` | CI `ci.yml`, `release.yml` | Existieren nicht | Bauen oder entfernen |
| `docs/DEPLOYMENT_B2B.md` | Signed CRX, SBOM, SIEM | Nicht vorhanden | Wie oben |
| `TEST_REPORT.md` | Company-Secrets-Tests, 94 % Coverage, Sign-off | Keine Tests/Coverage-Konfiguration | Historical/aspirational markieren oder löschen |
| `SECURITY.md` / `PRIVACY.md` | Beta, keine Telemetrie, keine Compliance-Garantie | Widerspricht README | Eine Stimme, ein Positioning |
| `docs/security/threat-model.md` | Beta-Threat-Model ohne NMH/Policy/Rules/Audit | Veraltet | Threat Model v2 |
| `CHANGELOG.md` | 0.5.0 Public Beta | B2B-Änderungen fehlen | Enterprise-Release-Train |

---

## 4. Enterprise-Feature-Katalog

Priorität: **P0** = vor jedem Enterprise-Pilot · **P1** = für GA · **P2** = Reifegrad/Differenzierung.

### 4.1 Feature-Register

Jede Zeile ist ein eigenes GitHub-Issue. Labels ergeben sich aus `P<Priorität>`, `phase:<Phase>`, `feature:<ID>`, `area:<Bereich>`, `type:feature`.

#### A. Policy & Administration

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| A1 | Chrome-Managed-Policy verdrahten | P0 | 1 | `managed_schema` im Manifest; Schema in `dist/`; managed > local > defaults; Test |
| A2 | Locked Settings erzwingen | P0 | 1 | UI deaktiviert gelockte Felder; `saveSettings()` ignoriert sie; Runtime-Test |
| A3 | Policy-Validierung/Version/Status | P1 | 1 | Ungültige Policy wird abgelehnt; Quelle/Version in UI; Test |
| A4 | Live-Policy-Updates/Fail-safe | P1 | 1 | `storage.onChanged` lädt neu; Fail-closed konfigurierbar; kein Neustart |
| A5 | Signierte Policy-Bundles | P1 | 2 | Signatur/Key-ID/Expiry/Rollback-Counter geprüft; Test |
| A6 | Kill-Switch/Emergency-Revoke | P1 | 2 | Policy deaktiviert Detection/Rules binnen eines Syncs; Audit |
| A7 | Enforcement-Modi/Per-Site-Policy | P1 | 2 | assistive/warn/block; per Site; policy-gelockt; Test |
| A8 | Admin-CLI/Policy-Simulator/Diff | P1 | 2 | validate/sign/diff/simulate; Sample-Tenant; CI |
| A9 | Fleet-Inventory/Compliance-Report | P1 | 3 | MDM-lesbarer Status; Version/Policy/Last-Sync; keine PII |
| A10 | Tenant-Scoping/Multi-Tenant | P2 | 2 | Tenant-ID in Policy/Audit; Isolation; Test |

#### B. Company Secrets & Rules

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| B1 | Rule-Schema v2 | P0 | 1 | Schema + Migration v1→v2; Validierung; Test |
| B2 | Validation-CLI/Dry-Run/Konflikte | P1 | 2 | Ungültige/konfliktäre Regeln abgelehnt; Dry-Run-Korpus |
| B3 | Regex-Sicherheit/ReDoS-Schutz | P0 | 2 | RE2-Subset; Längen-/Match-/Zeitlimits; ReDoS-Korpus in CI |
| B4 | Rule-Signierung/Verifikation | P1 | 2 | Unsigned/Tampered abgelehnt; Key-Rotation; Test |
| B5 | Atomares Apply/LKG/Rollback | P0 | 1 | Ungültiges Bundle ohne Wirkung; LKG; Rollback; Test |
| B6 | Rule-Lifecycle/4-Augen | P1 | 2 | Draft/Review/Approve/Publish/Retire; Audit |
| B7 | Verteilkanäle/Offline-Grace | P1 | 2 | MDM/NMH/HTTPS; 7 Tage offline; LKG |
| B8 | Rule-Status/Diagnose/Hit-Counter | P1 | 2 | Count/Last-Sync/Fehler; privacy-sichere Counter |
| B9 | Custom Entity Types end-to-end | P1 | 2 | WASM/UI/Placeholder/Kategorien; Test |
| B10 | Rule-Testkonsole | P2 | 2 | Sample-Paste → Treffer; keine Datenübertragung |

#### C. Audit, SIEM, Observability

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| C1 | Hash-chained Audit-Log | P0 | 3 | Append-only; Verify; Events; keine Inhalte; Test |
| C2 | Privacy-IDs/Redaction | P0 | 3 | HMAC; keine PII; konfigurierbar; Test |
| C3 | Retention/Export | P1 | 3 | Retention; JSONL/CSV; Checksum; Test |
| C4 | Tamper-Verification | P1 | 3 | Edit/Delete/Reorder erkannt; CLI; Test |
| C5 | SIEM-Forwarder | P1 | 3 | mTLS; Batching; Retry/Spool; Kill-Switch; Test |
| C6 | Health/Inventory/Dashboard | P1 | 3 | Lokaler Snapshot; MDM; keine PII |
| C7 | Alerting/Incident-Integration | P2 | 3 | Severity-Mapping; Webhook; Runbook |
| C8 | Policy-/Rule-Change-Audit | P1 | 3 | Jede Änderung mit Actor/Diff-Hash |
| C9 | Redigiertes Support-Bundle | P1 | 3 | Ein-Klick; keine PII; dokumentiert |

#### D. Enforcement & Coverage

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| D1 | Enforcement-Modi | P1 | 4 | assistive/warn/block; policy-gelockt; Test |
| D2 | Bypass-Resistenz | P1 | 4 | Paste/Drop/IME/Kontextmenü; warnen/blocken; Test |
| D3 | Protected/Unprotected-Status | P0 | 4 | Sichtbarer Status; Fail-closed-Option; Test |
| D4 | Weitere Sites/Custom Domains | P1 | 4 | Policy-gesteuerte Registrierung; 4 neue Sites |
| D5 | Exakte Origin-Prüfung | P0 | 4 | `new URL()`; kein `startsWith`; Test gegen Evil-Domain |
| D6 | Browser-Coverage | P1 | 4 | Chrome/Edge; optional Firefox ESR; Matrix |
| D7 | OS-Coverage | P1 | 4 | Windows/macOS/Linux; Installation getestet |
| D8 | Adapter-Health/Canary | P1 | 4 | Selektor-Checks; Alarm; Test |
| D9 | Override mit Begründung | P2 | 4 | Grund erforderlich; Audit; optional 4-Augen |

#### E. Crypto & Data Protection

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| E1 | Vault-Verschlüsselung at rest | P0 | 5 | AES-256-GCM; OS-Keystore/Passphrase; Migration |
| E2 | Key-Management/Rotation/Recovery | P1 | 5 | Rotation; Recovery; Lock/Unlock; Test |
| E3 | Retention/Secure Delete/DSAR | P1 | 5 | Export/Delete; Secure Wipe; Test |
| E4 | Storage-Integrität/Recovery | P1 | 5 | Checksum; Korruption → kontrollierter Reset |
| E5 | Privacy Boundary aktualisieren | P0 | 5 | NMH/Policy/Audit/SIEM dokumentiert; DPIA-Entwurf |

#### F. Deployment & Lifecycle

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| F1 | Installer MSI/MSIX/PKG/DEB/RPM | P1 | 6 | Silent Install/Uninstall/Upgrade |
| F2 | MDM-Templates | P1 | 6 | Intune/GPO-ADMX/Jamf/Workspace ONE; Samples |
| F3 | Distribution/Update-Kanal | P1 | 6 | Private CWS oder CRX; `update_url`; Ringe |
| F4 | Code-Signing/Checksums | P0 | 6 | CRX3/Authenticode/Notarization/GPG; SHA-256 |
| F5 | Staged Rollout/Pinning/Rollback | P1 | 6 | Ringe; Pinning; Rollback < 1 h |
| F6 | Air-Gap/Offline-Install | P1 | 6 | Offline-Bundle; Modell-Integrität |
| F7 | Upgrade/Migration/Downgrade | P1 | 6 | 0.5.0 → Enterprise ohne Datenverlust |
| F8 | Uninstall/Cleanup | P2 | 6 | Dateien/Registry entfernt; Policy-Daten geregelt |

#### G. Detection Quality

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| G1 | Benchmark-Gates | P1 | 7 | OpenPII + Tenant-Korpora; CI blockiert Regression |
| G2 | Mehrsprachigkeit | P1 | 7 | DE/EN/FR; Language Detection; Test |
| G3 | Per-Tenant-Tuning | P2 | 7 | Thresholds per Policy; Test |
| G4 | FP/FN-Feedback-Loop | P2 | 7 | Lokal, opt-in, aggregiert, keine PII |
| G5 | Drift/Model Card | P1 | 7 | Version/Hash/Card; Drift-Report |
| G6 | Context/Custom Recognizer | P1 | 7 | Regeln + Tests + Doku |
| G7 | Performance-Budgets | P1 | 7 | p95/Memory/Bundle in CI |

#### H. Security Engineering

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| H1 | Threat Model v2 | P0 | 0 | STRIDE; NMH/Policy/Rules/Audit/Supply Chain; Review |
| H2 | Permission-Minimierung/Audit | P0 | 1 | Exakte Liste; Audit-Test; Begründung |
| H3 | Message-/Sender-/Origin-Validierung | P0 | 7 | Schema + `sender.id` + URL; Reject-Test |
| H4 | CSP/SRI/Integrity-Manifest | P1 | 7 | Keine Remote-Assets; Hashes; Test |
| H5 | SAST/DAST/Dependency/License/Secret-Scans | P0 | 7 | CI; keine High/Critical offen |
| H6 | Fuzzing | P1 | 7 | Regex/JSON/NMH; Corpus in CI |
| H7 | Penetrationstest | P1 | 10 | Extern; Report; Remediation; Retest |
| H8 | SBOM/Provenance/Reproducible | P1 | 8 | CycloneDX; SLSA; reproduzierbar |
| H9 | ACL/Least Privilege | P0 | 1 | ProgramData-ACL; Service-Account; Test |
| H10 | VDP/SLA/Incident Response | P1 | 8 | Policy; SLA; Advisory; Runbook |

#### I. Compliance & Legal

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| I1 | AI-Act-Einstufung/Transparenz | P1 | 8 | Klassifikation; Transparenztexte |
| I2 | GDPR/DPIA/TOMs/DPA | P1 | 8 | DPIA; TOMs; AVV; Verzeichnis |
| I3 | NIS2/KRITIS/BSI-Mapping | P1 | 8 | Mapping; Evidenz; keine Overclaims |
| I4 | ISO 27001/C5-Gap | P2 | 8 | Gap-Analyse; Roadmap |
| I5 | Security Whitepaper/Pen-Test-Summary | P1 | 8 | Architektur; Controls; Summary |
| I6 | EULA/OSS/Exportkontrolle | P1 | 8 | EULA; Lizenzaudit; Klassifikation |
| I7 | Incident-/Breach-Prozess | P1 | 8 | Runbook; Rollen; Fristen |
| I8 | Data Residency/Subprozessoren | P2 | 8 | Liste; Regionen; DPA |

#### J. UX, i18n, Accessibility

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| J1 | DE/EN-Lokalisierung | P1 | 7 | Sprachumschaltung; Test |
| J2 | WCAG 2.2 AA | P1 | 7 | Audit; Fixes; Statement |
| J3 | Onboarding/Admin- vs. User-Modus | P1 | 7 | Flows; Test |
| J4 | Status-/Fehlercodes | P1 | 2 | Katalog; UI; Doku |
| J5 | Enterprise-Branding | P2 | 7 | Logo/Farben per Policy |
| J6 | Blocked-/Override-UX | P1 | 4 | Klarer Grund; nächste Schritte |

#### K. Dokumentation & Support

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| K1 | Admin Guide | P1 | 9 | Installation/Policy/Rules/Ops; Review |
| K2 | Policy-/Rule-Referenz | P1 | 9 | Schema/Beispiele/Limits |
| K3 | Deployment-Runbooks | P1 | 9 | pro OS/MDM; getestet |
| K4 | Ops/SIEM/Troubleshooting | P1 | 9 | Runbooks; Alerts; Test |
| K5 | Kompatibilität/Grenzen/Migration | P1 | 9 | Matrix; Known Issues |
| K6 | Docs-as-Code/Claim-Matrix | P0 | 0 | Linkcheck; Claim-Matrix; CI |
| K7 | Support-Portal/SLA/Status | P1 | 9 | Portal; SLA; Status-Page |
| K8 | Training/Enablement | P2 | 9 | Materialien; Workshop |

#### L. QA & Release

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| L1 | Teststrategie/Coverage-Gates | P0 | 7 | Pyramide; Matrix; Gates |
| L2 | Company-/Policy-/NMH-Tests | P0 | 1 | Unit/Integration/E2E; Coverage |
| L3 | Enterprise-E2E | P1 | 7 | Policy→Rule→Paste→Audit; CI |
| L4 | Chaos/Resilienz | P1 | 7 | SW-Restart/Offline/Quota; kein stiller Ausfall |
| L5 | Cross-Browser-/Site-Matrix | P1 | 7 | Matrix; Canary |
| L6 | CI/CD/Signing/Provenance | P0 | 1 | Pipelines; signierte Artefakte |
| L7 | Upgrade-/Rollback-Tests | P1 | 6 | Tests; Rollback |

#### M. Commercial

| ID | Feature | Prio | Phase | Akzeptanzkriterien (DoD) |
|---|---|---|---|---|
| M1 | Lizenzmodell/Pricing/Support-Tiers | P1 | 8 | Modell; Tiers; Vertrag |
| M2 | SLA/Support-Prozess | P1 | 9 | SLA; Eskalation; Reporting |
| M3 | Partner-/Reseller-Programm | P2 | 10 | Programm; Enablement |
| M4 | Referenzkunden/Case Studies | P2 | 10 | Case Studies; Metriken |
| M5 | Professional Services | P2 | 10 | Angebote; SOW; Pricing |

---

## 5. Schritt-für-Schritt-Plan

### Phase 0 — Stabilisieren und Wahrheit herstellen (1–2 Wochen)

**Ziel:** Reproduzierbarer, ehrlicher Baseline-Stand.

**0.1 Arbeitsstand sichern** — Untracked Module committen; Branch `enterprise/main`; Tag `v0.5.0-b2b-baseline`; `git status` clean.
**0.2 Baseline messen** — `npm ci`, `npm test`, `npm run check:svelte`, `cargo test`, `npm run validate:ci`; Ergebnisse in `docs/status/baseline.md`.
**0.3 Dokumentations-Wahrheitsabgleich** — `docs/status/claim-matrix.md`; falsche Claims entfernen/markieren; `scripts/check-docs.js` (Linkcheck + verbotene Claims); `TEST_REPORT.md` generieren.
**0.4 Threat Model v2** — `docs/security/threat-model-v2.md`; STRIDE für Extension, Content, Page World, Offscreen, NMH, Installer, Policy, Rules, Audit/SIEM, Update.
**0.5 ADRs** — `docs/adr/0002-policy-distribution.md` bis `0008-licensing.md` (Policy-Kanal, Enforcement, Plattformen, Distribution, Crypto, Audit, Lizenz).
**0.6 Enterprise-DoD** — `docs/status/enterprise-dod.md`; Features A1–M5 als Issues mit Akzeptanzkriterien.

**Features:** H1, K6, E5 (Start), L6 (Start)

### Phase 1 — P0-Blocker: Policy, Permissions, Rules, NMH (3–4 Wochen)

**Ziel:** Die dokumentierten Enterprise-Funktionen funktionieren überhaupt.

**1.1 Manifest korrigieren** [A1, H2, D5]
- `manifest.json`: `alarms`, `nativeMessaging`, `storage.managed_schema`, `key`, `minimum_chrome_version`.
- `scripts/check-extension-permissions.js` + Test anpassen.
- `webpack.config.js`: `schemas/managed-policy.json` nach `dist/schemas/` kopieren.
- **Akzeptanz:** stabile ID; APIs verfügbar; Permission-Audit grün.

**1.2 Managed Policy implementieren** [A1–A4]
- Schema auf Chrome-JSON-Schema umbauen (Root-Schema, kein Wrapper, `locked` entfernen, `rules` erlauben).
- Neu: `src/shared/managed-policy.ts` mit `loadManagedPolicy()`, Validierung, Precedence, `isLocked()`.
- `src/shared/storage.ts`: `loadSettings()` merged managed; `saveSettings()` schützt managed Felder.
- `service-worker.ts`: `storage.onChanged` für `managed`; Broadcast; Offscreen-Neustart.
- UI: „Managed by your organization“; Controls deaktiviert; Quelle/Version.
- **Akzeptanz:** Test-Policy ändert Verhalten; lokale Änderung ignoriert; UI-Lock; Fallback.

**1.3 Company-Secrets-Sync reparieren** [B1, B5]
- `company-secrets-sync.ts`: leeres Ergebnis loggen; `rulesSkipped`; `lastError`; Schema-/Längen-/Limit-Validierung; LKG.
- `offscreen-lifecycle.ts`: nach `ensureOffscreen()` Regeln rehydrieren (auch nach Idle-Close).
- `service-worker.ts`: Sync bei Startup/Install/Policy-Change/Alarm; Alarm neu setzen.
- **Akzeptanz:** Offscreen-Close → neue Detection → Rule greift sofort; Policy-Change ohne Neustart.

**1.4 NMH härten** [H9, B4]
- `main.go`: `io.ReadFull`; Protokoll v2; Schema; Limits; Signaturprüfung; Health; strukturiertes Logging.
- `install.ps1`: Extension-ID; ACLs; Chrome/Edge/Chromium; Rollback; Uninstall.
- `com.privacyguardrail.secrets.json`: echte ID.
- **Akzeptanz:** signierte/validierte Regeln; Tamper abgelehnt; idempotenter Installer.

**1.5 Extension-ID/Signierung** [F4, A5]
- Schlüsselpaar; Public Key ins Manifest; ID berechnen; ID in NMH/Doku/Tests; CRX3 vorbereiten.
- **Akzeptanz:** frische Installation immer gleiche ID; NMH akzeptiert nur diese ID.

**1.6 Tests** [L2]
- `tests/background/company-secrets-sync.test.ts`; `tests/shared/managed-policy.test.ts`; `native-messaging-host/main_test.go`; `tests/e2e/enterprise-policy.spec.ts`.
- **Akzeptanz:** P0-Pfade abgedeckt; Coverage ≥ 85 %.

**1.7 CI/CD** [L6]
- `ci.yml` Matrix Ubuntu/Windows/macOS, Node 20/22, Rust, Go; Tests, Build, Scans, Coverage.
- `build-company-secrets.yml` reparieren (PowerShell-Syntax, IDs, Signierung, Checksums, `b2b/main`).
- **Akzeptanz:** CI auf jedem PR; signiertes Release-Artefakt.

### Phase 2 — Policy- und Rule-Plattform (4–6 Wochen)

**2.1 Policy-Modell v2** [A5–A7, A10] — Envelope mit Signatur/Key-ID/Expiry/Rollback-Counter; Scopes; Enforcement; Kill-Switch.
**2.2 Rule-Bundle v2/Tooling** [B1–B4, B9, G6] — Schema; `validate/sign/dry-run`; RE2-Subset; Custom Types.
**2.3 Admin-CLI/GitOps** [A8, B6, B10] — `pg-admin`; Simulator; CODEOWNERS; Tenant-Ordner.
**2.4 Verteilung/Offline** [B7] — MDM/NMH/HTTPS; atomar; LKG; Offline-Grace.
**2.5 Enterprise-Status-UI** [A3, B8, J4] — Quelle/Version/Sync/Rule-Count/Fehler; Diagnose.
**2.6 Migration/Kompatibilität** [F7] — Schema-Versionen; `minAppVersion`; Upgrade-Test.

### Phase 3 — Audit, SIEM und Observability (3–5 Wochen)

**3.1 Audit-Log** [C1, C8] — Hash-Kette; Events; Append-only; Verify.
**3.2 Privacy-IDs** [C2] — HMAC; keine Inhalte; Redaction-Level.
**3.3 Retention/Export/Tamper** [C3, C4] — Retention; JSONL/CSV; CLI-Verify.
**3.4 SIEM-Forwarder** [C5] — mTLS; Syslog/OTLP/Webhook; Batching/Retry/Spool; Kill-Switch.
**3.5 Health/Inventory/Support-Bundle** [A9, C6, C9] — lokaler Snapshot; MDM; redigiert.
**3.6 Incident-Integration** [C7] — Severity; Webhook; Runbook.

### Phase 4 — Enforcement und Coverage (4–6 Wochen)

**4.1 Enforcement-Modi** [D1, D9, J6] — assistive/warn/block; Override mit Grund; Audit.
**4.2 Bypass-Resistenz** [D2, D3] — beforeinput/input/drop/IME/Kontextmenü; Warnung/Fail-closed.
**4.3 Coverage/Origin** [D4, D5, D8] — `new URL()`; dynamische Registrierung; neue Sites; Canary.
**4.4 Browser/OS** [D6, D7] — Chrome/Edge; optional Firefox ESR; Windows/macOS/Linux.

### Phase 5 — Crypto und Datenschutz (3–4 Wochen)

**5.1 Vault-Verschlüsselung** [E1, E2] — AES-256-GCM; OS-Keystore/Passphrase; Migration; Lock/Unlock.
**5.2 Retention/DSAR** [E3] — Export/Delete; Secure Wipe.
**5.3 Integrität/Recovery** [E4] — Checksums; Quota; Korruption.
**5.4 Privacy Review** [E5] — PRIVACY/DPIA/Datenfluss.

### Phase 6 — Deployment und Lifecycle (4–6 Wochen)

**6.1 Installer** [F1] — MSI/MSIX, PKG, DEB/RPM; per-machine; silent.
**6.2 MDM-Templates** [F2] — Intune/GPO/Jamf/Workspace ONE.
**6.3 Distribution/Rollout** [F3, F5] — Private CWS/CRX; Ringe; Pinning; Rollback.
**6.4 Signierung/Air-Gap** [F4, F6] — Authenticode/Notarization/GPG; Offline-Bundle.
**6.5 Upgrade/Uninstall** [F7, F8] — Migration; Downgrade-Schutz; Cleanup.

### Phase 7 — Qualität und Security Engineering (fortlaufend, 6–8 Wochen)

**7.1 Teststrategie** [L1, L3] — Pyramide; Coverage; Matrix.
**7.2 Detection-Qualität** [G1–G6] — Benchmark-Gates; Sprachen; Tuning; Drift; Model Card.
**7.3 Security** [H3–H6] — Message-Validierung; CSP/SRI; SAST/DAST; Fuzzing.
**7.4 Performance/Chaos** [G7, L4] — Budgets; SW-Restart/Offline/Quota.
**7.5 UX/i18n/a11y** [J1–J5, G2] — DE/EN; WCAG; Onboarding.
**7.6 Kompatibilität** [L5, D8] — Sites/Browser/OS; Canary.

### Phase 8 — Compliance, Legal, Commercial (parallel, 8–12 Wochen)

**8.1 Compliance** [I1–I4, I8] — AI Act; GDPR/DPIA/TOMs/DPA; NIS2/KRITIS; ISO/C5-Gap.
**8.2 Supply Chain** [H8] — SBOM; Provenance; reproduzierbare Builds.
**8.3 Security-Artefakte** [H7, H10, I5, I7] — Whitepaper; Pen-Test; VDP; IR.
**8.4 Commercial** [I6, M1] — EULA; Lizenz; Pricing; DPA; Exportkontrolle.

### Phase 9 — Dokumentation und Support (3–4 Wochen, parallel)

**9.1 Docs-Set** [K1–K5] — Admin Guide; Policy/Rule-Referenz; Deployment; Ops; Kompatibilität.
**9.2 Docs-as-Code** [K6] — Linkcheck; Schema; Claim-Matrix; CI.
**9.3 Support** [K7, M2] — Portal; SLA; Status-Page; Known Issues.
**9.4 Training** [K8] — Admin/Nutzer; Workshop.

### Phase 10 — Pilot und GA (6–8 Wochen)

**10.1 Dogfooding** [M4] — interne Nutzung; Metriken.
**10.2 Design-Partner-Pilot** [M4] — 3–5 Kunden; Erfolgskriterien.
**10.3 Pen-Test-Remediation** [H7] — extern; Fixes; Retest.
**10.4 Audit/Evidenz** [I1–I4] — Kunden-Security-Reviews.
**10.5 GA/LTS** [M3, M5] — LTS; Support-Handover; Partner; Services.

---

## 6. GitHub-Issue-Backlog

### 6.1 Label-Taxonomie

| Label | Bedeutung | Farbe (Vorschlag) |
|---|---|---|
| `P0` | Blocker vor jedem Enterprise-Pilot | `B60205` |
| `P1` | Erforderlich für GA | `D93F0B` |
| `P2` | Reifegrad/Differenzierung | `FBCA04` |
| `phase:0` … `phase:10` | Programmphase | `1D76DB` |
| `feature:A1` … `feature:M5` | Feature-ID aus dem Register | `5319E7` |
| `type:epic` | Phasen-Epic | `0E8A16` |
| `type:feature` | Feature-Issue | `C2E0C6` |
| `type:blocker` | P0-Blocker | `B60205` |
| `area:policy` | Managed Policy/Admin | `BFD4F2` |
| `area:rules` | Company Secrets/Rules | `BFDADC` |
| `area:audit` | Audit/SIEM/Observability | `D4C5F9` |
| `area:enforcement` | Enforcement/Coverage | `F9D0C4` |
| `area:crypto` | Vault/Crypto/Privacy | `F7C6C7` |
| `area:deployment` | Installer/MDM/Distribution | `FEF2C0` |
| `area:detection` | Detection Quality | `C5DEF5` |
| `area:security` | Security Engineering | `E99695` |
| `area:compliance` | Compliance/Legal | `D4C5F9` |
| `area:ux` | UX/i18n/a11y | `F9D0C4` |
| `area:docs` | Dokumentation/Support | `BFD4F2` |
| `area:qa` | QA/Release | `C2E0C6` |
| `area:commercial` | Commercial | `FEF2C0` |

### 6.2 Epics (Phase 0–10)

Jedes Epic bekommt `type:epic`, `phase:<n>` und die höchste enthaltene Priorität.

**Epic 0 — Stabilisierung & Wahrheitsabgleich** · Labels: `type:epic`, `phase:0`, `P0`, `area:qa`, `area:docs`
**Ziel:** Reproduzierbarer Baseline-Stand, ehrliche Doku, Threat Model v2, ADRs.
**Akzeptanz:** `git status` clean; Baseline-Report; Claim-Matrix; Threat Model Review; ADRs 0002–0008; DoD dokumentiert.

**Epic 1 — P0-Blocker: Policy, Permissions, Rules, NMH** · Labels: `type:epic`, `phase:1`, `P0`, `area:policy`, `area:rules`, `area:security`
**Ziel:** Managed Policy, Company Secrets, NMH und Permissions funktionieren.
**Akzeptanz:** A1, A2, B1, B5, H2, H9, L2, L6 erfüllt; Company Rule überlebt Offscreen-Restart; NMH signiert; CI grün.

**Epic 2 — Policy- und Rule-Plattform** · Labels: `type:epic`, `phase:2`, `P1`, `area:policy`, `area:rules`
**Ziel:** Signierte, versionierte, administrierbare Policies und Regeln.
**Akzeptanz:** A3–A8, B2–B4, B6–B10, J4 erfüllt; Admin-CLI; Rollback; Status-UI.

**Epic 3 — Audit, SIEM, Observability** · Labels: `type:epic`, `phase:3`, `P1`, `area:audit`
**Ziel:** Nachweisbare, manipulationssichere Ereignisse ohne PII.
**Akzeptanz:** C1–C9 erfüllt; Hash-Chain verifiziert; SIEM-Spool; Support-Bundle.

**Epic 4 — Enforcement & Coverage** · Labels: `type:epic`, `phase:4`, `P1`, `area:enforcement`
**Ziel:** Guardrail statt assistives Tool; keine stillen Bypässe.
**Akzeptanz:** D1–D9 erfüllt; Block-Modus; Origin-Test; Browser-/OS-Matrix.

**Epic 5 — Crypto & Data Protection** · Labels: `type:epic`, `phase:5`, `P0`, `area:crypto`
**Ziel:** Vault und lokale Daten sind geschützt; Privacy-Boundary aktuell.
**Akzeptanz:** E1–E5 erfüllt; Migration; DPIA-Entwurf.

**Epic 6 — Deployment & Lifecycle** · Labels: `type:epic`, `phase:6`, `P1`, `area:deployment`
**Ziel:** Enterprise-Installation, Updates, Rollback, Air-Gap.
**Akzeptanz:** F1–F8 erfüllt; signierte Installer; MDM-Templates; Rollback < 1 h.

**Epic 7 — Qualität & Security Engineering** · Labels: `type:epic`, `phase:7`, `P1`, `area:qa`, `area:security`
**Ziel:** Test-, Benchmark- und Security-Gates.
**Akzeptanz:** G1–G7, H3–H6, J1–J5, L1–L5 erfüllt; keine High/Critical offen.

**Epic 8 — Compliance, Legal, Commercial** · Labels: `type:epic`, `phase:8`, `P1`, `area:compliance`, `area:commercial`
**Ziel:** Nachweise und Verträge für Enterprise-Vertrieb.
**Akzeptanz:** I1–I8, H8, H10, M1 erfüllt; Evidenzpaket; EULA/DPA.

**Epic 9 — Dokumentation & Support** · Labels: `type:epic`, `phase:9`, `P1`, `area:docs`
**Ziel:** Administratoren und Support können das Produkt betreiben.
**Akzeptanz:** K1–K7, M2 erfüllt; Docs-as-Code; Support-SLA.

**Epic 10 — Pilot & GA** · Labels: `type:epic`, `phase:10`, `P1`, `area:qa`, `area:commercial`
**Ziel:** Kontrollierter Pilot, Pen-Test, GA/LTS.
**Akzeptanz:** H7, M3–M5 erfüllt; Pilot-Erfolgskriterien; GA-Release.

### 6.3 P0-Blocker-Issues (vollständige Bodies)

#### P0-01 — Manifest: Permissions, Managed Schema und stabile ID

**Labels:** `P0`, `phase:1`, `feature:A1`, `feature:H2`, `area:policy`, `area:security`, `type:blocker`

**Problem**
`manifest.json` deklariert nur `storage`, `offscreen`, `tabs`. Der Code nutzt `chrome.alarms` und `chrome.runtime.sendNativeMessage`; ohne Permissions sind diese APIs undefined. `chrome.storage.managed` hat kein `managed_schema`; es gibt keinen `key`, daher ist die Extension-ID instabil.

**Scope**
- `manifest.json`: `alarms`, `nativeMessaging`, `storage.managed_schema`, `key`, `minimum_chrome_version`.
- `webpack.config.js`: Schema nach `dist/schemas/` kopieren.
- `scripts/check-extension-permissions.js` + `tests/scripts/extension-permissions.test.js`.
- Doku: Permission-Begründungen in `docs/release/chrome-permissions.md`.

**Akzeptanzkriterien**
- [ ] `chrome.alarms` ist im Service Worker definiert; kein Top-Level-Throw.
- [ ] `chrome.runtime.sendNativeMessage` ist verfügbar.
- [ ] `chrome.storage.managed.get()` liefert Policy-Werte.
- [ ] Extension-ID ist über Neuinstallationen stabil.
- [ ] Permission-Audit ist grün und dokumentiert die neuen Permissions.
- [ ] Tests decken Manifest + API-Verfügbarkeit ab.

**Testnachweis**
`npm run check:permissions`, `npm test -- extension-permissions`, manueller Load in Chrome mit Test-Policy.

**Dependencies**
Keine. Blockiert P0-02, P0-04, P0-05.

#### P0-02 — Managed Policy laden, validieren und erzwingen

**Labels:** `P0`, `phase:1`, `feature:A1`, `feature:A2`, `area:policy`, `type:blocker`

**Problem**
`loadSettings()` liest ausschließlich `chrome.storage.local`. Managed Policy wird nirgends gemerged; „locked“ existiert nur in der Doku.

**Scope**
- `src/shared/managed-policy.ts`: Laden, Schema-Validierung, Precedence, Lock-Liste.
- `src/shared/storage.ts`: `loadSettings()`/`saveSettings()` anpassen.
- `src/background/service-worker.ts`: `storage.onChanged` für `managed`.
- UI: Lock-Anzeige in Options/Popup.

**Akzeptanzkriterien**
- [ ] Precedence: managed > local > defaults, pro Feld.
- [ ] Lokale Änderungen an gelockten Feldern werden ignoriert.
- [ ] UI zeigt „Managed by your organization“ und deaktiviert Controls.
- [ ] Policy-Entfernung fällt auf Defaults zurück.
- [ ] Ungültige Policy wird mit Fehler abgelehnt, nicht still ignoriert.
- [ ] Tests für Precedence, Locks, ungültige Werte.

**Testnachweis**
`tests/shared/managed-policy.test.ts`, `tests/background/service-worker-policy.test.ts`.

**Dependencies**
P0-01, P0-03.

#### P0-03 — Managed-Policy-Schema auf Chrome-JSON-Schema umstellen

**Labels:** `P0`, `phase:1`, `feature:A1`, `area:policy`, `type:blocker`

**Problem**
`schemas/managed-policy.json` hat einen Wrapper `{name,description,version,schema}`. Chrome erwartet ein JSON-Schema auf Root. `companySecrets.additionalProperties:false` erlaubt keine `rules`; `locked` ist kein Chrome-Keyword.

**Scope**
- `schemas/managed-policy.json` neu strukturieren.
- Wertebereiche an `Settings` angleichen (`contextBoost`, `contextWindow`, `sensitivityMode`, `groupsEnabled`, `localAiUnloadTimeoutMs` inkl. `null`).
- `companySecrets.rules` erlauben oder bewusst auf NMH verweisen.
- Schema in `dist/` kopieren.

**Akzeptanzkriterien**
- [ ] Root ist `{ "type": "object", "properties": {...} }`.
- [ ] `locked` entfernt; Locking im Code.
- [ ] `rules` ist im Schema erlaubt, falls Managed Rules unterstützt werden.
- [ ] Schema validiert eine Beispiel-Policy.
- [ ] `dist/schemas/managed-policy.json` existiert.
- [ ] Test: gültige/ungültige Policy.

**Dependencies**
P0-01.

#### P0-04 — Company Secrets nach Offscreen-Restart rehydrieren

**Labels:** `P0`, `phase:1`, `feature:B1`, `feature:B5`, `area:rules`, `type:blocker`

**Problem**
Company Rules leben nur im WASM-Speicher. Der Offscreen-Document wird nach Idle geschlossen; `ensureOffscreen()` spielt Regeln nicht neu ein. Danach werden Company Secrets bis zum nächsten Sync (bis 60 Min.) nicht erkannt.

**Scope**
- `src/background/offscreen-lifecycle.ts`: nach `ensureOffscreen()` `reapplyCachedRules()`.
- `src/background/company-secrets-sync.ts`: LKG + `reapplyCachedRules()`.
- `service-worker.ts`: Sync bei Startup/Install/Policy-Change/Alarm.

**Akzeptanzkriterien**
- [ ] Offscreen schließen → neue Detection → Company Rule greift sofort.
- [ ] Sync-Alarm feuert und ist nach SW-Restart registriert.
- [ ] Policy-Änderung wirkt ohne Browser-Neustart.
- [ ] Leerer Sync wird geloggt; `rulesSkipped` ist korrekt.
- [ ] Tests für Close/Reopen, Alarm, Policy-Change.

**Dependencies**
P0-01, P0-02.

#### P0-05 — Native Messaging Host härten und signieren

**Labels:** `P0`, `phase:1`, `feature:B4`, `feature:H9`, `area:rules`, `area:security`, `type:blocker`

**Problem**
`main.go` nutzt `os.Stdin.Read` (Short Reads), validiert nur Regex, prüft keine Signatur; `allowed_origins` enthält `<EXTENSION_ID>`; Installer setzt keine ACLs; Build-Skript nutzt Bash-Syntax in PowerShell.

**Scope**
- `native-messaging-host/main.go`: `io.ReadFull`, Protokoll v2, Schema, Limits, Signatur, Health, Logging.
- `install.ps1`: ID-Parameter, ACLs, Chrome/Edge/Chromium, Rollback.
- `com.privacyguardrail.secrets.json`: echte ID.
- `build-intune.ps1`: PowerShell-korrekt.

**Akzeptanzkriterien**
- [ ] `GET_RULES` liefert signierte, validierte Regeln.
- [ ] Manipulierte Datei/Signatur wird abgelehnt.
- [ ] Kurze Reads/zu große Messages werden korrekt behandelt.
- [ ] `%ProgramData%` ist nur für Admins beschreibbar.
- [ ] Installer ist idempotent; Uninstall entfernt Registry + Dateien.
- [ ] Go-Tests + Windows-Integrationstest.

**Dependencies**
P0-01, P0-03.

#### P0-06 — Dokumentation bereinigen und Claim-Matrix einführen

**Labels:** `P0`, `phase:0`, `feature:K6`, `area:docs`, `type:blocker`

**Problem**
README/ARCHITECTURE/DEPLOYMENT/TEST_REPORT behaupten Features, Dateien, CI-Workflows und Testergebnisse, die nicht existieren. Das ist ein rechtliches und vertriebliches Risiko.

**Scope**
- `docs/status/claim-matrix.md`.
- `scripts/check-docs.js`: Linkcheck, verbotene Claims, fehlende Dateien.
- README/ARCHITECTURE/TEST_REPORT korrigieren oder „planned“ markieren.
- Generierten Testreport einführen.

**Akzeptanzkriterien**
- [ ] Jede Enterprise-Claim ist Code/Test/Issue zugeordnet.
- [ ] Keine toten Links auf nicht existierende Docs.
- [ ] Keine unbelegten „compliant/certified/100 %“-Aussagen.
- [ ] TEST_REPORT wird generiert, nicht manuell gepflegt.
- [ ] CI blockiert bei toten Links/Claims.

**Dependencies**
Keine.

#### P0-07 — Company-Secrets-, Policy- und NMH-Tests

**Labels:** `P0`, `phase:1`, `feature:L2`, `area:qa`, `type:blocker`

**Problem**
Es gibt keine Company-Secrets-Tests; TEST_REPORT behauptet sie. Managed Policy und NMH sind ungetestet.

**Scope**
- `tests/background/company-secrets-sync.test.ts`
- `tests/shared/managed-policy.test.ts`
- `native-messaging-host/main_test.go`
- `tests/e2e/enterprise-policy.spec.ts`

**Akzeptanzkriterien**
- [ ] Managed/NMH/Cache/Fehler/Offscreen-Restart/Policy-Change getestet.
- [ ] Signatur-/Tamper-Fälle getestet.
- [ ] E2E: Policy → Rule → Paste → Placeholder.
- [ ] Coverage ≥ 85 % für neue Module.
- [ ] CI führt alle Tests aus.

**Dependencies**
P0-02, P0-04, P0-05.

#### P0-08 — CI/CD-Baseline mit Tests, Build und Security-Scans

**Labels:** `P0`, `phase:1`, `feature:L6`, `area:qa`, `area:security`, `type:blocker`

**Problem**
Es gibt keinen `ci.yml`; nur ein fehlerhafter Company-Secrets-Workflow. Builds und Tests laufen nicht automatisch.

**Scope**
- `.github/workflows/ci.yml` (Matrix, Node/Rust/Go, Tests, Build, Scans).
- `.github/workflows/build-company-secrets.yml` reparieren.
- Coverage-Artefakt; Dependency-/License-/Secret-Scan.

**Akzeptanzkriterien**
- [ ] CI läuft auf jedem PR und auf `main`/`b2b/main`.
- [ ] Tests, `check:svelte`, `check:permissions`, `check:privacy-boundary`, `cargo test`, `go test`, `build:ext`.
- [ ] Scans blockieren bei High/Critical.
- [ ] Signiertes Release-Artefakt mit SHA-256.
- [ ] Keine Bash-Syntax in PowerShell-Steps.

**Dependencies**
Keine; parallel zu P0-01.

#### P0-09 — Audit-Log implementieren oder Claims entfernen

**Labels:** `P0`, `phase:3`, `feature:C1`, `feature:C2`, `area:audit`, `type:blocker`

**Problem**
Doku verspricht hash-chained Audit-Log, SIEM, Incident Reporter; im Code existiert nichts.

**Scope**
- `src/shared/audit/` mit Event-Schema, Hash-Kette, Append-only, Verify.
- Events ohne Inhalte; HMAC-IDs.
- `verifyAuditChain()` + CLI.

**Akzeptanzkriterien**
- [ ] Jede Manipulation (Edit/Delete/Reorder) wird erkannt.
- [ ] Keine Originaltexte/Prompts/Responses in Events.
- [ ] Events für Policy/Rule/Detection/Reveal/Override/Error.
- [ ] Retention/Export definiert.
- [ ] Doku beschreibt exakt, was implementiert ist.

**Dependencies**
P0-02, P0-04.

#### P0-10 — Vault-Verschlüsselung und Privacy-Boundary aktualisieren

**Labels:** `P0`, `phase:5`, `feature:E1`, `feature:E5`, `area:crypto`, `type:blocker`

**Problem**
Der Identity Vault liegt im Klartext in `chrome.storage.local`; die Doku behauptet „AES-256 (OS)“. Die Privacy Policy erwähnt NMH/Policy/Audit nicht.

**Scope**
- `src/shared/crypto/`: AES-256-GCM, Key aus OS-Keystore/Passphrase, Migration.
- `PRIVACY.md`, `docs/security/threat-model-v2.md`, DPIA-Entwurf.
- Retention/Secure Delete.

**Akzeptanzkriterien**
- [ ] Vault ist ohne Key nicht lesbar.
- [ ] Migration verliert keine Records.
- [ ] Lock/Unlock/Recovery dokumentiert.
- [ ] Privacy-Doku beschreibt NMH/Policy/Audit/SIEM korrekt.
- [ ] Datenschutz-Review bestätigt.

**Dependencies**
P0-01, P0-09.

#### P0-11 — URL-Origin-Prüfung härten

**Labels:** `P0`, `phase:4`, `feature:D5`, `area:enforcement`, `type:blocker`

**Problem**
`isSupportedPageUrl()` nutzt `url.startsWith(curatedUrl)`. `https://chatgpt.com.evil.tld` würde matchen. Content Scripts sind durch Manifest-Matches geschützt, aber Icon/Warmup/Policy-Entscheidungen sind falsch.

**Scope**
- `src/background/offscreen-lifecycle.ts`: `new URL()` + exakte Origin.
- Tests für Evil-Domains, Ports, Userinfo, Groß-/Kleinschreibung.

**Akzeptanzkriterien**
- [ ] Exakte Origin-Prüfung.
- [ ] Evil-Domain wird nicht als unterstützt erkannt.
- [ ] Tests für alle Varianten.
- [ ] Doku der Matching-Regel.

**Dependencies**
Keine.

#### P0-12 — Protected/Unprotected-Status und Fail-closed-Warnungen

**Labels:** `P0`, `phase:4`, `feature:D3`, `area:enforcement`, `type:blocker`

**Problem**
Wenn der Composer nicht gefunden wird oder die Extension deaktiviert ist, kann der Nutzer weiter pasten, ohne zu wissen, dass er ungeschützt ist.

**Scope**
- Status-Chip/Seiten-Indikator: protected/unprotected/degraded.
- Warnung bei fehlendem Composer, deaktivierter Extension, fehlgeschlagenem Modell.
- Policy-Option `failClosed`.

**Akzeptanzkriterien**
- [ ] Status ist auf jeder unterstützten Seite sichtbar.
- [ ] Unprotected-Fälle zeigen eine klare Warnung.
- [ ] Fail-closed blockiert Paste, wenn Policy es verlangt.
- [ ] Tests für alle Zustände.

**Dependencies**
P0-11, P0-02.

### 6.4 Feature-Issues (A1–M5)

Die Issues werden aus dem Register in Abschnitt 4.1 erzeugt. Jedes Issue erhält:

- **Titel:** `[<ID>] <Feature>`
- **Labels:** `P<Priorität>`, `phase:<Phase>`, `feature:<ID>`, `area:<Bereich>`, `type:feature`
- **Body:** Kontext, Problem, Scope, Tasks, Akzeptanzkriterien aus dem Register, Testnachweis, Dependencies, Rollout/Rollback, Docs.

**Empfohlene Reihenfolge innerhalb einer Phase:** P0 → P1 → P2; Abhängigkeiten aus der Spalte „Dependencies“ beachten.

### 6.5 Issue-Body-Template

```markdown
## Kontext
<Warum dieses Issue? Welcher Enterprise-Blocker? Bezug zu Feature-ID und Phase.>

## Problem
<Was ist heute konkret falsch/fehlend? Dateien, Zeilen, beobachtbares Verhalten.>

## Scope
- [ ] <konkrete Änderung 1>
- [ ] <konkrete Änderung 2>
- [ ] <Tests>
- [ ] <Doku>

## Akzeptanzkriterien
- [ ] <messbar>
- [ ] <messbar>
- [ ] <messbar>

## Testnachweis
<Commands, Testdateien, manuelle Schritte>

## Dependencies
<Blockiert durch / blockiert>

## Rollout / Rollback
<Policy, Migration, Feature-Flag, Rollback>

## Dokumentation
<Welche Docs werden aktualisiert?>
```

### 6.6 Bulk-Erstellung (ausgeführt am 2026-11-26)

> **Hinweis:** Der Backlog wurde am 2026-11-26 mit `~/.opencode/plan/issue-backlog.mjs` über die GitHub-API erzeugt. Das folgende Bash-Skript bleibt als Referenz erhalten.

```bash
#!/usr/bin/env bash
set -euo pipefail

REPO="${REPO:-andreasnahrgang/pii-guardrail-browser-extension}"

# 1. Labels
while IFS='|' read -r name color desc; do
  gh label create "$name" --repo "$REPO" --color "$color" --description "$desc" --force
done <<'LABELS'
P0|B60205|Blocker vor jedem Enterprise-Pilot
P1|D93F0B|Erforderlich fuer GA
P2|FBCA04|Reifegrad/Differenzierung
phase:0|1D76DB|Phase 0 Stabilisierung
phase:1|1D76DB|Phase 1 P0-Blocker
phase:2|1D76DB|Phase 2 Policy und Rules
phase:3|1D76DB|Phase 3 Audit und SIEM
phase:4|1D76DB|Phase 4 Enforcement und Coverage
phase:5|1D76DB|Phase 5 Crypto und Privacy
phase:6|1D76DB|Phase 6 Deployment und Lifecycle
phase:7|1D76DB|Phase 7 Qualitaet und Security
phase:8|1D76DB|Phase 8 Compliance und Legal
phase:9|1D76DB|Phase 9 Dokumentation und Support
phase:10|1D76DB|Phase 10 Pilot und GA
type:epic|0E8A16|Phasen-Epic
type:feature|C2E0C6|Feature-Issue
type:blocker|B60205|P0-Blocker
area:policy|BFD4F2|Managed Policy und Admin
area:rules|BFDADC|Company Secrets und Rules
area:audit|D4C5F9|Audit SIEM Observability
area:enforcement|F9D0C4|Enforcement und Coverage
area:crypto|F7C6C7|Vault Crypto Privacy
area:deployment|FEF2C0|Installer MDM Distribution
area:detection|C5DEF5|Detection Quality
area:security|E99695|Security Engineering
area:compliance|D4C5F9|Compliance und Legal
area:ux|F9D0C4|UX i18n Accessibility
area:docs|BFD4F2|Dokumentation und Support
area:qa|C2E0C6|QA und Release
area:commercial|FEF2C0|Commercial
LABELS

# 2. Epics
gh issue create --repo "$REPO" \
  --title "[Epic 0] Stabilisierung und Wahrheitsabgleich" \
  --label "type:epic,phase:0,P0,area:qa,area:docs" \
  --body-file "epics/epic-0.md"

# 3. P0-Blocker
gh issue create --repo "$REPO" \
  --title "[P0-01] Manifest: Permissions, Managed Schema und stabile ID" \
  --label "type:blocker,phase:1,P0,feature:A1,feature:H2,area:policy,area:security" \
  --body-file "blockers/p0-01.md"

# 4. Feature-Issues aus dem Register
#    Empfehlung: pro Feature eine Markdown-Datei unter issues/<ID>.md anlegen
#    und hier iterieren:
# for f in issues/*.md; do
#   id="$(basename "$f" .md)"
#   gh issue create --repo "$REPO" \
#     --title "[$id] $(head -n1 "$f")" \
#     --label "type:feature,$(sed -n '2p' "$f")" \
#     --body-file "$f"
# done
```

**Praktische Empfehlung:** Zuerst die 12 P0-Blocker als Issues anlegen, dann die Epics, dann die P1-Features. P2-Features erst nach dem Pilot.

---

### 6.7 Angelegte Issues (2026-11-26)

**Repository:** [andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets) (privat)
**Gesamt:** 125 Issues — 11 Epics, 12 P0-Blocker, 102 Features
**Erzeugt mit:** `~/.opencode/plan/issue-backlog.mjs`
**Maschinenlesbare Zuordnung:** `~/.opencode/plan/issue-map.json`

#### Epics

| Issue | Epic |
|---|---|
| [#3](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/3) | [Epic 0] Stabilisierung und Wahrheitsabgleich |
| [#4](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/4) | [Epic 1] P0-Blocker: Policy, Permissions, Rules, NMH |
| [#5](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/5) | [Epic 2] Policy- und Rule-Plattform |
| [#6](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/6) | [Epic 3] Audit, SIEM und Observability |
| [#7](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/7) | [Epic 4] Enforcement und Coverage |
| [#8](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/8) | [Epic 5] Crypto und Data Protection |
| [#9](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/9) | [Epic 6] Deployment und Lifecycle |
| [#10](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/10) | [Epic 7] Qualitaet und Security Engineering |
| [#11](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/11) | [Epic 8] Compliance, Legal und Commercial |
| [#12](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/12) | [Epic 9] Dokumentation und Support |
| [#13](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/13) | [Epic 10] Pilot und GA |

#### P0-Blocker

| Issue | Blocker |
|---|---|
| [#14](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/14) | [P0-01] Manifest: Permissions, Managed Schema und stabile ID |
| [#15](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/15) | [P0-02] Managed Policy laden, validieren und erzwingen |
| [#16](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/16) | [P0-03] Managed-Policy-Schema auf Chrome-JSON-Schema umstellen |
| [#17](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/17) | [P0-04] Company Secrets nach Offscreen-Restart rehydrieren |
| [#18](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/18) | [P0-05] Native Messaging Host haerten und signieren |
| [#19](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/19) | [P0-06] Dokumentation bereinigen und Claim-Matrix einfuehren |
| [#20](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/20) | [P0-07] Company-Secrets-, Policy- und NMH-Tests |
| [#21](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/21) | [P0-08] CI/CD-Baseline mit Tests, Build und Security-Scans |
| [#22](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/22) | [P0-09] Audit-Log implementieren oder Claims entfernen |
| [#23](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/23) | [P0-10] Vault-Verschluesselung und Privacy-Boundary aktualisieren |
| [#24](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/24) | [P0-11] URL-Origin-Pruefung haerten |
| [#25](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/25) | [P0-12] Protected/Unprotected-Status und Fail-closed-Warnungen |

#### Feature-Issues

| Feature | Issue | Prio | Phase | Area |
|---|---|---|---|---|
| A1 | [#26](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/26) | P0 | 1 | policy |
| A2 | [#27](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/27) | P0 | 1 | policy |
| A3 | [#28](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/28) | P1 | 1 | policy |
| A4 | [#29](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/29) | P1 | 1 | policy |
| A5 | [#30](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/30) | P1 | 2 | policy |
| A6 | [#31](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/31) | P1 | 2 | policy |
| A7 | [#32](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/32) | P1 | 2 | policy |
| A8 | [#33](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/33) | P1 | 2 | policy |
| A9 | [#34](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/34) | P1 | 3 | policy |
| A10 | [#35](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/35) | P2 | 2 | policy |
| B1 | [#36](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/36) | P0 | 1 | rules |
| B2 | [#37](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/37) | P1 | 2 | rules |
| B3 | [#38](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/38) | P0 | 2 | rules |
| B4 | [#39](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/39) | P1 | 2 | rules |
| B5 | [#40](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/40) | P0 | 1 | rules |
| B6 | [#41](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/41) | P1 | 2 | rules |
| B7 | [#42](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/42) | P1 | 2 | rules |
| B8 | [#43](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/43) | P1 | 2 | rules |
| B9 | [#44](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/44) | P1 | 2 | rules |
| B10 | [#45](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/45) | P2 | 2 | rules |
| C1 | [#46](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/46) | P0 | 3 | audit |
| C2 | [#47](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/47) | P0 | 3 | audit |
| C3 | [#48](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/48) | P1 | 3 | audit |
| C4 | [#49](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/49) | P1 | 3 | audit |
| C5 | [#50](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/50) | P1 | 3 | audit |
| C6 | [#51](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/51) | P1 | 3 | audit |
| C7 | [#52](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/52) | P2 | 3 | audit |
| C8 | [#53](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/53) | P1 | 3 | audit |
| C9 | [#54](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/54) | P1 | 3 | audit |
| D1 | [#55](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/55) | P1 | 4 | enforcement |
| D2 | [#56](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/56) | P1 | 4 | enforcement |
| D3 | [#57](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/57) | P0 | 4 | enforcement |
| D4 | [#58](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/58) | P1 | 4 | enforcement |
| D5 | [#59](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/59) | P0 | 4 | enforcement |
| D6 | [#60](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/60) | P1 | 4 | enforcement |
| D7 | [#61](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/61) | P1 | 4 | enforcement |
| D8 | [#62](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/62) | P1 | 4 | enforcement |
| D9 | [#63](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/63) | P2 | 4 | enforcement |
| E1 | [#64](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/64) | P0 | 5 | crypto |
| E2 | [#65](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/65) | P1 | 5 | crypto |
| E3 | [#66](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/66) | P1 | 5 | crypto |
| E4 | [#67](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/67) | P1 | 5 | crypto |
| E5 | [#68](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/68) | P0 | 5 | crypto |
| F1 | [#69](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/69) | P1 | 6 | deployment |
| F2 | [#70](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/70) | P1 | 6 | deployment |
| F3 | [#71](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/71) | P1 | 6 | deployment |
| F4 | [#72](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/72) | P0 | 6 | deployment |
| F5 | [#73](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/73) | P1 | 6 | deployment |
| F6 | [#74](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/74) | P1 | 6 | deployment |
| F7 | [#75](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/75) | P1 | 6 | deployment |
| F8 | [#76](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/76) | P2 | 6 | deployment |
| G1 | [#77](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/77) | P1 | 7 | detection |
| G2 | [#78](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/78) | P1 | 7 | detection |
| G3 | [#79](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/79) | P2 | 7 | detection |
| G4 | [#80](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/80) | P2 | 7 | detection |
| G5 | [#81](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/81) | P1 | 7 | detection |
| G6 | [#82](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/82) | P1 | 7 | detection |
| G7 | [#83](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/83) | P1 | 7 | detection |
| H1 | [#84](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/84) | P0 | 0 | security |
| H2 | [#85](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/85) | P0 | 1 | security |
| H3 | [#86](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/86) | P0 | 7 | security |
| H4 | [#87](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/87) | P1 | 7 | security |
| H5 | [#88](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/88) | P0 | 7 | security |
| H6 | [#89](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/89) | P1 | 7 | security |
| H7 | [#90](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/90) | P1 | 10 | security |
| H8 | [#91](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/91) | P1 | 8 | security |
| H9 | [#92](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/92) | P0 | 1 | security |
| H10 | [#93](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/93) | P1 | 8 | security |
| I1 | [#94](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/94) | P1 | 8 | compliance |
| I2 | [#95](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/95) | P1 | 8 | compliance |
| I3 | [#96](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/96) | P1 | 8 | compliance |
| I4 | [#97](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/97) | P2 | 8 | compliance |
| I5 | [#98](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/98) | P1 | 8 | compliance |
| I6 | [#99](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/99) | P1 | 8 | compliance |
| I7 | [#100](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/100) | P1 | 8 | compliance |
| I8 | [#101](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/101) | P2 | 8 | compliance |
| J1 | [#102](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/102) | P1 | 7 | ux |
| J2 | [#103](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/103) | P1 | 7 | ux |
| J3 | [#104](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/104) | P1 | 7 | ux |
| J4 | [#105](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/105) | P1 | 2 | ux |
| J5 | [#106](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/106) | P2 | 7 | ux |
| J6 | [#107](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/107) | P1 | 4 | ux |
| K1 | [#108](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/108) | P1 | 9 | docs |
| K2 | [#109](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/109) | P1 | 9 | docs |
| K3 | [#110](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/110) | P1 | 9 | docs |
| K4 | [#111](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/111) | P1 | 9 | docs |
| K5 | [#112](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/112) | P1 | 9 | docs |
| K6 | [#113](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/113) | P0 | 0 | docs |
| K7 | [#114](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/114) | P1 | 9 | docs |
| K8 | [#115](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/115) | P2 | 9 | docs |
| L1 | [#116](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/116) | P0 | 7 | qa |
| L2 | [#117](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/117) | P0 | 1 | qa |
| L3 | [#118](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/118) | P1 | 7 | qa |
| L4 | [#119](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/119) | P1 | 7 | qa |
| L5 | [#120](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/120) | P1 | 7 | qa |
| L6 | [#121](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/121) | P0 | 1 | qa |
| L7 | [#122](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/122) | P1 | 6 | qa |
| M1 | [#123](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/123) | P1 | 8 | commercial |
| M2 | [#124](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/124) | P1 | 9 | commercial |
| M3 | [#125](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/125) | P2 | 10 | commercial |
| M4 | [#126](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/126) | P2 | 10 | commercial |
| M5 | [#127](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues/127) | P2 | 10 | commercial |

#### Empfohlene Abarbeitung

1. **Epic 0 / P0-06** — Dokumentation bereinigen und Claim-Matrix (teilweise erledigt: `docs/status/baseline.md`, `docs/status/claim-matrix.md`, `docs/security/threat-model-v2.md`, ADRs 0002-0008).
2. **P0-01 bis P0-05** — Manifest, Managed Policy, Schema, Offscreen-Rehydrierung, NMH.
3. **P0-07 / P0-08** — Tests und CI, bevor weitere Features landen.
4. **P0-11 / P0-12** — Origin-Pruefung und Fail-closed-Status.
5. **P0-09 / P0-10** — Audit und Vault, sobald Policy und Rules stabil sind.
6. Danach Epic 2 (Policy-/Rule-Plattform) und Epic 3 (Audit/SIEM).

---

## 7. Aufwand und Roadmap

| Phase | Dauer | Aufwand (PW) | Parallelisierbar mit |
|---|---|---|---|
| 0 Stabilisierung | 1–2 Wo | 2–3 | — |
| 1 P0-Blocker | 3–4 Wo | 8–10 | 0.5 ADRs |
| 2 Policy/Rules | 4–6 Wo | 12–16 | 3, 8 |
| 3 Audit/SIEM | 3–5 Wo | 10–14 | 4, 8 |
| 4 Enforcement/Coverage | 4–6 Wo | 12–16 | 5, 8 |
| 5 Crypto/Privacy | 3–4 Wo | 8–10 | 4, 8 |
| 6 Deployment | 4–6 Wo | 12–16 | 7, 8 |
| 7 QA/Security | 6–8 Wo | 12–16 | 2–6 |
| 8 Compliance/Legal | 8–12 Wo | 10–14 | 2–7 |
| 9 Docs/Support | 3–4 Wo | 6–8 | 6–8 |
| 10 Pilot/GA | 6–8 Wo | 12–16 | — |
| **Summe** | **9–12 Monate** | **~104–141 PW** | |

**Meilensteine:**
- **M1 – Pilotfähig:** nach Phase 1–3 (ca. 4–6 Monate, 3–4 FTE).
- **M2 – Production-Ready:** nach Phase 4–7 (ca. 8–10 Monate).
- **M3 – Zertifizierungsfähig:** nach Phase 8–10 (ca. 12–15 Monate; externe Audits zusätzlich 6–12 Monate).

---

## 8. Entscheidungen vor dem Start (ADRs)

1. **Enforcement:** assistiv vs. warnen vs. blockieren — Produkt-, Haftungs- und UX-Entscheidung.
2. **Distribution:** Private Chrome Web Store vs. self-hosted CRX.
3. **Policy-Kanal:** MDM-Datei/NMH vs. zusätzlich signiertes HTTPS-Bundle (bricht „keine Netzwerkaufrufe“).
4. **Plattformscope:** Windows-only vs. Windows/macOS/Linux.
5. **Tenancy:** Single-Tenant-On-Prem vs. Multi-Tenant-Admin-Plane.
6. **Crypto:** OS-Keystore vs. Passphrase vs. beides.
7. **Lizenz:** MIT + Enterprise-Support vs. kommerzielle Enterprise-Lizenz.
8. **Compliance-Positionierung:** „unterstützt bei“ statt „ist konform“.

---

## 9. Nächste 10 Arbeitspakete (2 Wochen)

1. Arbeitsstand committen, `enterprise/main` einfrieren.
2. `manifest.json` fixen (`alarms`, `nativeMessaging`, `managed_schema`, `key`).
3. Managed-Policy-Schema auf Chrome-Format umbauen, in `dist/` kopieren.
4. `loadSettings()` um Managed-Precedence erweitern.
5. Offscreen-Rehydrierung der Company Rules implementieren.
6. NMH: `io.ReadFull`, Extension-ID, ACLs, Signatur-Grundgerüst.
7. CI `ci.yml` mit Tests, Build, Permission-Audit, Privacy-Boundary.
8. Company-Secrets-Tests schreiben.
9. `claim-matrix.md` + Doku-Bereinigung.
10. Threat Model v2 + ADRs 0002–0008.

---

## 10. Anhang: Issue-Erzeugung aus dem Register

Für die vollständige Automatisierung empfiehlt sich eine maschinenlesbare Datei `issues.json` mit einem Objekt pro Feature:

```json
{
  "id": "A1",
  "title": "Chrome-Managed-Policy verdrahten",
  "priority": "P0",
  "phase": 1,
  "area": "policy",
  "depends_on": [],
  "acceptance": [
    "managed_schema im Manifest",
    "Schema in dist/",
    "managed > local > defaults",
    "Test"
  ],
  "body": "## Kontext ...\n## Scope ...\n## Akzeptanzkriterien ..."
}
```

Ein Generator kann daraus `gh issue create`-Aufrufe bauen. Bis dahin ist das Register in Abschnitt 4.1 die Single Source of Truth.

---

## 11. Gewählte Enterprise-Variante (Entscheidung 2026-11-26)

Entschieden wurde:

1. **Kein Full-DLP-Eigenbau und kein eigener Netzwerksensor.**
2. **Integration** in vorhandene DLP-/CASB-/SIEM-/Identity-Plattformen.
3. **Positionierung als „AI Chat DLP“** — browser-native Kontrollschicht für KI-Chats.
4. **ISO 27001 zuerst, danach ISO 42001.**
5. **Dokumentations- und Governance-Stack** als eigene Arbeitslinie.

Detaildokumente:

| Dokument | Pfad |
|---|---|
| Ausführlicher Integrations- und Zertifizierungsplan | `~/.opencode/plan/AI-Chat-DLP-Integrations-und-ISO-Zertifizierungsplan.md` |
| Gap-Analyse DLP/Netzwerk/ISO | `~/.opencode/plan/Gap-Analyse-DLP-Netzwerk-ISO27001-ISO42001.md` |
| Executive Summary | `~/.opencode/plan/Executive Summary -Privacy Guardrail-Business-Variante.md` |

Der ausführliche Plan enthält Integrationsarchitektur, Produkt-Roadmap, ISO-27001-SoA (93 Controls), ISO-42001-Programm, Dokumentenregister, Software-Stack mit Kosten und ein Issue-Backlog (INT-/DLP-/ISO27-/ISO42-/DOC-IDs).

Die 46 Arbeitspakete des Backlogs sind als Issues #128–#173 im privaten B2B-Repo angelegt:

| Track | Issues | Anzahl |
|---|---|---|
| Integration | #128–#134 | 7 |
| AI Chat DLP | #135–#142 | 8 |
| ISO 27001 | #143–#154 | 12 |
| ISO 42001 | #155–#165 | 11 |
| Dokumentation/Governance | #166–#173 | 8 |

Zuordnung: `~/.opencode/plan/workpackage-map.json`.

Programm-Board: **Privacy Guardrail — Enterprise & Compliance** unter https://github.com/users/andreasnahrgang/projects/3 mit den Status-Spalten Backlog/Ready/In Progress/Review/Done, dem Track-Feld für sechs Workstreams und allen 171 Issues.

Backlog-Abgleich: `~/.opencode/plan/plan-sync.mjs` prüft wöchentlich (montags 08:00) Plan und Issues gegeneinander, schreibt `backlog-sync-report.md` und öffnet bei Drift automatisch `[OPS] Backlog-Sync-Status` im B2B-Repo. Details in Anhang A.3 des Integrationsplans.

---

**Ende des Plans.** Nächster Schritt: Freigabe der P0-Reihenfolge und Start von P0-01 (#14).
