<!-- doc-face: evidence -->
# Produkt- und Sicherheitsbeschreibung – ai browser protect Enterprise

Stand: 2026-12-31 · Produktversion: 0.7.0 · Anbieter: Andreas Nahrgang, Delugstraße 9/4/4,
1190 Wien, Österreich, `andreas.nahrgang@gmail.com`

## 1. Produktidentität und Rollen

- **Produkt:** `ai browser protect` (Enterprise-Build der Browser-Erweiterung; frühere
  Bezeichnung „Privacy Guardrail Enterprise“).
- **Anbieter/Herausgeber:** Andreas Nahrgang, Wien, Österreich. Der Anbieter ist auch der
  Chrome-Web-Store-Publisher (`andreas.nahrgang@gmail.com`, Publisher-ID
  `c7f4a47e-9a1b-4e97-93b4-8c5ba2960692`, CWS-Entwurfs-/Item-ID
  `ebpchenpepepljlgohbjljiiaddmhkbm`).
- **Upstream:** `Privacy Guardrail` des Deutschen Forschungszentrums für Künstliche
  Intelligenz GmbH (DFKI), Apache License 2.0. Die Lizenz erlaubt ausdrücklich Nutzung,
  Bearbeitung und Weitergabe als Basis. DFKI ist Urheber des Upstream-Projekts; Anbieter
  und Herausgeber von `ai browser protect` ist Andreas Nahrgang. Eine über die
  Apache-2.0-Lizenz hinausgehende Sponsoring- oder Markenfreigabe durch DFKI wird nicht
  behauptet. DFKI-/DSA-Marken werden nicht als Produkt- oder Herausgeberkennzeichnung
  verwendet (siehe `THIRD_PARTY_NOTICES.md`, `NOTICE`, `TERMS.md`).
- **Öffentliche Kanäle:** Website `https://ai-browser-protect.com/`, Quellcode
  `https://github.com/andreasnahrgang/ai-browser-protect` (öffentlich), Support
  `https://ai-browser-protect.com/support.html`, Datenschutz
  `https://ai-browser-protect.com/datenschutz.html`, Nutzungsbedingungen
  `https://ai-browser-protect.com/terms.html`, englische Fassung unter
  `https://ai-browser-protect.com/en/`.

## 2. Lieferumfang und Versionen

| Komponente | Stand / Version | Verteilung und Hinweis |
| --- | --- | --- |
| Chrome-/Edge-Erweiterung `ai browser protect` | 0.7.0, Manifest V3, keyless Manifest | Chrome Web Store (Enterprise-Artikel, Entwurfs-ID siehe oben); Edge-Add-ons/Policy separat zu prüfen; 3 Chat-Anwendungen über 4 Host-Origins (ChatGPT: `chatgpt.com` und `chat.openai.com`; Claude: `claude.ai`; Gemini: `gemini.google.com`) |
| Optionaler Native-Messaging-Host | Modul `privacyguardrail/native-messaging-host`, Go 1.22, keine externen Go-Module | separat installiert (MSI/Intune), Host-Name `com.privacyguardrail.secrets`; nicht im Store-Paket enthalten |
| Lokale NER-Modellassets | `bardsai/eu-pii-anonimization-multilang`, Revision `6de9f686549277a3dd4233ebce14d8117ffbe128`, q4f16 | Apache-2.0; vorbereitete Modell-/Runtime-Dateien sind Release-Artefakte, nicht im Git; Provenienz in `THIRD_PARTY_NOTICES.md` und `docs/developer/model-assets.md` |
| Rust/WASM-Erkennungskern | `privacy-guardrail-wasm` 0.1.0 | lokal gebündelt; Apache-2.0; Quellen in `crate/` |
| `pgscan` | 0.1.0 | lokale Gate-CLI, separate Release-Binary; Apache-2.0 |
| Weitere Kanäle (MCP-Server, VS Code, AI-Gateway, Site Shield, Management Reporting) | unterschiedliche Reifegrade | nicht Bestandteil der 0.7.0-Browser-Store-Freigabe; Aussagen nur gemäß `docs/status/capability-matrix.md` und Claim-Matrix |

Die CWS-Browser-Erweiterung ist **keyless**: `manifest.enterprise.json` enthält kein
`key`-Feld; der Build entfernt ein geerbtes öffentliches Key-Feld und bricht ab, falls ein
Overlay `key` setzt. Jeder Release-ZIP wird beim Packaging von `key` bereinigt und bricht
bei verbleibendem Key ab. Der Chrome Web Store vergibt die Item-ID selbst; die frühere
lokal abgeleitete Enterprise-ID `kbjpjdaankeccmhcpkcleimcmhlahhlk` bleibt nur als
Legacy-/Entwicklungs-ID und für bestehende Native-Host-Defaults dokumentiert.

