<!-- doc-face: evidence -->
# KRITIS-/NIS2-/CRA-Prüfliste – ai browser protect 0.7.0

Stand: 2026-12-31. Legende: `[x]` im Repository belegt · `[~]` teilweise/mit Einschränkung ·
`[ ]` offen · **Betreiber** = Aufgabe des regulierten Kundenbetreibers.
Jeder Punkt nennt Nachweis, Lücke und Verantwortlichkeit. Eine `[x]`-Markierung ist kein
Nachweis für einen konkreten Kundeneinsatz oder eine Zertifizierung.

## A. Produktdefinition, Dokumentation und Architektur

- [x] **A1 Produkt und Version eindeutig beschrieben** — Enterprise-Erweiterung `ai browser protect` 0.7.0, optionaler Native-Host, WASM/Modell/Pgscan; andere Kanäle mit Reifegrad benannt (`docs/release/kritis-package/PRODUCT-SECURITY-PACK.md`, `README.md`).
- [x] **A2 Anbieter- und Upstream-Rollen sauber getrennt** — Andreas Nahrgang Anbieter/Publisher; DFKI Upstream-Autor Privacy Guardrail (Apache-2.0), keine DFKI-Herausgeber-/Sponsoring-Behauptung; Lizenz erlaubt Bearbeitung ausdrücklich (`IMPRESSUM.md`, `TERMS.md`, Website DE/EN).
- [x] **A3 Architektur und Trust Boundaries dokumentiert** — MV3-Komponenten, Offscreen, Storage, Native Host, Policy, Audit/Vault (`docs/ARCHITECTURE.md`, `docs/security/threat-model-v2.md`).
- [x] **A4 Datenfluss und Dateninventar dokumentiert** — lokale Verarbeitung, optionale SIEM-Metadaten, keine Anbieter-Übertragung von Inhalten (`docs/security/data-inventory.json`, `PRIVACY.md`, `docs/release/kritis-package/PRODUCT-SECURITY-PACK.md`).
- [x] **A5 Bedrohungsmodell vorhanden** — STRIDE/Assets/TB1–TB9, Restrisiken und Draft-Status transparent (`docs/security/threat-model-v2.md`).
- [~] **A6 Bedrohungsmodell formal freigegeben** — Dokument ist als Draft-for-review markiert; formale Review-/Sign-off-Runde mit Kunden-/Anbieter-Sicherheitsverantwortlichen steht aus (`docs/security/threat-model-v2.md`; Owner: Anbieter + Kunde).
- [x] **A7 Bekannte Grenzen und Nicht-Zusagen dokumentiert** — kein DLP/Compliance/Zertifizierung, Paste-Fokus, False Negatives, fehlende Datei-/Autofill-Abdeckung, Vault-Grenzen (`README.md`, `PRODUCT-SECURITY-PACK.md`, `docs/status/capability-matrix.md`).
- [x] **A8 Drittkomponenten- und Lizenzhinweise vorhanden** — `THIRD_PARTY_NOTICES.md`, `NOTICE`, `LICENSE`, Modellprovenienz (`docs/developer/model-assets.md`).
- [~] **A9 Modell-/Runtime-Artefakt-Hashes im Release nachweisen** — Modellrevision/Lizenz dokumentiert; konkrete Binär-Hashes der vorbereiteten `model_q4f16`-Dateien stehen in Release-Artefakten/Checksummen, nicht in Git; beim Kundenrelease mit archivieren (Owner: Release/Anbieter).

## B. Datenschutz, Datenminimierung und Betreiberpflichten

