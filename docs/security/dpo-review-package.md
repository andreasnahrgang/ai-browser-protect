<!-- doc-face: evidence -->
# DPO- und Rechtsreview-Paket

| Feld | Wert |
|---|---|
| Zweck | Vault-Verschlüsselung und Privacy Boundary vor einem Enterprise-Pilot reviewen |
| Status | **Vorbereitet für DPO-/Rechtsreview; aktualisiert für SIEM-Stufe 2a/2b (mTLS); noch keine Entscheidung aufgezeichnet** |
| Vorbereitet von | Engineering, 2026-11-26 |
| Aktualisiert | Engineering, 2026-12-14 — SIEM-mTLS-Delta (ADR 0021) ergänzt; vorher 2026-12-03 SIEM-Stufe-2a-Delta (PR #249), Company-Secrets-Deployment-Verdrahtung, v0.6.0 |
| Verwandtes Issue | #23 (Review-Gate) |
| Engineering-Snapshot | `3c13d32` (v0.6.0) plus der SIEM-Stufe-2a-Merge |
| Dokumente im Review | `PRIVACY.md`, `docs/security/dpia-draft.md`, `docs/security/threat-model-v2.md`, ADR 0006, ADR 0007 |
| Keine Rechtsmeinung | Dieses Paket zeichnet Implementierung und Evidenz auf. Es entscheidet nicht über Rechtmäßigkeit und zertifiziert keine Compliance. |

Dies ist das Übergabe-Artefakt für #23. Es existiert, damit ein Reviewer nicht zuerst
den Code lesen muss: Jede datenschutzrelevante Kontrolle hat einen Code-Pfad, einen Test und
ein Dokument. Abschnitt 8 listet die Entscheidungen, die tatsächlich erbeten werden.

## 1. Schnellpfad für Reviewer

1. `PRIVACY.md` §5 (keine Übertragung), §9 (Storage und Verschlüsselung), §10
   (Art.-9-Daten) lesen.
2. Die Restrisiken in Abschnitt 6 dieses Pakets und Abschnitt 4 von
   `docs/security/dpia-draft.md` lesen.
3. Die Entscheidungen in Abschnitt 8 beantworten.
4. Das Ergebnis in der Sign-off-Tabelle in Abschnitt 9 aufzeichnen.

Die Engineering-Evidenz in Abschnitt 5 ist Begleitmaterial, keine Pflichtlektüre für
jeden Reviewer.

## 2. Was das Produkt ist, in einem Absatz

Privacy Guardrail ist eine Browser-Extension, die personenbezogene Daten im Text erkennt, den
der Nutzer in unterstützte AI-Chat-Seiten einfügt, dem Nutzer das Review und Ersetzen erlaubt
und Originale in Responses wiederherstellen kann. Erkennung und Ersetzung laufen lokal
im Browser. Ein optionaler Native Messaging Host (NMH) liefert signierte Firmen-
regeln und OS-Keystore-Wrapping des Vault-Keys. Ein optionales lokales Audit-Log
zeichnet nur Metadaten auf. Im Enterprise-Build kann Managed Policy zusätzlich die
Weiterleitung der metadata-only Audit-Events an einen kundenkontrollierten, bearer- oder
mTLS-authentifizierten Webhook aktivieren; sie ist standardmäßig aus und nur host-seitig,
Endpoint und Schlüsselmaterial bleiben host-lokal, und der öffentliche Store-Build enthält sie nicht.
Es gibt keine Telemetrie, keinen Content-Upload und keinen Incident-Reporter. Das Produkt unterstützt
Compliance-Arbeit; es ist kein Compliance-Produkt und garantiert keine Erkennung.

## 3. Verarbeitung und Dateninventar

| Daten | Wo sie liegen | At rest verschlüsselt | Retention | Verlassen sie das Gerät? |
|---|---|---|---|---|
| Eingefügter Text im Review | Page-Speicher und Extension-Speicher während der Aktion | Nicht als Prompt-Text persistiert | Dauer der Review-Aktion | Nein |
| Platzhalter-zu-Original-Mappings | `chrome.storage.session`, wenn Cross-Session-Memory aus ist; Identity Vault, wenn an | Session-Bereich ist memory-only; Vault kann AES-256-GCM sein | Session-Ende oder bis der Nutzer den Vault löscht | Nein |
| Identity Vault (Originale) | `chrome.storage.local` unter `pg_identity_vault` | Optionaler AES-256-GCM-Envelope; optionaler OS-Keystore-Wrap des Datenschlüssels | Bis Nutzer-Löschung oder Reset | Nein |
| Vault-Datenschlüssel | `chrome.storage.session` unter `pg_vault_dek` | Nur Speicher | Manuelles Lock, Idle-Auto-Lock oder Session-Ende | Nein |
| Einstellungen und Policy | `chrome.storage.local`, Chrome Managed Storage | Nein; nur Konfiguration | Bis geändert oder deinstalliert | Nein |
| Feedback-Korrekturen | `chrome.storage.local` unter `pg_feedback` | Nein; auf 1.000 Einträge begrenzt | Bis der Nutzer sie leert | Nein |
| Audit-Events | `chrome.storage.local` unter `pg_audit_log` | Hash-verkettet; nur Metadaten | Standard 90 Tage und 10.000 Einträge; konfigurierbar oder policy-gelockt | Nein; nur manueller JSON-Export |
| SIEM-Spool und Export-Cursor | NMH-JSONL-Spool neben dem Host; `pg_audit_siem_cursor` in `chrome.storage.local` | Nicht verschlüsselt; nur Metadaten, gleiches Schema wie das Audit-Log; Modus 0600 unter POSIX, unter Windows erbt die Datei die Installations-ACL | Bis weitergeleitet und bestätigt; Spool ist auf 10.000 Einträge begrenzt mit Oldest-First-Drops und gezähltem Verlust | Nur an den kundenkonfigurierten Endpoint, nur wenn Managed Policy die Weiterleitung aktiviert (Standard aus); Bearer oder host-seitiges mTLS mit gepinnter CA und Zertifikat/Key unter `pki\` (ADR 0021); nie an DFKI |
| Audit-HMAC-Key und Identity-Seeds | `chrome.storage.local` | Nein; zufällige lokale Werte | Entfernt, wenn das Audit-Log geleert wird | Nein |
| Firmenregeln | NMH-Regeldatei, geliefert über Chrome Native Messaging | Ed25519-Signatur über die Datei; ProgramData-ACL | Administrator-kontrolliert | Nein |
| Signiertes Policy-Bundle | NMH-Policy-Datei neben den Regeln | Ed25519-Signatur, Key-ID, Ablauf, Rollback-Zähler; ProgramData-ACL | Administrator-kontrolliert; Ablauf erzwungen | Nein |
| Flottenstatus-Snapshot | Per-User Application-Data-Verzeichnis, geschrieben vom NMH | User-Profile-ACL; keine Inhalte | Bei jeder Veröffentlichung ersetzt; bei Uninstall entfernt | Nein; MDM kann ihn lokal lesen |
| OS-gewrappter Vault-Key | DPAPI-Blob im Envelope oder Keychain-/libsecret-Eintrag | OS-Keystore | Entfernt bei Lock-Entfernung, Verschlüsselungs-Entfernung, Reset oder Uninstall | Nein |

Vollständige Felddetails: `PRIVACY.md` §9 und `docs/security/audit-log.md`.

## 4. Datenflüsse

1. **Seite zu Extension.** Ein Paste- oder Copy-Event auf einer unterstützten Seite übergibt Text
   an das Content Script. Das Script läuft in einer isolierten World; Page-Scripts
   können Extension-Storage nicht lesen.
2. **Extension zur lokalen Erkennung.** Das Offscreen-Dokument führt deterministische
   Recognizer und das paketierte lokale NER-Modell aus. Kein Netzwerkaufruf trägt Text.
3. **Extension zum NMH.** Chrome Native Messaging auf demselben Gerät. Regel-
   Anfragen und, für OS-Unlock, der 32-Byte-Vault-Datenschlüssel. Keine Prompts,
   Responses oder Original-PII.
4. **Extension zu Storage.** Lokaler und Session-Storage wie oben gelistet.
5. **Nutzer zu AI-Provider.** Nur wenn der Nutzer den geprüften Text in der
   eigenen UI des Providers sendet. Der Provider ist ein separater Verantwortlicher unter seinen eigenen
   Bedingungen.
6. **Audit-Export.** Eine manuelle JSON-Datei, die der Nutzer oder Administrator erstellt. Keine
   automatische Weiterleitung.
7. **SIEM-Weiterleitung (Enterprise, opt-in).** Wenn Managed Policy sie aktiviert, übergibt die
   Extension metadata-only Audit-Batches über den lokalen Native-
   Messaging-Kanal an den NMH; der Host spoolt sie und leitet sie an den
   kundenkonfigurierten Endpoint mit Bearer- oder mTLS-Authentifizierung und begrenztem Backoff weiter. Keine
   Prompts, Responses oder Original-PII; Endpoint, Token und Zertifikat/Key bleiben host-lokal.
   Standard aus; der Kill-Switch stoppt jeden Versand; das lokale Auditing ist unberührt.

In keinem dieser Pfade gibt es ein von DFKI betriebenes Backend.

## 5. Control-zu-Evidenz-Map

| Kontrolle | Implementierung | Tests / Evidenz | Dokument |
|---|---|---|---|
| Kein Content-Egress | Kein Netzwerk-Primitiv im Detection-, Vault- oder Audit-Pfad; Boundary-Skript | `scripts/check-privacy-boundary.js` | `PRIVACY.md` §5 |
| Nur lokale Erkennung | Offscreen-WASM-Recognizer und paketiertes lokales Modell | Jest-Suite; Rust-Tests | `docs/security/threat-model-v2.md` |
| Vault-Verschlüsselung | AES-256-GCM-Envelope, frischer IV, Key-ID | `tests/shared/vault-crypto.test.ts` | `docs/security/vault-encryption.md` |
| Passphrase-Key-Derivation | PBKDF2-SHA-256, 600.000 Iterationen, zufälliges Salt | `tests/shared/vault-crypto.test.ts` | `docs/security/vault-encryption.md` |
| OS-Key-Wrap | DPAPI / Keychain / libsecret über NMH; Passphrase-Fallback | `native-messaging-host/oswrap_*_test.go`, `tests/shared/os-vault-key.test.ts`, `tests/shared/vault-os-wrap.test.ts` | ADR 0006, `docs/security/vault-encryption.md` |
| Lock und Idle-Auto-Lock | Nur Session-Key; manuelles Lock; One-Shot-Idle-Alarm (Standard 15 min) | `tests/background/vault-autolock.test.ts`, Vault-Tests | `PRIVACY.md` §9 |
| Migration ohne Datensatzverlust | Envelope bauen und verifizieren, bevor Klartext ersetzt wird | `tests/shared/vault-encryption.test.ts` | `docs/security/vault-encryption.md` |
| Löschung und Reset | Vault, Session-Key und OS-Eintrag leeren; dokumentierte Nicht-Garantie physischen Überschreibens | Vault- und OS-Wrap-Tests | `PRIVACY.md` §9 |
| Metadata-only Audit | Festes Feld-Schema; unbekannte Felder verworfen; kein Freitext | `tests/shared/audit-log.test.ts` | `docs/security/audit-log.md` |
| Audit-Tamper-Evidence | SHA-256-Kette und HMAC-Checkpoint; Offline-Verifier | `tests/shared/audit-log.test.ts`, `tests/shared/audit-cli.test.ts` | `docs/security/audit-log.md` |
| Audit-Retention | Alters- und Eintrags-Caps; konfigurierbar oder policy-gelockt | Audit-Tests | `docs/security/audit-log.md` |
| Grenzen der SIEM-Weiterleitung | Opt-in `siem`-Managed-Policy-Block (validiert und gelockt), host-seitiger Bearer-Webhook, größenbegrenzter Spool mit gezählten Drops, Cursor-Vorwärtsbewegung nur bei erfolgreichem Ack, `siem_export_gap`-Marker bei Bereinigung unter den Cursor, Kill-Switch stoppt jeden Versand | `tests/background/siem-export.test.ts`, `tests/shared/managed-policy-siem.test.ts`, `native-messaging-host/siem/`, `siem_batch_test.go` | `docs/security/audit-log.md`, ADR 0007 Stufe 2a |
| Regel-Integrität | Ed25519-Signatur mit vertrauenswürdigem Key-Ring; schlüsselbewusste Signaturen und Rotation; Ablehnung des ganzen Bundles | Go-Regel-Tests, `tests/shared/company-rule-bundle.test.ts` | `docs/security/rule-signing.md`, `docs/security/company-rule-bundles.md` |
| Integrität signierter Policy | Host verifiziert Ed25519-Signatur, Key-ID, Ablauf und Rollback-Zähler, bevor die Extension ein Bundle anwendet | Go-Policy-Tests, `tests/shared/signed-policy.test.ts`, `tests/background/signed-policy-sync.test.ts` | `docs/security/signed-policy.md` |
| Least Privilege des Host | ProgramData-ACL; optionales dateibeschränktes Rules-Service-Konto; Host läuft als Browser-Nutzer, nicht als Dienst | Windows-Install-/Uninstall-Integrationstest | `docs/security/least-privilege.md` |
| Flotteninventar-Snapshot | Nur whitelisted Metadaten; Host schreibt atomar; MDM-Reader-Skript | Jest, Go, Windows-MDM-Reader-Smoke-Test | `docs/security/fleet-inventory.md` |
| Nachrichtenvalidierung | Sender-ID, URL-Kontext und Payload-Form geprüft | `tests/background/message-validation.test.ts` | `docs/security/threat-model-v2.md` |
| Regex-Sicherheit | Nur-RE2-Engines, Pattern-/Rule-/Match-/Input-/Zeit-Caps, ReDoS-Korpus | `tests/shared/regex-safety.test.ts`, Rust/Go-Korpus | `docs/security/regex-safety.md` |
| Fail-closed Paste-Gate | Blockierter Paste, wenn der Schutz degradiert ist, wenn die Policy es aktiviert | Tests in `docs/security/protection-status.md` | `docs/security/protection-status.md` |
| Supply Chain | Semgrep SAST, Dependency-/Secret-Scans, Playwright-DAST-Harness, signierter Release und SBOM | CI-Workflows, `docs/security/sast-dast.md` | `docs/release/verifying-artifacts.md` |

Test-Baseline vom 2026-12-02 (historisch): 1.521 Jest-Tests in 158 Suites (generierter Test-Report,
2026-12-02), 93 Rust-Tests (CI), 162 Go-Tests inklusive SIEM-Spool, Weiterleitung
und HTTP-Sender-Suites sowie der Playwright-DAST-Harness in CI. Coverage-Gates:
80 % Statements, 65 % Branches, 80 % Functions, 82 % Lines global, plus per-Modul-Gates.

## 6. Restrisiken

Diese sind als Restrisiko genannt, nicht als gelöst:

| Risiko | Warum es bleibt | Behandlung |
|---|---|---|
| Kompromittiertes Browser-Profil, Extension-Kontext oder OS, während der Vault entsperrt ist | Der Datenschlüssel liegt konstruktionsbedingt im Session-Speicher; jeder Code in diesem Kontext kann ihn nutzen | Akzeptiert; OS und Browser sind die Vertrauensgrenze des Kunden |
| Verlorene Passphrase | Kein Recovery-Key; OS-Wrap hilft nur auf demselben Nutzer/Profil/Gerät | Explizite Warnung, Klartext-Export vor dem Aktivieren, Reset-Pfad |
| Klartext-Export | Der Export existiert, damit Nutzer mit ihren Daten gehen können | Nutzeraktion; als sensibel dokumentiert |
| Chrome Storage garantiert kein physisches Überschreiben | Browser-Storage-Abstraktion | Dokumentiert; Dateisystem-Remanenz liegt außerhalb der Extension |
| Kein externes Audit-Anchoring | Der Checkpoint liegt neben dem Log | Als Stufe 1 dokumentiert; künftiges SIEM kann anchern |
| SIEM-Custody und Spool at rest | mTLS (ADR 0021) ist implementiert, aber Cert/Key liegen als Datei unter `pki\` und der Host läuft unter dem Nutzer-Token; der Spool ist unverschlüsselt | Standard aus; ACL ohne `Users`-Leserecht; 0600; Spool-Cap und gezählte Drops; HSM/TPM und Spool-Verschlüsselung sind eigene Pakete (E1/E6) und im DPIA-Entwurf als offen benannt |
| Detektions-False-Negatives und Bypass durch Tippen oder einen anderen Browser | Assistives, paste-fokussiertes Produkt | Nur als assistiv behauptet; Durchsetzung ist eine Kunden-Policy-Entscheidung |
| macOS `security`-CLI erhält den Schlüssel als argv-Wert | Detail der OS-Keystore-Integration | Kurzlebiger Prozess-Parameter; dokumentiert; lokaler Zugriff desselben Nutzers impliziert den Schlüssel ohnehin |
| Kompromittierung des Signing-Keys | Ein gestohlener Schlüssel erfordert weiterhin Notfall-Rotation; es gibt keine Revocation-Liste | Key-Ring und dokumentiertes Rotations-Runbook; HSM/Key-Verwahrung ist eine operative Kontrolle |
| Kein Multi-Version-Regel-Rollback | Ein Last-Known-Good-Bundle | Dokumentiert in `docs/security/company-rule-bundles.md` |

## 7. Aussagen: erlaubt und nicht erlaubt

Erlaubt, mit verlinkter Evidenz:

- lokale Erkennung und Ersetzung im Browser,
- optionale AES-256-GCM-Vault-Verschlüsselung mit PBKDF2 und optionalem OS-Keystore-
  Wrap,
- metadata-only lokales Audit-Log mit Hash-Kette und HMAC-Checkpoint,
- signierte Firmenregeln und ein Least-Privilege-Host-Installer,
- opt-in, metadata-only SIEM-Weiterleitung im Enterprise-Build über den NMH,
  Standard aus, Bearer- oder host-seitiges mTLS (ADR 0021); CEF/OCSF dürfen
  nicht behauptet werden,
- assistiver Schutz, der Compliance-Arbeit unterstützt.

Nicht erlaubt:

- „compliant“, „certified“, „GDPR-compliant“, „ISO 27001 compliant“,
- „garantiert Erkennung“ oder „non-bypassable“,
- „anonym“ im rechtlichen Sinne,
- „immutable audit log“ oder „incident reporter“ als aktuelle Fähigkeit,
- jede Aussage, dass DFKI Nutzerinhalte erhält oder verarbeitet.

`scripts/check-docs.js` blockt mehrere dieser Phrasen; die Claim-Matrix ist die
autoritative Aufzeichnung.

## 8. Erbetene Entscheidungen

Jede Frage hat eine empfohlene Antwort und eine Auswirkung, falls sie sich ändert.

| # | Frage | Empfehlung | Auswirkung |
|---|---|---|---|
| 1 | Ist die Verantwortlicher-/Auftragsverarbeiter-Beschreibung in `PRIVACY.md` §1 und §4 akzeptabel, da alle Inhaltsverarbeitung lokal ist und DFKI nichts erhält? | Bestätigen, dass DFKI Verantwortlicher für die Extension-Distribution ist, nicht für Nutzerinhalte | Ändert den Policy-Wortlaut und DPIA-Abschnitt 2 |
| 2 | Ist der DPIA-Entwurf ausreichend, oder ist vor dem Pilot eine formale DPIA erforderlich? | Den Entwurf als DPIA-Aufzeichnung behandeln und mit Bedingungen freigeben | Eine formale DPIA kostet Review-Zeit und eine Konsultationsentscheidung |
| 3 | Sind die Audit-Retention-Defaults (90 Tage, 10.000 Events) für Enterprise-Deployments akzeptabel, oder muss der Kunde entscheiden? | Defaults behalten; Policy-Override erlauben und per-Tenant-Entscheidungen dokumentieren | Ändert Defaults, UI-Text und den DPIA-Nachtrag |
| 4 | Ist die Art.-9-Behandlung akzeptabel: nur lokale Verarbeitung, keine Übertragung an DFKI, der Nutzer entscheidet, was weitergeht? | Mit der Warnung akzeptieren, dass der AI-Provider ein separater Verantwortlicher bleibt | Erfordert stärkere Warnungen oder Feature-Limits bei Ablehnung |
| 5 | Ist die Formulierung „assistiv, nicht compliant“ ausreichend für Kundenmaterial und öffentliche Aussagen? | Akzeptieren; die Claim-Matrix als Review-Aufzeichnung behalten | Marketing- und Vertriebsmaterial müssen erneut reviewt werden |
| 6 | Muss jeder Enterprise-Tenant einen DPIA-Nachtrag erhalten, der seine eigenen Retention-, SIEM- und Policy-Entscheidungen abdeckt? | Ja für Tenants, die Weiterleitung aktivieren oder Retention ändern | Fügt ein per-Tenant-Template und einen Review-Schritt hinzu |
| 7 | Ist das OS-Keystore-Design akzeptabel: DPAPI-Blob im Envelope, Keychain-/libsecret-Eintrag per Key-ID, Passphrase-Fallback? | Akzeptieren; die Vertrauensgrenze gleicher Nutzer dokumentieren | Ändert Vault-Design und Migration |
| 8 | Ist die implementierte Opt-in-SIEM-Weiterleitung für Piloten akzeptabel: metadata-only Schema, Managed Policy, Standard aus, host-seitiger Bearer- oder mTLS-Webhook (ADR 0021), größenbegrenzter Spool mit Gap-Marker, Kill-Switch, Custody Datei+ACL? | Für Piloten mit per-Tenant-DPIA-Nachtrag akzeptieren; mTLS-Custody-Grenzen (gleicher Nutzer) und fehlende Spool-Verschlüsselung ausdrücklich bestätigen | Eine Ablehnung blockiert Piloten, die Audit-Events zentral ingestieren; HSM/TPM und Spool-Verschlüsselung wären als eigene Pakete nachzuziehen (E1/E6) |

## 9. Sign-off-Aufzeichnung

Von den Reviewern auszufüllen. Eine Unterschrift hier ist eine Entscheidung zu diesem
Snapshot, keine Zertifizierung des Produkts.

| Rolle | Name | Datum | Entscheidung | Bedingungen / Follow-ups |
|---|---|---|---|---|
| Datenschutzbeauftragter | | | ausstehend | |
| Rechts-/Datenschutzberatung | | | ausstehend | |
| Product Owner | | | ausstehend | |
| Engineering Owner | | | ausstehend | |

## 10. Nach dem Sign-off

Die bereits bekannten und verfolgten Engineering-Follow-ups:

- SIEM-mTLS ist implementiert (ADR 0021); CEF/OCSF-Formate bleiben ein separates
  Review vor der Aktivierung für Tenants, die sie verlangen (INT-2). Der
  Incident-Reporter bleibt ein separates Design, DPIA und Review vor der
  Implementierung (ADR 0007).
- Multi-Version-Regel-Rollback: P1-Arbeit am Rule-Lifecycle. Signing-Key-Rotation ist implementiert (`docs/security/rule-signing.md`).
- Real-Account-ChatGPT-Smoke-Test: Punkt der Pilot-Checkliste, keine Code-Änderung.
- Per-Tenant-DPIA-Nachtrag-Template, falls Entscheidung 6 „ja“ ist.

## 11. Wie die Evidenz reproduziert wird

```bash
npm test
npm run test:coverage
npm run test:rust
cd native-messaging-host && go test ./...
npm run check:docs
npm run check:privacy-boundary
```

Der Windows-Installer-Test läuft im Company-Secrets-Workflow auf
`windows-latest`. Der DAST-Harness läuft in CI; siehe `docs/security/sast-dast.md`.
