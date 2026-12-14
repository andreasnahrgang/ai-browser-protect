<!-- doc-face: internal -->

# Company Secrets – Leitfaden

Stand 2026-12-12 · Deutsche Fassung · Gilt für die Enterprise-Auslieferung

Company Secrets ist die zentrale Ebene für Firmenregeln und deren
Lebenszyklus. Sie ist das Herzstück der Enterprise-Auslieferung: Regeln werden
nicht lokal von Hand gepflegt, sondern signiert bereitgestellt, kontrolliert
freigegeben und nachvollziehbar auditiert.

## Begriffe

| Begriff | Bedeutung |
| --- | --- |
| Company Pack | Gebündelte Firmenregeln mit Manifest |
| Company Rule Bundle | Signiertes Regelbündel |
| Admin Policy | Lokale Administrator-Konfiguration |
| Managed Policy | Zentral verteilte Konfiguration der Organisation |
| Fleet Status | Statusmeldung eines Geräts an die Verwaltung |
| NMH | Native Messaging Host – signiert und prüft Regeln |

## Komponenten im Code

| Bereich | Dateien |
| --- | --- |
| Datenmodell und Policy | `src/shared/company-secrets.ts`, `company-rule-bundle.ts`, `company-rule-schema.ts`, `admin-policy.ts`, `managed-policy.ts`, `rule-diagnostics.ts` |
| Hintergrund und Lifecycle | `src/background/company-secrets-sync.ts`, `company-secrets-lifecycle.ts`, `fleet-status.ts`, `message-router.ts`, `settings-reaction.ts`, `service-worker.ts` |
| Detektion | `src/offscreen/offscreen.ts`, `src/offscreen/wasm-bridge.ts`, `crate/src/regex_recognizers.rs` (Company Rules) |
| Oberfläche | `src/options/rules-model.ts`, `options-model.svelte.ts`, `components/CompanyPackCard.svelte`, `components/CompanySecretsDevCard.svelte`, `ManagedPolicyNotice.svelte`, `src/popup/models/protection-model.ts`, `src/content/review-overlay-controller.ts` |
| Signierung und Enterprise | `native-messaging-host/` (u. a. `rules_test.go`), `cmd/sign-rules/main.go`, `packs/` |

## Datenfluss

1. Regeln werden als Pack erstellt und als Bundle signiert.
2. Das Bundle wird in der Organisation verteilt (Intune, MSI oder
   Offline-Bundle).
3. Der NMH prüft die Signatur, bevor Regeln an die Extension gehen.
4. Die Hintergrundlogik synchronisiert den Stand und meldet ihn an die
   Verwaltung (Fleet Status).
5. Die WASM-Engine wendet die Company Rules bei der Erkennung an.
6. Änderungen werden metadata-only auditiert; ein SIEM-Versand ist opt-in.

## Sicherheitseigenschaften

- **Signierte Bundles (Ed25519):** Regeln werden nur aus vertrauenswürdigen,
  signierten Quellen übernommen.
- **Schema v2:** Versioniertes Regelformat.
- **Schlüsselrotation:** Signaturschlüssel können gewechselt werden.
- **Vier-Augen-Freigabe:** Änderungen durchlaufen einen kontrollierten
  Lebenszyklus.
- **Rollback:** Ein bekannter Stand kann wiederhergestellt werden.
- **Kill-Switch:** Regeln können zentral gestoppt werden.
- **Metadata-only Audit:** Hash-Kette und HMAC; keine Originalwerte.
- **SIEM-Spool:** opt-in, Versand an ein SIEM.
- **Fail-closed Paste-Gate:** Bei Unsicherheit wird nicht durchgelassen.

## Baseline (Managed Policy, 2026-12-14)

`companySecrets.baseline` wählt den generischen Konzept-Satz: `none`,
`core10` (Standard) oder `extended20`. Der Filter läuft über
`filterRulesByBaseline` in `src/shared/company-secrets.ts`:

- Regeln mit ID-Präfix `cs-` sind Baseline-Konzeptregeln. `none` entfernt sie,
  `core10` behält die zehn Kernregeln, `extended20` alle zwanzig.
- Regeln ohne `cs-`-Präfix – Identifier wie `project-code` und Kundenregeln –
  passieren den Filter immer. Der Präfix ist für die Baseline reserviert;
  Kundenregeln sollten ihn nicht verwenden.