- [x] **B1 Lokale Verarbeitung dokumentiert** — Erkennung im Browser/Offscreen-WASM/ONNX; kein Anbieter-Server für Inhalte (`PRIVACY.md`, Website `datenschutz.html`/`en/privacy.html`).
- [x] **B2 Datenminimierung und Least-Privilege-Berechtigungen belegt** — sechs Manifest-Berechtigungen, vier feste Chat-Origins, optionale Custom-Hosts nur per Nutzergeste/exakte Origin; Tests/Prüfung (`docs/release/chrome-permissions.md`, `npm run check:permissions`).
- [x] **B3 Chrome Web Store Limited-Use-Wortlaut aktuell** — wortgleich in Website/Privacy/Listing-Paket; statische Website ohne Cookies/Analytics/externe Widgets (`PRIVACY.md`, `CWS-REGISTRATION-1TO1.md`).
- [x] **B4 Datenschutz-Folgenabschätzung als Arbeitsgrundlage** — `docs/security/dpia-draft.md`, `docs/security/data-inventory.json`, `docs/security/betriebsrat-briefing.md` (Entwurf, nicht kundenspezifisch freigegeben).
- [ ] **B5 Kundenspezifische DPIA und Rechtsgrundlage** — Verarbeitung im konkreten KRITIS-Betrieb (Beschäftigtenkontext, Mitbestimmung, Aufbewahrung, Löschung, ggf. Auftragsverarbeitung) muss der Betreiber mit DPO/Rechtsberatung erstellen/freigeben (Owner: **Betreiber**).
- [ ] **B6 Betriebsrat-/Mitbestimmungsfreigabe** — Briefing vorhanden; tatsächliche Beteiligung/Betriebsvereinbarung beim Kunden offen (Owner: **Betreiber**).
- [x] **B7 Keine Produkt-Telemetrie/keine Cookies der Website** — statische Website, kein Tracking/Analytics/externe Fonts (`PRIVACY.md`, Live-Website-Prüfung 2026-12-30/31).
- [~] **B8 Lösch-/Retention-Prozess betreiberseitig festgelegt** — Audit-Retention ist per Policy konfigurierbar; konkrete Aufbewahrungsfristen, Löschlauf und Nachweis beim Betreiber offen (Owner: **Betreiber**).
- [x] **B9 Anbieterkontakt und Datenschutzkontakt öffentlich** — `andreas.nahrgang@gmail.com`, Impressum/Support/Website DE/EN.

## C. Kryptographie, Schlüssel und Authentisierung

- [x] **C1 Vault-Verschlüsselung implementiert und getestet** — AES-256-GCM, PBKDF2-SHA-256 600.000 Iterationen, zufälliger Salt/IV, OS-Keystore-Pfad; `docs/security/vault-encryption.md`, `tests/shared/vault-crypto.test.ts`.
- [x] **C2 Audit-Integrität lokal abgesichert** — SHA-256-Hashkette, HMAC-Checkpoint, externer Head-Anker über Native Host; Offline-Verifier `npm run audit:verify` (`docs/security/audit-log.md`).
- [~] **C3 Öffentliche Audit-Signatur** — bewusst nicht implementiert; HMAC + lokaler/Anker-Schutz, kein asymmetrisches Audit-Signaturverfahren; Restrisiko in `docs/security/audit-log.md` benannt (Owner: Produktentscheidung/Anbieter; Kunde muss akzeptieren oder Erweiterung fordern).
- [x] **C4 Getrennte Ed25519-Schlüssel für Rules und Policy** — getrennte Key IDs/PEMs, Trusted-Key-Installation, keine Private Keys im Git; `docs/release/signing-key-custody.md`.
- [x] **C5 Enterprise-Build fail-closed bei unsignierten Host-Regeln** — frische Host-Antworten benötigen Signaturprüfung; unmarkierte Alt-Caches werden im Enterprise-Build verworfen; Tests in `tests/background/company-secrets-sync.test.ts`.
- [~] **C6 Schlüsselrotation und Widerruf dokumentiert/erprobt** — Custody/Rollen dokumentiert; ein konkreter Rotations-/Widerrufs Drill mit Nachweis ist offen (Owner: Anbieter/Release-Security).
- [x] **C7 Keine privaten Schlüssel im Repository/Release** — `npm run check:keys`, Keyless-Manifest-/Release-Guard, private PEMs gitignored (`docs/release/verifying-artifacts.md`, `scripts/package-release.js`).
- [ ] **C8 Release-Schlüssel-Hardware/CI-Custody für Windows** — Signaturzertifikat/CI-Secret-Handling für Authenticode (Azure Artifact Signing oder OV+HSM) noch nicht beschafft/eingerichtet (Owner: Anbieter; siehe Abschnitt G).

## D. Audit, SIEM und Monitoring