## 3. Architektur und Datenfluss

- **MV3-Erweiterung:** Service Worker (Hintergrundlogik, Policy, Audit, Vault-Steuerung),
  Content Scripts (Paste-Interception, Review-Overlay, Seitenstatus, Custom-Site-Skripte),
  Offscreen-Dokument (lokale WASM-/ONNX-Inferenz) und Popup/Options-UI.
- **Lokale Speicherung:** `chrome.storage.local` für Einstellungen, Allow-/Blocklisten,
  lokale Identitäts-Vault-Hülle, Feedback-/Kompatibilitätsstatus, inhaltsfreie Auditdaten
  und Platzhalter-/Konversationszuordnung; `chrome.storage.managed` für vom Administrator
  bereitgestellte Policy; `chrome.storage.session` für den Vault-Datenschlüssel im
  entsperrten Zustand.
- **Managed Policy:** Chrome-Enterprise-Policy `3rdparty.extensions.<extension-id>` mit
  Schutz-/Sensitivitäts-/Erzwingungseinstellungen, bis zu 20 zusätzlichen HTTPS-Chat-Hosts
  (jeweils exakte Origin-Freigabe durch den Benutzer), Company-Rules-Konfiguration, Audit-
  Retention, Kill Switch und optionalem SIEM-Export. Schema:
  `schemas/managed-policy.json`.
- **Company Rules/Policy-Signierung:** Der optionale Native-Host liefert signierte
  JSON-Regel-/Policy-Bundles (Ed25519, getrennte Schlüssel für Rules und Policy,
  Vertrauensanker im Enterprise-Build und in `native-messaging-host/trusted-keys/`). Die
  Erweiterung akzeptiert in Enterprise-Builds keine unsignierten Host-Antworten; alte
  unmarkierte Cache-Einträge werden im Enterprise-Build verworfen.
- **Kein Anbieter-Backend für Inhalte:** Die Erweiterung sendet keine Prompts, Antworten,
  erkannten Entitäten, Vault-Inhalte oder Audit-Ereignisse an den Anbieter. SIEM-Export ist
  standardmäßig aus und erfolgt nur über den separat installierten Native-Host an einen vom
  Kunden konfigurierten HTTPS-Endpunkt (Bearer oder mTLS), metadata-only. Ohne Admin-
  Aktivierung bleibt alles lokal.
- **Website:** statische Website ohne Cookies, Tracking, Analytics oder externe Fonts/
  Widgets; nur technisch notwendige Server-Logs des Hosters.

## 4. Datenschutz und Datenkategorien

- **Zweck:** lokale Prüfung von eingefügtem Text vor der Weitergabe an unterstützte
  KI-Chats; optional Policy-Regeln und Custom-Chat-Hosts im Enterprise-Build.
- **Verarbeitung:** lokal auf dem Endgerät; keine Übermittlung an einen Server des
  Anbieters; keine Telemetrie im Produkt.
- **Chrome Web Store Limited Use:** Die Nutzung von Informationen aus Google-APIs erfolgt
  gemäß Chrome Web Store User Data Policy einschließlich Limited Use; der Wortlaut steht
  auf der Website und in `PRIVACY.md`.
- **Verantwortlicher:** Andreas Nahrgang (Anschrift/E-Mail siehe oben). Für Kunden mit
  Beschäftigten-/Mitbestimmungsthemen: `docs/security/dpia-draft.md`,
  `docs/security/betriebsrat-briefing.md`, `docs/security/data-inventory.json` als
  Arbeitsgrundlage; eine kundenspezifische DPIA/Betriebsvereinbarung ersetzt dies nicht.
- **Löschung/Export:** Vault-Export erfolgt bewusst im Klartext (Nutzerentscheidung), Vault
  kann zurückgesetzt werden; Audit-Log ist lokal exportier- und mit `npm run audit:verify`
  offline prüfbar. Aufbewahrungsdauer ist per Policy konfigurierbar.

## 5. Sicherheitskontrollen

- **Least Privilege:** Manifest-Berechtigungen `storage`, `offscreen`, `tabs`, `alarms`,
  `nativeMessaging`, `scripting`; feste Host-Berechtigungen nur für vier Chat-Origins;
  optionale Host-Berechtigung `https://*/*` wird nicht beim Install gewährt, sondern nur
  für admin-gelistete Custom-Hosts als exakte Origin pro Nutzergeste (max. 20) angefordert
  und ist widerrufbar. Kein `<all_urls>`, kein `activeTab`, kein `clipboardRead/Write`.
- **Kein dynamischer Code:** CSP `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'`;
  der Entwicklungs-`eval('require')`-Fallback ist entfernt; der bekannte Emscripten-
  embind-`new Function`-Helper in ONNX-Runtime-/Transformers-Assets wird zur Build-Zeit in
  eine äquivalente Closure transformiert; `ForbidDynamicCodePlugin` lässt den Build
  fehlschlagen, falls ein emittiertes `.js`/`.mjs` `eval(` oder `new Function(` enthält.