- Gefiltert wird beim Anwenden, nicht beim Cachen: Der Cache hält den vollen
  Satz, damit ein Baseline-Wechsel ohne neuen Sync wirkt.
- Die Options-Seite (Karte „Company Secrets (Dev)“) zeigt den Selektor. Bei
  gesetzter Managed Policy ist er gesperrt; im Demo-Betrieb schreibt er nach
  `chrome.storage.sync` unter `companySecretsConfig`, und
  `settings-reaction.ts` wendet die gecachten Regeln neu an.
- Severity: `high` sperrt den Treffer im Review-Overlay; `medium` und `low`
  bleiben Review. `companySecrets.enforceSeverity: "medium"` kann `medium`
  zusätzlich sperren.

Die 20 Konzeptregeln liegen als Inline-Beispiele unter
`examples/company-secrets/` (`concepts-core10.rules.json`,
`concepts-extended20.rules.json`, `corpus.json`, `README.md`). Ein signierter
Konzept-Pack existiert noch nicht; er braucht den Offline-Signaturschlüssel des
Release Engineering und ist offen (siehe
[Baseline-Review](../release/company-secrets-baseline-review.md)). Der
signierte Starter-Pack bleibt unverändert bei zehn Identifier-Regeln. Ein
Komponententest für die Options-Karte fehlt; die Abdeckung läuft über
`npm run check:svelte` und die Jest-Suite.

## Deployment und Betrieb

1. Schlüssel erzeugen und sicher verwahren (KMS oder HSM empfohlen).
2. Regel-Packs erstellen und signieren (`cmd/sign-rules`).
3. Managed Policy definieren und per Intune/macOS/Linux verteilen.
4. NMH installieren und die Signaturprüfung verifizieren.
5. Audit und optionalen SIEM-Versand konfigurieren.
6. Notfall- und Rotationsverfahren dokumentieren und üben.

## Verifikationsstand

| Aussage | Evidenz |
| --- | --- |
| Schema, Bundle, SIEM, Admin-/Managed Policy, Sync, Packs | 10 Testsuiten, 124 Tests, grün |
| Baseline-Filter und Managed-Policy-Feld | `src/shared/company-secrets.ts::filterRulesByBaseline`; `src/shared/managed-policy.ts` (Baseline-Enum); `tests/shared/managed-policy.test.ts`; `tests/background/company-secrets-sync.test.ts` (core10/extended20/none, Reapply, Severity-Counts) |
| Code-Orte für Lifecycle, Signierung, UI, Engine | Dateiinventar (siehe Tabelle) |
| Vier-Augen, Rotation, Rollback, Kill-Switch | dokumentiert und im Code vorhanden; nicht Zeile für Zeile durchgespielt |
| Deployment über Intune/MSI/Offline | dokumentiert; nicht Teil der lokalen Tests |

Nicht verifiziert sind damit: vollständige kryptografische Prüfung der
Schlüsselverwaltung, reale Multi-Geräte-Flottenabläufe und ein Live-SIEM.

## Fehlersuche

| Symptom | Mögliche Ursache | Prüfung |
| --- | --- | --- |
| Pack wird nicht übernommen | Signatur ungültig oder Schlüssel unbekannt | NMH-Log und Trust Store prüfen |
| Regeln veraltet | Sync nicht gelaufen | Fleet Status und Sync-Log prüfen |
| Änderung nicht wirksam | Vier-Augen-Freigabe offen | Lifecycle-Status prüfen |
| Erwarteter Kill-Switch fehlt | Policy nicht verteilt | Managed Policy auf dem Gerät prüfen |
| SIEM erhält keine Events | Opt-in aus oder Spool voll | Konfiguration und Spool prüfen |

## Referenzen

- `docs/security/rule-signing.md`, `rule-lifecycle.md`, `rule-distribution.md`,
  `kill-switch.md`, `policy-admin.md`, `audit-log.md` (Dokumente der
  Sicherheitsreihe)
- `docs/security/enterprise-deployment-and-abuse-prevention.md`
- `docs/DEPLOYMENT_B2B.md`
- `docs/user/nutzer-admin-leitfaden.md`

## Code-Belege (geprüft 2026-12-12)