- [x] **D1 Audit ist metadata-only und standardmäßig lokal** — keine Prompts/Antworten/PII/Muster im Audit (`docs/security/audit-log.md`, Tests).
- [x] **D2 SIEM-Export standardmäßig aus, nur opt-in durch Admin** — Transport ausschließlich über Native Host, Bearer/mTLS, Kunden-Endpunkt; kein Anbieter-Endpunkt (`docs/security/siem-pilot.md`, ADR 0021).
- [x] **D3 SIEM-mTLS-Runbook mit Kunden-PKI** — Rollen, Zertifikatsanforderungen, Ablage/ACL, Nachweise (`docs/security/siem-pilot.md`).
- [~] **D4 Vorwärts-/Retention-Garantie gegen lokale Admins** — lokale Adminrechte können Policy/Logs beeinflussen; kein unveränderliches externes Replikat; dokumentiert (`docs/security/audit-log.md`; Betreiber muss Restrisiko akzeptieren/mit SIEM/EDR ergänzen).
- [ ] **D5 Betreiber-Monitoring und Alarmierung** — SIEM-Korrelation, Alarm-Schwellen, Meldekette und 24/7-Betriebsprozess sind Sache des Kunden (Owner: **Betreiber**).

## E. Secure SDLC und Lieferkette

- [x] **E1 Reproduzierbare Abhängigkeitsauflösung** — `package-lock.json` (Root/Workspaces), `crate/Cargo.lock`, `go.mod`; CI nutzt `npm ci`.
- [x] **E2 Git-versionierte SBOM-Liste vorhanden** — `docs/release/sbom.md` (Produkt-/Runtime-Komponenten, npm-Produktion + Lizenzen, Workspace-Locks, Rust-Crates, Go-Module, Update-/Grenzen).
- [x] **E3 SBOM-Liste wird regelmäßig/bei Änderungen aktualisiert** — `.github/workflows/sbom-report.yml`: Push auf Main mit Manifest-/Lock-Pfaden, Pull Requests, wöchentlicher Schedule, `workflow_dispatch`; PR-Check `npm run sbom:report:check`; Script `scripts/generate-sbom-report.js`.
- [x] **E4 Maschinenlesbares SBOM mit Signatur in CI** — Syft-CycloneDX, SHA-256, Cosign keyless, Artifact `ai-browser-protect-sbom`, Verifikation dokumentiert (`docs/release/verifying-artifacts.md`, `.github/workflows/ci.yml`).
- [~] **E5 GitHub Actions tatsächlich ausgeführt/grün** — Workflows definiert; früherer Windows-Workflow-Lauf scheiterte an GitHub-Billing/Spending-Limit (Annotation), Neustart-Automation für 2027-01-01 vorgemerkt; vor Kundenlieferung Actions-Lauf und SBOM-Artefakt real prüfen (Owner: Anbieter).
- [x] **E6 Statische Codeanalyse in CI** — Semgrep SAST (ERROR blockierend, SARIF-Artefakt), dokumentierte Ausnahmen (`docs/security/sast-dast.md`, `.github/workflows/ci.yml`).
- [x] **E7 Automatisierte Tests für Kernlogik** — Jest/Go/Rust/Playwright-Harness und Spezialchecks (`npm run validate:ci`, `package.json`).
- [x] **E8 Release-Packaging fail-closed** — Dirty-Tree-Guard, Keyless-Release-Gate, Extension-ID-/Permission-/Privacy-Boundary-Checks; Tests (`scripts/package-release.js`, `tests/scripts/release-packaging.test.js`).
- [~] **E9 Reproduzierbare Builds (Byte-Identität)** — Builds sind über Lockfiles/Flags stark deterministisch, aber kein formaler Reproducible-Build-Nachweis für WASM/Modelle in diesem Paket; Kunde sollte Release-Checksumme/Sigstore prüfen (Owner: Anbieter/Release-Engineering).
- [~] **E10 Build-/Toolchain-Herkunft und Build-Images** — Go/Node/Rust-Versionen dokumentiert; Syft deckt Checkout-Module ab, nicht das vollständige Build-Image; Build-Image-Hashes/Provenance nicht abschließend dokumentiert (Owner: Anbieter).
- [x] **E11 Release-Checksumme und Store-Upload-Artefakt verifiziert** — keyless Store-Upload-ZIP mit SHA-256 `939944cf30e34ef3295cdcd0d61e5ffaf68edda1f406b96dd93148ac27149f66`; Manifest ohne `key`, 267 Einträge; `release/STORE_UPLOAD_ONLY/README.txt`, `docs/release/verifying-artifacts.md`.
- [x] **E12 Dritte/Dependency-Lizenzübersicht in SBOM** — Root-npm-Lizenzzusammenfassung in `docs/release/sbom.md`; autoritative Dritttexte in `THIRD_PARTY_NOTICES.md`.