- **Vault:** AES-256-GCM mit zufälligem 256-Bit-DEK; Passphrase-KEK über PBKDF2-SHA-256
  (600.000 Iterationen, zufälliges 16-Byte-Salt); zufälliger 12-Byte-IV; optionales
  OS-Keystore-Wrapping (DPAPI/Keychain/libsecret) über den Native-Host. Implementierung:
  `src/shared/crypto/vault-crypto.ts`; Tests: `tests/shared/vault-crypto.test.ts`.
- **Audit-Log:** lokale append-only SHA-256-Hashkette, HMAC-SHA-256-Checkpoint, externer
  Head-Anker über den Native-Host außerhalb von `chrome.storage`; metadata-only Events;
  Single-Writer im Hintergrund; Retention nach Alter/Anzahl; Offline-Verifier
  `npm run audit:verify -- <file>`. Grenzen: kein vollständiges externes Log-Replikat,
  kein Public-Key-Audit-Signaturverfahren; lokaler Angreifer mit Log+Checkpoint+Anker
  könnte eine konsistente Historie fälschen (dokumentiert in `docs/security/audit-log.md`).
- **SIEM:** opt-in, standardmäßig aus; Weiterleitung nur durch Native-Host; Bearer oder
  host-seitiges mTLS; Kunden-PKI/Runbook in `docs/security/siem-pilot.md`; keine Inhalte,
  nur Metadaten; Forwarding startet am aktuellen Audit-Head ohne rückwirkende Übertragung.
- **Schlüssel:** Ed25519-Regel- und Policy-Schlüssel getrennt von CI-/Release-Schlüsseln;
  private PEMs sind gitignored und werden nicht in Artefakten/Trusted-Keys getrackt;
  `npm run check:keys` erzwingt Trennung; Details `docs/release/signing-key-custody.md`.
- **Release-Integrität:** Release-ZIPs werden aus sauberem Git-Baum gebaut (Dirty-Tree-
  Guard); Checksummen und SBOM werden in CI erzeugt, mit Cosign keyless (Sigstore)
  signiert und verifiziert; `verifying-artifacts.md` beschreibt Prüfung und Identität.

## 6. Supply Chain und SBOM

- **Git-versionierte SBOM-Liste:** [sbom.md](../sbom.md) wird von
  `scripts/generate-sbom-report.js` deterministisch aus `package-lock.json` (Root und
  Workspace-Locks), `crate/Cargo.lock`, `crate/Cargo.toml` und den Go-`go.mod`-Dateien
  erzeugt. Sie enthält Produkt-/Runtime-Komponenten, Root-Produktions-npm-Pakete (inkl.
  Lizenzübersicht), Workspace-Locks, Rust-Crates und Go-Anforderungen.
- **Automatische Aktualisierung:** `.github/workflows/sbom-report.yml` läuft bei Pushes
  auf `main` mit Änderungen an Abhängigkeits-/Lock-Dateien, bei Pull Requests, wöchentlich
  (Montag 04:17 UTC) und per `workflow_dispatch`. Auf `main` committet er die aktualisierte
  Liste; in Pull Requests schlägt `npm run sbom:report:check` bei veralteter Liste fehl.
- **Maschinenlesbares SBOM:** Der CI-Package-Job erzeugt mit Syft ein repositoryweites
  CycloneDX-SBOM (`sbom.cyclonedx.json`), prüft es mit SHA-256 und signiert es keyless mit
  Cosign; Download als `ai-browser-protect-sbom` (Retention 14 Tage; mit jedem Release
  archivieren). Lokal erzeugt `npm run sbom` eine npm-basierte CycloneDX-Datei plus
  `pgscan`-Komponente (gitignored).
- **Grenzen:** Die Liste ist eine Bestandsaufnahme, keine Schwachstellen- oder
  Lizenzrechtsprüfung; Go-`go.sum`-Transitivclosure, Build-Images und vorbereitete
  Modellbinärdateien sind nicht vollständig enumeriert. Siehe Abschnitt „Known limits“ in
  [sbom.md](../sbom.md).

## 7. Entwicklung, Tests und Schwachstellenprozess

- **Qualitätssicherung:** Jest-Unit-/Integrationstests, Go-Tests für den Native-Host,
  Rust-Tests, Svelte-/TypeScript-Checks, Playwright-Extension-Harness, Policy-/
  Berechtigungs-/Privacy-Boundary-/Extension-ID-/Key-/Docs-/Supply-Chain-Checks;
  vollständiger lokaler CI-Einstieg `npm run validate:ci`.