| Aussage | Beleg |
| --- | --- |
| Ed25519-Signaturen für Packs | `native-messaging-host/policy_loader.go:4` (crypto/ed25519); `contract_golden_test.go:149-170`; `pack_source_test.go:31,73` |
| Signaturprüfung ist Pflicht | `native-messaging-host/pack_source.go:42`; Operator-Prüfung `main.go:38-41` (`-verify <pack> [-keys <dir>]`) |
| Kill-Switch stoppt Regeln und SIEM | `src/background/company-secrets-lifecycle.ts:24,46,49-51` |
| Rollback auf last known good | `src/background/company-secrets-sync.ts:163-171` (`rollbackCompanyRules`) |

Nicht belegt: Hash-Kette/HMAC im Audit-Log (kein Treffer unter diesem Suchmuster in `audit-log.ts`), Vier-Augen-Prozess und Schlüsselrotation im Detail.

## Code-Belege, Nachtrag (geprüft 2026-12-12)

| Claim | Beleg | Status |
| --- | --- | --- |
| Audit-Hash-Kette + HMAC | `src/shared/audit/audit-log.ts::hmacHex` (Z. 113), `canonicalAuditCheckpoint` (Z. 389); `scripts/audit-verify.js::hmacHex` (Z. 23) | belegt |
| Schlüsselrotation (mehrere Keys, Overlap) | `native-messaging-host/rules.go` `rulesPublicKeyBase64` (Z. 29), `rulesPublicKeysBase64` (Z. 36); `rules_test.go::TestLoadRulesAcceptsRotationOverlap`; Runbook `docs/security/rule-signing.md` | belegt |
| Vier-Augen-Lebenszyklus | `src/shared/rule-lifecycle.ts::applyRuleTransition` (Z. 146); `docs/security/rule-lifecycle.md` („Rule lifecycle and four eyes") | belegt auf Lebenszyklus-Ebene; kein Quorum-/Multisig-Symbol gefunden |
| Kill-Switch | `src/shared/managed-policy.ts::applyKillSwitchLock` (Z. 456); `src/background/company-secrets-lifecycle.ts` (Z. 24, 46, 49-51); `examples/sample-tenant/policy-kill-switch.json` | belegt |
| Rollback | `src/background/company-secrets-sync.ts` `rollbackCompanyRules()` (Z. 163-171) | belegt |
| SIEM-Spool opt-in | `src/background/siem-export.ts::exportAuditBatchToSiemHost` (Z. 23), `SiemExportResult` (Z. 17); `src/shared/managed-policy.ts::normalizeSiem` (Z. 231); `native-messaging-host/main.go` `siemSend` (Z. 35), `siemSpoolPathOverride` (Z. 32); `protocol.go` `Request.Siem` (Z. 41); `message-types.ts::SiemConfig` (Z. 382) | belegt |
| Ed25519-Signatur + Pflichtprüfung | `native-messaging-host/policy_loader.go` (crypto/ed25519), `main.go` `-verify` (Z. 38-41), `pack_source.go` (Z. 42) | belegt |

Nachtrag 2 (gleiches Datum):

| Claim | Evidenz | Status |
| --- | --- | --- |
| Schema v2 | `native-messaging-host/rules/validation.go::Bundle.SchemaVersion` Z. 66; `native-messaging-host/rules.go::LoadedRules.SchemaVersion` Z. 48; `native-messaging-host/protocol.go::Response.SchemaVersion` Z. 58; `native-messaging-host/fleet/status.go::Snapshot.SchemaVersion` Z. 29 | belegt (Schemasfeld und Validierung) |
| Fail-closed Paste-Gate | `src/content/paste-interceptor.ts::PasteInterceptor.failClosed` Z. 98, `setFailClosed` Z. 140; `src/content/content-script.ts::onFailClosedBlocked` Z. 649; `native-messaging-host/fleet/status.go::Snapshot.FailClosed` Z. 50 | belegt |
| Intune/MSI-Verteilung | `native-messaging-host/rules/validation.go` Fehlertext „rule %s source %q is not intune" (Intune als Regelquelle); `native-messaging-host/test-msi.ps1` (`Invoke-Msiexec` Z. 55, `Dump-MsiexecLogs` Z. 69, `Assert-Condition` Z. 38) | Intune-Quelle und MSI-Testscript belegt |

Offline-Bundle bleibt in diesem Batch unbelegt. Die Belegtiefe ist unterschiedlich (Test, Symbol oder Zeile); Marketing-Aussagen sollten sich auf die Spalte „Status" stützen.
Vier-Augen ist über den Lebenszyklus und die Doku belegt, aber ohne eigenes Quorum-/Multisig-Control.

## Voll-Datei-Verifikation (2026-12-12)

Drei unabhängige Lanes haben die genannten Dateien vollständig gelesen (nicht nur Symbole) und jeden Verzweigungspfad geprüft. Verdicts: PROVEN / QUALIFIED / NOT PROVEN. Lane 2 (Audit/SIEM) folgt nach Rückkehr.

### Lane 1 – Signatur, Rotation, Rollback, Kill-Switch

| Claim | Verdict | Befund |
|---|---|---|
| Ed25519-Signatur vor jedem Laden; ungültige Signatur wird abgelehnt | **QUALIFIED** | Verifikation vor dem Laden und Ablehnung bei ungültiger Signatur (`rules.go:82-84`, `policy_loader.go:98-100`). Ohne eingebetteten Schlüssel akzeptiert der Entwicklungsmodus aber unsignierte Legacy-Regeln; Packs und Remote immer signiert. Der Legacy-Pfad parst/validiert vor der Signaturprüfung. |
| Mehrere Trusted Keys für Rotations-Overlap | **PROVEN** | Keyring (`rulesPublicKeysBase64`), `TestLoadRulesAcceptsRotationOverlap`, `pack_source_test.go`. |
| `rollbackCompanyRules` stellt Known-Good wieder her | **QUALIFIED** | Happy Path funktioniert; fehlender Cache wirft einen klaren Fehler; korrupter Cache nicht behandelt; kein Produktionsaufrufer. Ein leerer erfolgreicher Sync überschreibt den Known-Good-Cache mit `[]` (`company-secrets-sync.ts:278`), Rollback wirft danach. |
| Kill-Switch stoppt Company Secrets und SIEM | **PROVEN** | Lifecycle-Gates (`company-secrets-lifecycle.ts`); SIEM-Unterdrückung hat keinen direkten Test. |

Restrisiken: unsignierte Annahme ist absichtlich (Dev-Modus); Rollback ist nicht verdrahtet; Kill-Switch/SIEM nur teilweise getestet.

### Lane 3 – Paste-Gate, Schema v2, Vier-Augen

| Claim | Verdict | Befund |
|---|---|---|
| Paste-Gate ist auf jedem Fehlerpfad fail-closed | **NOT PROVEN** | Fail-closed gilt für die Ziel-Verifikation. Drei Detektionspfade pasten jedoch das Original: `waitForReady`-Fehler (`paste-interceptor.ts:307-309`), Antwort ohne `PII_RESULT` (`:359`), generischer catch (`:397`). Kein Timeout auf dem Detektionspfad (`offscreen-lifecycle.ts` ohne Deadline); `failClosed` ist Default `false`; IME-Eingabe bleibt im assistiven Modus ungeprüft. Einige Pfade sind absichtlich („user isn’t stuck“) und getestet. |
| Schema v2 validiert Bundles und lehnt unbekannte Versionen ab | **PROVEN (qualified)** | `ValidateBundle` akzeptiert 0/1/2 (0/1 werden auf 2 migriert), lehnt unbekannte Versionen ab, prüft MaxRules, doppelte IDs, doppelte Detection-Keys und jedes Regel-Feld auch bei disabled; Tests in `validation_test.go`. Einschränkung: `schemaVersion` ist `omitempty` (fehlend = Legacy), unbekannte JSON-Felder werden ignoriert, ein leeres v2-Bundle passiert, `Parse` validiert nicht. |
| Vier-Augen-Lebenszyklus wird erzwungen | **PROVEN (qualified)** | `applyRuleTransition` erzwingt reviewer ≠ author und approver ≠ author/reviewer, die Zustandsmaschine und hash-chained Records via `verifyRuleLedger`; Tests in `rule-lifecycle.test.ts`. Einschränkung: Actor ist selbstdeklariert (`--actor`/`PG_ACTOR`), keine authentifizierte Identität; ein wiederholter Draft kann die Author-Prüfung umgehen; das Ledger wird vor dem Append nicht verifiziert; `publish`/`retire` haben keinen Actor-Constraint; es sind drei Actor-Strings, keine zwei unabhängigen Approver. |
| Quorum/Multi-Approver (zwei Menschen müssen zustimmen) | **existiert nicht** | 0 Treffer für `quorum`/`multisig`/`requiredApprovals`; ein `approve`-Schritt mit einem Actor; `development-plans-open-limits.md` führt Server-RBAC + Vier-Augen als offen. |

Restrisiken: fehlendes Detektions-Timeout (hängende Erkennung hält den Paste), fail-open bei Port-/Settings-/unbekannten Fehlern auch im Block-Modus, unauthentifizierte Approver-Identität.

## Voll-Datei-Verifikation: Audit-Log und SIEM (2026-12-12)

Dritte Lane; die Dateien wurden vollständig gelesen.

| Claim | Verdict | Kernbefund |
| --- | --- | --- |
| Audit-Einträge hash-verkettet | belegt | Kette plus Checkpoints in `src/shared/audit/audit-log.ts` (`canonicalAuditCheckpoint`) |
| HMAC-Schutz | QUALIFIED | `pg_audit_key` liegt im selben `chrome.storage.local` wie das Log (`audit-log.ts:33-34`; `docs/security/audit-log.md:29,120`) – kein separater Trust-Bereich |
| Verifier erkennt Manipulation | QUALIFIED | erkennt editierte Events, falschen Key und (bei erreichbarem Host) eine vollständige Löschung über den Anker; Reorder/Truncation nicht getestet; CLI kann chain-only, Extension-Verifier braucht den Key (`audit-log.ts:525-540`) |
| SIEM-Export opt-in, metadata-only | PROVEN mit Caveat | Opt-in/Kill-Switch (`siem-export.ts:24-25`, `company-secrets-lifecycle.ts:51-52`); Host spoolt/forwardet (`main.go:367-420`), Bearer (`siem/http.go:30`), Spool 0600 (`siem/spool.go:27,63`); Host prüft Metadata nicht selbst (`main.go:392`) |
| Keine Klartext-PII in Audit/SIEM | QUALIFIED | kein Freitextfeld (`audit/types.ts:5,73-108`), unbekannte Felder verworfen (`audit-log.ts:179`); Identifier-Felder nur per Regex begrenzt (`audit-log.ts:59-62`) |

Restrisiken: externes Anchoring speichert nur den Head im Host-Datenverzeichnis und ist durch Schreibzugriff darauf umgehbar (gelöschter Anker meldet `anchor-missing`); HMAC-Key liegt beim Log; der SIEM-Host vertraut der Extension; Test-Asymmetrie (keine Reorder-/Truncation-Tests). Claims 2, 3 und 5 sind nur im dokumentierten eingeschränkten Sinn belastbar.

Nicht ausgeführt: Testsuites und der dokumentierte Real-Browser-Check.

## Schlüssel- und Transportmodell (K3, 2026-12-13)

Zwei getrennte Vertrauensketten:

- **Release-Signatur:** signiert Produktartefakte (VSIX, Tarball, Container, SBOM). Die Schlüssel
  gehören zur Release-Pipeline.
- **Kunden-Regelsignatur:** signiert Company-Secrets-Bundles pro Unternehmen. Trust Root ist
  `native-messaging-host/trusted-keys/` auf dem Endpoint (Ed25519, keyId = SHA-256-Fingerprint),
  Rotation über Keyring-Überlappung, Revocation über `revoked.json`.

Dasselbe Bundle-Format (Schema v2) wird über mehrere Wege transportiert:

1. **Native Messaging Host (V1):** signiertes Bundle plus `.sig` im Host-Regelverzeichnis.
2. **Policy-Datei (V1–V3):** Managed Policy, Intune, MSI oder Offline-Bundle.
3. **Policy-Compiler (V4):** erzeugt die Gateway-/LiteLLM-Konfiguration aus der Policy.

Lebenszyklus: Entwurf → Vier-Augen → Signatur → Canary-Tenant → Rollout → Rollback → Kill-Switch.

Automatisch geprüft: `npm run check:keys` (keine privaten Schlüssel im Repo, Release-Oberflächen
referenzieren nicht den Company-Secrets-Trust-Root, Trust-Root vorhanden). Nicht automatisch
geprüft: KMS/HSM-Verwahrung, Vier-Augen-Durchsetzung und Canary-Prozess – organisatorische
Kontrollen.