## F. Schwachstellenmanagement, Incident Response und CRA

- [x] **F1 Sicherheitskontakt öffentlich** — `andreas.nahrgang@gmail.com`, `SECURITY.md`, Website-Support.
- [x] **F2 Schwachstellenmeldeprozess dokumentiert** — `SECURITY.md`; keine öffentlichen Issues für Sicherheitslücken.
- [ ] **F3 Reaktions-/Behebungs-SLA und Eskalationskontakt** — keine zugesagte SLA/24x7-Rufbereitschaft; vertraglich mit Kunden festzulegen (Owner: Anbieter + Kunde).
- [ ] **F4 Kontinuierliches CVE-/Dependency-Monitoring und Patch-Nachweis** — npm audit/CI-Scans vorhanden; ein dokumentierter, wiederkehrender CVE-Triage-/Patch-Prozess mit Nachweis pro Release ist offen (Owner: Anbieter).
- [ ] **F5 Incident-Response-Runbook mit Meldewegen** — Betreiber-Meldepflichten (BSIG 2025: 24h/72h/1 Monat) und Anbieter-Zulieferung müssen vertraglich/operativ festgelegt werden; kein 24/7-SOC (Owner: **Betreiber** + Anbieter).
- [ ] **F6 CRA-Klassifizierung und Konformitätsfahrplan** — CRA-Meldepflichten seit 2026-09-11, Hauptpflichten 2027-12-11; Klassifizierung (insb. wichtige Klasse/security software) mit Rechtsberatung offen (Owner: Anbieter mit Counsel).
- [~] **F7 Technische CRA-Dokumentation/SBOM-Top-Level** — SBOM und Sicherheitsunterlagen begonnen; vollständige technische Dokumentation, Risikobewertung, Konformitätsbewertung/CE-Pfad nicht abgeschlossen (Owner: Anbieter/Counsel).
- [~] **F8 Unabhängige Sicherheitsprüfung/Pentest** — SAST und Extension-Harness vorhanden, aber kein externer Pentest; Empfehlung vor KRITIS-Breiteneinsatz (Owner: Anbieter/Kunde).

## G. Microsoft, Windows, Intune und Edge

- [ ] **G1 Authenticode-Signierung aller Windows-Artefakte** — Go-Host, MSI/Bootstrap, Helpers/DLLs, Uninstaller/Updater, PowerShell-Skripte mit öffentlich vertrauenswürdigem Zertifikat + RFC-3161-Timestamp; Azure Artifact Signing oder OV+HSM beschaffen und in CI einrichten (Owner: Anbieter).
- [ ] **G2 Signaturverifikation im Release-Gate** — `signtool verify /pa /v` + Timestamp-Prüfung für jedes Windows-Artefakt im CI/Release; noch nicht implementiert (Owner: Anbieter).
- [ ] **G3 Intune-`.intunewin`-Paket real gebaut/getestet** — Build mit Win32 Content Prep Tool, stiller Install/Uninstall, System-Kontext, HKLM-Detection, Clean-Test-Tenant; lokal kein `pwsh`/Intune-Tool; GitHub-Workflow wegen Billing blockiert (Owner: Anbieter/Windows-Release).
- [ ] **G4 PowerShell-Signierung und Intune-Skriptrichtlinie** — alle ausgelieferten `.ps1` signieren, „Enforce script signature check = Yes“ berücksichtigen, 32/64-Bit-PowerShell-Pfad testen (Owner: Anbieter).
- [ ] **G5 WDAC/App Control/AppLocker/Defender/SmartScreen-Testmatrix** — signierte Artefakte auf Windows 11 und ggf. Windows 10 ESU, Entra-only vs. AD-joined, non-admin, Proxy/Firewall testen; kein „Disable Defender“ (Owner: Betreiber + Anbieter).
- [ ] **G6 Edge-Add-ons-Registrierung und Partner-Center-Verifizierung** — separates MSA-Partnerkonto, Firmenverifizierung, Review, separate Edge-ID und Native-Host-`allowed_origins`; offen, falls Edge-Vertrieb benötigt wird (Owner: Anbieter).
- [~] **G7 Enterprise-Policy-/Self-Hosting-Runbook** — Chrome/Edge Force-Install, Update-URL-Pinning, ExtensionSettings, Native-Host-Registrierung dokumentiert; kundenspezifische Erprobung (Entra-only/Edge-Policy) offen (`docs/security/enterprise-deployment-and-abuse-prevention.md`; Owner: Betreiber + Anbieter).
- [x] **G8 Native-Host-Allowlist für CWS-Item konfigurierbar** — `-CwsExtensionId`/`PG_CWS_EXTENSION_ID` in Installer/MSI ergänzt; Legacy-ID nur für alte lokale Builds; nach endgültiger CWS-ID im Kundenpaket setzen (Owner: Release/Anbieter; konkreter Wert siehe Store-Item-ID).