- **SAST/DAST:** Semgrep SAST in CI (ERROR blockierend, Warnungen Report-only, SARIF-
  Artefakt); Extension-Harness als DAST-nahe Prüfung in Chromium, **kein** Penetrationstest.
  Ein unabhängiger Pentest ist offen (`docs/security/sast-dast.md`).
- **Schwachstellenmeldung:** Anbieterkontakt `andreas.nahrgang@gmail.com`; öffentliche
  Sicherheitsinformationen im Repository (`SECURITY.md`). Es gibt derzeit keine zugesagte
  Reaktions-SLA und kein 24/7-SOC; vertragliche SLAs sind kundenspezifisch zu vereinbaren.
- **CRA/NIS2-Einordnung:** Die CRA-Hauptpflichten (u. a. technische Dokumentation,
  maschinenlesbares SBOM, Schwachstellenbehandlung) ab 2027-12-11 und Meldepflichten seit
  2026-09-11 sind als offene Rechts-/Compliance-Aufgabe markiert; Klassifizierung als
  möglicherweise „wichtiges Produkt“ ist mit Rechtsberatung zu klären. NIS2/BSIG-Pflichten
  treffen den Betreiber; dieses Paket liefert Nachweise, keine Zertifizierung.

## 8. Deployment und Microsoft-Umgebung

- **Chrome/Edge:** Managed-Policy-/Force-Install-Konfiguration, Update-Kanal und
  Mindestversion 111+ (WebGPU für Local AI 113+); Edge-Unterstützung ist Best-Effort und
  erfordert eigene Edge-Extension-ID/Allowlist sowie Tests.
- **Windows-Host/MSI/Intune:** per-machine MSI, System-Kontext, HKLM-Registrierung für
  Chrome-/Edge-Native-Messaging, stille Installation/Deinstallation, Detection-Regeln;
  `.intunewin` mit aktuellem Win32 Content Prep Tool. Details im
  [Microsoft/KRITIS-Rollout-Dokument](../Microsoft-KRITIS-rollout-findings.md).
- **Offene Windows-Punkte:** Authenticode-Signierung mit öffentlich vertrauenswürdigem Zertifikat
  (Azure Artifact Signing oder OV + HSM), RFC-3161-Timestamp, Signierung aller PowerShell-
  Skripte, Intune-Paketierungstest, WDAC/App-Locker/Defender/SmartScreen-Tests sowie
  GitHub-Actions-Billing-Freigabe für den automatisierten Windows-Build. Diese Punkte sind
  in der Checkliste als offen markiert und dürfen nicht als erledigt verkauft werden.

## 9. Bekannte Grenzen und Restrisiken

- Assistives Werkzeug, **kein** Compliance-/DLP-/AI-Act-Konformitätsprodukt und **keine**
  Zertifizierung; Erkennung kann personenbezogene Daten übersehen oder falsch klassifizieren.
- Prüft primär Pasted-Text/Text-Drag-and-Drop/IME; Datei-Uploads/-Drops, Autofill,
  Diktat, programmatische Inserts und nicht unterstützte Websites bleiben außerhalb der
  Abdeckung (Capability Matrix beachten). Typing-Review ist opt-in (Standard aus).
- Custom-Hosts können ohne passende Site-Adapter eingeschränkt funktionieren; Managed Policy
  kann durch lokale Admins mit erweiterten Rechten umgangen werden; andere Browser/Geräte
  außerhalb der Erweiterung sind nicht abgedeckt.
- Vault-Export ist absichtlich Klartext; vergessene Passphrase ist nicht wiederherstellbar;
  keine öffentliche Audit-Signatur; keine garantierte Unveränderlichkeit gegen lokale
  Admins.
- Keine BSI-/ISO-/SOC-/C5-/TISAX-/CRA-Zertifizierung, kein unabhängiger Pentest, keine
  formale Support-EOL-Zusage ohne separaten Vertrag.

## 10. Rollout-Empfehlung (Anbieter + Betreiber)

1. **Vor Pilot:** Windows-Signierung/Intune-Paket und Testmatrix schließen, CWS-Status/
   Sign-off dokumentieren, SBOM/Release-Checksumme verifizieren, Kunden-APIs/Proxys klären.
2. **Vor Breiteneinsatz:** Betreiber-DPIA/Betriebsrat, WDAC/AppLocker/Defender-Tests,
   Incident-/Meldeweg, SLAs/Supportvertrag, SIEM-Endpunkt (falls genutzt), Backup/
   Wiederherstellung und Policy-Freigaben festlegen.
3. **Vor KRITIS-/CRA-Behauptungen:** Rechtsprüfung der Einordnung (NIS2/BSIG, CRA),
   Supplier-Fragebogen/ Vertragswerk, technische Dokumentation und ggf. freiwillige
   Zertifizierungen (ISO 27001, SOC 2, TISAX, Pentest) nur bei Kundenbedarf beauftragen.