## H. KRITIS/NIS2/BSIG, Vertrag und Claims

- [x] **H1 Betreiber-Regulierung vs. Anbieterpflichten dokumentiert** — BSIG 2025/KRITISDachG: Betreiber registriert/überwacht, Vendor nicht automatisch reguliert; keine Pflicht zum „NIS2-Vendor-Zertifikat“ (`docs/release/Microsoft-KRITIS-rollout-findings.md`).
- [~] **H2 Lieferketten-/Supplier-Evidenzpaket** — dieses Paket, SBOM, Threat Model, Tests, Signierungs-/Update-Nachweise; kundenvertragliche Anforderungen und Restlücken je Vertrag offen (Owner: Anbieter + Kunde).
- [x] **H3 Betreiberpflichten und Meldefristen benannt** — Registrierung/3 Monate, Risikomanagement §30, Incident 24h/72h/1 Monat, KRITIS-Proof alle 3 Jahre als Betreiberkontext; keine Anbieter-Zertifizierung behauptet (`docs/release/Microsoft-KRITIS-rollout-findings.md`).
- [~] **H4 Vertragliche Sicherheits-/Support-/Incident-Klauseln** — noch kein geprüftes Kundenvertragswerk/Dpa/SLA/EOL-Zusage; Betreiber/Anbieter müssen Vertrag, Supportzeitraum, Patchpflichten und Incident-Zulieferung vereinbaren (Owner: Anbieter + Kunde).
- [ ] **H5 ISO 27001/SOC 2/TISAX/ISO 42001** — freiwillige Zertifizierungen nicht vorhanden; nur beauftragen, wenn Kundenbedarf/Procurement es fordert; nicht als NIS2-Ersatz verkaufen (Owner: Anbieter).
- [x] **H6 Keine unzutreffenden Zertifizierungs-/Compliance-Claims** — README/Website/Claim-Matrix/Produktpaket sagen ausdrücklich „keine Zertifizierung, kein DLP/Compliance-Produkt“ (`docs/status/claim-matrix.md`).
- [~] **H7 C5-/M365-App-Compliance-Abgrenzung** — C5 cloud-spezifisch/nicht anwendbar, M365 App Compliance nur für M365 Apps/Add-ins/Agents; für lokale Extension irrelevant, in Rollout-Doku erklärt (`docs/release/Microsoft-KRITIS-rollout-findings.md`).
- [ ] **H8 Marken-/Namensrechte und DFKI-/DSA-Abgrenzung** — Apache-2.0 erlaubt Code-Nutzung, lizenziert aber keine DFKI-/DSA-Marken; Website/Listing enthalten sachliche Upstream-Attribution, keine Markenfreigabe der DFKI; rechtliche Marken-/Namensprüfung für „ai browser protect“ offen (Owner: Anbieter/Counsel).

## I. Deployment, Betrieb und Kundeneinführung

- [x] **I1 Managed-Policy-Administration dokumentiert** — Policy-Felder, Schema, Kill Switch, Custom-Hosts (max. 20 exakte Origins), Enforcement, Retention (`docs/security/policy-admin.md`, `schemas/managed-policy.json`).
- [x] **I2 Kill Switch und Fail-Closed-Optionen dokumentiert** — `docs/security/kill-switch.md`, Policy-Felder.
- [x] **I3 Native-Host-Installation/Registry/ACL-Runbook** — MSI/Intune, System-Kontext, HKLM Native-Messaging, keine Benutzer-ACL für SIEM-PKI (`docs/release/company-secrets-deployment.md`, `docs/security/siem-pilot.md`).
- [ ] **I4 Kundenspezifische Betriebsanweisung/DPIA-Anhang** — Installation, Freigaben, Meldeweg, Löschung, Update-Fenster, Supportkontakt und Verantwortlichkeiten sind beim Betreiber zu dokumentieren (Owner: **Betreiber**).
- [ ] **I5 Backup/Restore und Notfall-Deinstallation getestet** — Uninstall/Reinstall ist getestet (MSI/Intune-Workflow definiert); Notfallprozedur inkl. Vault-/Audit-Daten und Rückbau durch Kunden-IT ist zu erproben (Owner: Betreiber + Anbieter).
- [ ] **I6 Update-/Versionspolitik und Support-EOL** — Version 0.7.0; formale Support-/EOL-/Sicherheitsupdate-Zusage über Kundenvertrag offen (Owner: Anbieter + Kunde).
- [x] **I7 Öffentliche Website/Rechtsseiten DE/EN vollständig** — 12 Seiten (DE+EN), korrekte Chat-App-Formulierung (3 Apps/4 Origins), positive Apache-2.0-DFKI-Attribution, alle internen Links live geprüft (`website/public/`, Hostinger-Deploy 2026-12-30/31).

## J. Release, Store und Distribution

- [x] **J1 CWS-Store-Paket keyless und Manifest-konform** — `manifest.enterprise.json` ohne `key`, Packaging entfernt Key und bricht bei Key ab; keyless Upload-ZIP SHA-256 `939944cf...`; Tests/Checks (`scripts/package-release.js`, `tests/scripts/release-packaging.test.js`).
- [~] **J2 CWS-Einreichung/Review-Status** — Entwurf vollständig befüllt (14 Fehler behoben), Einreichung vom Betreiber manuell erklärt; realer Dashboard-Status/`docs/status/store-status.json` muss nach Bestätigung aus dem Dashboard aktualisiert werden (Owner: Betreiber/Anbieter).
- [x] **J3 Rechtliche Pflichtseiten und Support-Links live** — Impressum, Datenschutz, Bedingungen, Support DE/EN live erreichbar, HTTP 200; Anbieterkontakt korrekt (`https://ai-browser-protect.com/`).
- [ ] **J4 Formale Screenshot-Freigabe / Release-Sign-off** — 5 empfohlene Screenshots sind geprüft/hochgeladen, aber `capture-log.md` steht formal noch auf „operator review pending“; menschliche Signatur vor öffentlicher Freigabe nachziehen (Owner: Betreiber).
- [x] **J5 Release-Checksumme dokumentiert/verifizierbar** — `release/STORE_UPLOAD_ONLY/README.txt`, `verifying-artifacts.md`; CI-Signatur/SBOM-Artefakt siehe offenen Punkt E5/G3.
- [x] **J6 Keine privaten Schlüssel/Tokens in getrackten Dateien** — `npm run check:keys`; `.hostinger/`, `release/`, Private PEMs ignoriert; Diagnose-Artefakte nicht committet.

## K. Offene Top-Lücken (vor KRITIS-Pilot zwingend schließen)

- [ ] **K1 Windows-Authenticode + Timestamp + Signaturprüfung** (G1/G2) — ohne das ist der Windows-Host für viele KRITIS-Endpunkte/SmartScreen/WDAC nicht akzeptabel.
- [ ] **K2 Intune-/MSI-/PowerShell-Paket real auf Windows testen** (G3/G4/G5) — inklusive System-Kontext, HKLM-Detection, Uninstall und WDAC/Defender.
- [ ] **K3 Externer Pentest/Red-Team** (F8) — SAST/Harness ersetzen keine unabhängige Prüfung; Umfang mit Kunde abstimmen.
- [ ] **K4 Incident-/SLA-/Support-/EOL-Vertrag** (F3/F5/I6) — Betreiber und Anbieter müssen Meldewege, Fristen, Ansprechpartner und Supportzeitraum schriftlich festlegen.
- [ ] **K5 CRA- und NIS2-Rechtsprüfung** (F6/H4) — Einordnung, CE-Pfad, Vertragswerk und Betreiber-DPIA durch Counsel/DPO.
- [ ] **K6 Formaler Release-/Screenshot-Sign-off und CWS-Status** (J2/J4) — menschliche Freigabe und echter Dashboard-Status, keine veralteten „unknown“-/Pending-Annahmen.
