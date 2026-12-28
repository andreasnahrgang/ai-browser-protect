<!-- doc-face: evidence -->
# Claim-Matrix — Dokumentation vs. Implementierung

Zweck: Jede Enterprise- oder Compliance-Aussage in diesem Repository muss auf Code, einen Test oder ein verfolgtes Feature-Issue abbilden. Aussagen, die auf nichts abbilden, werden entfernt oder als geplant markiert.

| Feld | Wert |
|---|---|
| Snapshot | `aed940f` plus die Dokumentationsbereinigung in #19 |
| Datum | 2026-11-26 |
| Backfill | 2026-12-07, main `e70c54f`: Abschnitt „Unreleased capability claims“ nach #255–#258 ergänzt; 2026-12-14: Stufe-A-Bausteine nach ADR 0012 ergänzt, Paste-Verdrahtung nachgezogen |
| Legende | **OK** = implementiert und getestet · **PARTIAL** = teilweise implementiert · **MISSING** = nicht implementiert · **REMOVED** = nicht mehr behauptet · **CONTRADICTED** = Dokumentation widerspricht dem Code oder einem anderen Dokument |

Der Wächter `scripts/check-docs.js` lässt CI bei toten Links, veralteten Paketmanager-/Skript-Verweisen, unbelegten Zertifizierungsaussagen und einem handbearbeiteten Testbericht fehlschlagen.

## Aktuelle README-Aussagen

Jede öffentliche Aussage und ihre Evidenz. Das README ist die Marketing-Oberfläche; diese Tabelle ist die autoritative Aufzeichnung dessen, was es sagen darf.

| Aussage | Status | Evidenz |
|---|---|---|
| Lokale PII-Erkennung und -Ersetzung | **OK** | `src/shared/`, `src/content/`, `src/offscreen/`; Jest-Suite |
| Review-Overlay und lokale Wiederherstellung | **OK** | `src/ui/overlay/`, `src/ui/banner/`; Jest-Suite |
| Unterstützte Seiten und exaktes Origin-Matching | **OK** | `src/content/site-adapters/`, `src/shared/url-matching.ts`, `docs/security/url-matching.md` |
| Optionaler Identity-Vault mit sitzungsübergreifender Konsistenz | **OK** | `src/shared/identity-vault.ts`; `tests/shared/identity-vault.test.ts` |
| Vault-Verschlüsselung (Passphrase + OS-Keystore) | **OK** | `src/shared/crypto/`, `native-messaging-host/oswrap_*`, `docs/security/vault-encryption.md` |
| Managed Policy und Locks | **OK** | `src/shared/managed-policy.ts`, `schemas/managed-policy.json`, `docs/release/managed-policy-test-plan.md` |
| Firmenregeln über den NMH | **OK** | `native-messaging-host/`, Go-Tests, `native-messaging-host/README.md` |
| Least Privilege des Native Host | **OK** | ProgramData-ACL, optionales Rules-Service-Konto, Windows-Installationstest; `docs/security/least-privilege.md` |
| Fail-closed Paste-Gate | **OK (nur Paste)** | `src/shared/page-protection-status.ts`, `src/content/paste-interceptor.ts`, `docs/security/protection-status.md` |
| Lokales Audit-Log (nur Metadaten) | **OK** | `src/shared/audit/`, `scripts/audit-verify.js`, `docs/security/audit-log.md` |
| Absendergebundene Nachrichtenvalidierung | **OK** | `src/background/message-validation.ts` prüft `sender.id`, URL-Kontext und Payload-Form; `tests/background/message-validation.test.ts` |
| Regex-Sicherheit und ReDoS-Grenzen | **OK** | RE2-Engines, Pattern-/Rule-/Match-/Input-Caps, 50-ms-Budget für Firmenregeln, ReDoS-Korpus; `docs/security/regex-safety.md` |
| SAST und DAST | **OK** | Semgrep `p/default`-ERROR-Gate, Warning-SARIF, Playwright-Extension-Harness; `docs/security/sast-dast.md` |
| Teststrategie und Coverage-Gates | **OK** | Globale und modulweise Gates in `jest.config.js`, CI-Coverage, `docs/status/test-strategy.md` |
| Atomares Anwenden von Firmenregeln / LKG / Rollback | **OK** | Validierung des gesamten Bundles, LKG-Cache, expliziter Rollback, atomares WASM-Ersetzen; `docs/security/company-rule-bundles.md` |
| Firmenregel-Schema v2 und v1-Migration | **OK** | `src/shared/company-rule-schema.ts`, Go `loadRules`, Managed-Policy-Felder; `docs/security/company-rule-bundles.md` |
| Rule-Validierungs-CLI, Dry Run und Konflikterkennung | **OK** | `native-messaging-host/cmd/validate-rules`, `native-messaging-host/rules/`, synthetischer Korpus; `docs/security/rule-validation.md` |
| Signierte Firmenregeln und Schlüsselrotation | **OK** | Ed25519-Detached-Signaturen, schlüsselbewusstes `PG-SIG-1`-Format, Trusted-Key-Ring, `rulesKeyId`; `docs/security/rule-signing.md` |
| Flotten-Inventar für MDM | **OK** | Redigiertes per-user `status.json`, `REPORT_STATUS`/`GET_STATUS`, Whitelist-Validierung, Intune-Reader; `docs/security/fleet-inventory.md` |
| Policy-Admin-CLI und -Simulator | **OK** | `scripts/admin-cli.ts` validiert mit dem Extension-Validator; redigierter Diff; Beispiel-Tenant; CI-Smoke; `docs/security/policy-admin.md` |
| Von der Extension erzwungene signierte Policy-Bundles | **OK** | Host prüft Signatur/Key-ID/Ablauf/Rollback-Zähler; Extension validiert und wendet an, wenn Chrome-Managed-Policy fehlt; `docs/security/signed-policy.md` |
| Notfall-Kill-Switch | **OK** | `killSwitch` erzwingt Schutz aus, leert den Rule-Matcher und den Alarm und schreibt ein kritisches, metadata-only Audit-Event; `docs/security/kill-switch.md` |
| Rule-Lebenszyklus und Vier-Augen-Prinzip | **OK** | Draft/Review/Approve/Publish/Retire, getrennte Autor-/Reviewer-/Approver-Rollen, hash-verkettetes Ledger; `docs/security/rule-lifecycle.md` |
| Rule-Verteilung und Offline-Grace | **OK** | MDM inline, NMH lokal, NMH-HTTPS-Fetch mit Signatur; 168-Stunden-LKG-Cache; `docs/security/rule-distribution.md` |
| Rule-Diagnose und datenschutzsichere Trefferzähler | **OK** | Rule-IDs und ganzzahlige Zähler, letzter Sync/Fehlerzahl, lokale Options-Karte; `docs/security/rule-diagnostics.md` |
| Custom-Entity-Label für Firmenregeln | **OK** | Custom-Label Ende-zu-Ende durch Rust, Platzhalter, Overlay, Diagnose validiert; `docs/security/custom-entity-types.md` |
| Anzeige-Label für Firmenregeln | **OK** | `displayLabel` läuft über den Rule- und Span-Wire und rendert im Review-Overlay und in der Rule-Test-Konsole; `tests/shared/custom-entity-types.test.ts`; ADR 0010 Punkt 13 |
| Kontext-Eingrenzung und per-Rule-Allowlists | **OK** | Ende-zu-Ende erzwungen im Rust-Matcher, im Go-Host und in der Extension; Packs, die sie nutzen, müssen `minExtensionVersion` 0.6.0 deklarieren, geprüft durch den Pack-Checker; `crate/src/regex_recognizers.rs`, `native-messaging-host/packs/packs.go`, `tests/shared/company-rule-bundle.test.ts`; ADR 0010 Punkt 12 |
| Rule-Beispiele als semantisches Autoring-Gate | **OK** | Der Pack-Checker lässt eine Regel fehlschlagen, deren Beispiele nicht zu ihrem Pattern passen; `scripts/checks/check-company-packs.js`, `packs/fixtures/bad-examples.json`, `tests/scripts/check-company-packs.test.js` |
| Pack-Regel-Beispiele sind zellverträglich (Zell-Semantik-Gate) | **OK (Guard)** | Eine als TSV geschriebene positive Beispielzeile, die nur über Zellgrenzen hinweg matcht, wird als Fehler abgelehnt, weil der Zellmodus jede Zelle allein scannt; `scripts/checks/check-company-packs.js` (`cellSemanticsErrors`), `tests/scripts/check-company-packs.test.js`; ADR 0012 §3–§4 |
| Severity-getriebene Review-Durchsetzung | **OK** | Treffer von Firmenregeln mit hoher Severity bleiben ausgewählt und können nicht abgewählt, umgetypt oder verworfen werden; `companySecrets.enforceSeverity` erweitert die Sperre auf medium; `src/ui/overlay/overlay-model.ts`, `tests/ui/overlay-model.test.ts`; ADR 0010 Punkt 13 |
| Signierter Pack-Installer und Rollback | **OK** | `install-pack.ps1` legt den Pack und den `active.json`-Zeiger bereit; `install.ps1` bereitet einen signierten `RulesPath` automatisch vor; `build-intune.ps1` lässt ein Paket ohne den verifizierenden Schlüssel fehlschlagen; Windows-CI führt `test-install.ps1` aus; `docs/release/company-secrets-deployment.md` |
| Pack-Lebenszyklus-Audit-Events | **OK** | `pack.applied` / `pack.rejected` laufen über das hash-verkettete Audit-Log und die optionale SIEM-Weiterleitung mit kleingeschriebenen `PACK_`-Reason-Codes; `src/shared/audit/types.ts`, `tests/background/company-secrets-sync.test.ts`; `docs/security/audit-log.md` |
| Konfigurierbares Signed-Policy-Sync-Intervall | **OK** | `policySyncIntervalMinutes` (5–1440, Standard 60, policy-lockbar) ersetzt den hartkodierten 60-Minuten-Alarm; `tests/shared/managed-policy.test.ts`, `tests/background/service-worker-policy.test.ts`; `docs/security/kill-switch.md` |
| Enforcement-Modi und per-Site-Policy | **OK** | assistive/warn/block, exakte Host-Managed-Overrides, Policy-Locks, Audit-Gründe; `docs/security/enforcement-modes.md` |
| Bypass-Resistenz (Paste/Drop/IME/Kontextmenü) | **OK (nur diese Pfade)** | Capture-Phase Paste/Drop/beforeinput, warn/block, fail-closed; Tippen nur über die optionale Typing-Review (Standard aus; ADR 0020), direktes DOM-Einfügen bleibt außerhalb; `docs/security/bypass-resistance.md`, `docs/status/capability-matrix.md` |
| Rule-Test-Konsole | **OK** | Lokales synthetisches Beispiel durch den WASM-Matcher, kein Storage/Upload/Audit; `docs/security/rule-test-console.md` |
| Weitere Seiten und Policy-Custom-Domains | **OK (Grant per Origin, Enterprise-Build)** | Policy `customSites`, dynamische Registrierung nach einem per-Origin-User-Grant; Custom-Hosts nutzen den generischen Selektor-Adapter — `scripting` und optionale Host-Berechtigungen sind nur im Enterprise-Overlay; die vier Enterprise-Site-Adapter wurden entfernt, als #220 den Upstream-Scope von vier Hosts wiederherstellte; `docs/security/site-coverage.md` |
| Adapter-Health-Canary | **OK** | Lokale per-Host-Input-Prüfungen, Missing-Input-Audit, Options-Ansicht; `docs/security/adapter-health.md` |
| Browser/OS-Coverage-Matrix | **PARTIAL (Chromium; Linux+Windows in CI, macOS auf der Entwicklermaschine; Chrome/Edge manuell)** | CI-`dast`/`go`-Matrizen (Linux+Windows), Windows-Installer; gebrandete Chrome/Edge brauchen einen paketierten manuellen Smoke-Test; `docs/status/browser-os-matrix.md`, `docs/status/ci-minutes-budget.md` |
| Release-Artefakt-Signierung und SBOM | **OK** | Keyless-Sigstore-Bundles für ZIP und SBOM, CycloneDX-SBOM, SHA-256; `docs/release/verifying-artifacts.md` |
| Kein Netzwerk-Egress für Erkennung, Telemetrie oder Audit | **OK** | `scripts/check-privacy-boundary.js`; die Extension hat kein Regel-/Audit-Netzwerk-Primitiv; der optionale NMH-HTTPS-Regel-Fetch sendet nur Metadaten |
| SIEM-Weiterleitung (metadata-only, opt-in, über den NMH) | **OK (Enterprise-Build)** | `AUDIT_BATCH`-Protokoll + `siem`-Managed-Policy-Block (nur `enabled`/`authMode`; Endpoint/Token host-lokal, `src/shared/managed-policy.ts`), read-only Status-/Validierungs-Card via `GET_SIEM_STATUS`/`VALIDATE_SIEM_CONFIG` (`src/background/siem-status.ts`, `src/options/components/SiemStatusCard.svelte`), NMH-Spool und Webhook (`native-messaging-host/siem/`, `main.go`), Export-Cursor mit Gap-Marker (`src/background/siem-export.ts`); ADR 0007 Stufe 2a, host-seitiges mTLS nach ADR 0021 implementiert und getestet, Kundenpilot-Nachweis steht aus (`docs/security/siem-pilot.md`); CEF/OCSF bleiben offen; `docs/security/audit-log.md` |
| Incident-Reporter | **MISSING** | ADR 0007; nicht implementiert |
| OS-gewrappter Vault-Schlüssel / Idle-Auto-Lock | **OK** | DPAPI/Keychain/libsecret über NMH; Idle-Alarm im Hintergrund; #185 |
| Tippen (optionale Typing-Review, Standard aus) | **OK (opt-in)** | ComposerObserver/SendGate, ADR 0020, `src/shared/constants.ts:126`; offen: Autofill/Diktat/programmatische Inserts; `docs/status/capability-matrix.md` |
| IME | **TEILWEISE** | block verhindert, warn gedrosselt (1×/10 s), assistive erlaubt (`src/content/paste-interceptor.ts:352-375`, `handleBeforeInput`) |
| Datei-/Bild-Drop | **MISSING (Warnung, nicht geprüft)** | Drop mit `DataTransfer.files` zeigt nur eine sichtbare Warnung, ohne Block oder Scan (`src/content/paste-interceptor.ts:288-351`); Dateien bleiben außerhalb des Schutzes |
| Compliance-Zertifizierung (ISO, EU AI Act, KRITIS/BSI, SOC 2) | **MISSING** | Es existiert keine Zertifizierung, kein Auditbericht und keine Konformitätsbewertung |

## Aussagen aus dem 0.7.0-Changelog (README-/Store-Beförderung ausstehend)

Die README-/Store-Beförderung wird diese Changelog-Bullets auf das README und die Store-Oberfläche verschieben. Die Zeilen und die Evidenz existieren bereits, sodass die Beförderung der Aufzeichnung nicht vorauseilen kann. Bis zur Beförderung muss die externe Kommunikation sie als **geplant / nicht veröffentlicht** kennzeichnen.

| Aussage | Status | Evidenz |
|---|---|---|
| Offline-(Air-Gap)-Bundle-Assembler | **OK** | `npm run package:offline-bundle` (`scripts/package-offline-bundle.js`): Host-Staging, signierter Pack mit Trust Root, reviewte Extension-ZIP, per-Datei-`SHA256SUMS`, Offline-Install-README; Build-Workflow `extension_zip_url` |
| MSI-Paketierung des Native Host | **OK** | `native-messaging-host/build-msi.ps1` (WiX): stille Installation, Upgrade und Deinstallation via `msiexec`, gleiches ProgramData-Layout, Registry-Keys, Detection-Werte und Least-Privilege-ACLs wie `install.ps1`; der CI-Verify-Job übt die stillen Pfade; der Package-Job lädt das MSI neben die `.intunewin` |
| Offline-Pack-Verifier des Host | **OK** | `CompanySecretsHost.exe -verify <pack> [-keys <trust-root>]` führt dieselben Trust-Root-, Revocation- und Signaturprüfungen aus wie die Rules-Anfrage (`native-messaging-host/verify.go::runVerify`); JSON-Zusammenfassung, Urteil im Exit-Code |
| Pack-Rotation und Rollback-Drill | **OK** | Der Windows-Integrationstest deckt Pack-Rotation und den Endpoint-seitigen Rollback mit einem Timer ab, der das Ein-Stunden-Budget prüft; `docs/release/company-secrets-deployment.md` dokumentiert das gestaffelte Ring-Modell (Pilot, Ring 1, Ring 2, breit, Exit-Gates, Pinning) und das Rollback-Runbook |
| Migration von 0.5.0 auf den aktuellen Stand gepinnt | **OK** | `tests/migration/v0.5.0-storage.test.ts` (#75): ein vollständiger 0.5.0-Storage-Zustand (Einstellungen, Klartext-Vault, Feedback, Konversationsaufzeichnungen) lädt ohne Feldverlust; das Aktivieren der Vault-Verschlüsselung migriert Datensätze in die Envelope; ein Downgrade nach der Verschlüsselung ist als nicht unterstützt dokumentiert |
| ESLint-Korrektheits-Gate | **OK** | `npm run lint` ist in `validate.js ci` und `release-strict` verdrahtet; Formatierung bewusst außerhalb des Gates |
| Manifest-CSP-Invariante | **OK** | `tests/scripts/build-manifest.test.js` pinnt die Extension-CSP für beide Builds: nur lokale Skripte (`'self'` plus WASM), identisch im öffentlichen und im Enterprise-Manifest, nicht über das Enterprise-Overlay aufhebbar |
| DPO-Paket spiegelt SIEM-Stufe 2a; PRIVACY.md-Aussage zum Public Build | **OK (Doku; Entscheidung ausstehend)** | `docs/security/dpo-review-package.md` stellt opt-in, metadata-only, standardmäßig aus, host-seitigen Bearer- oder mTLS-Webhook (ADR 0021) fest; `PRIVACY.md` stellt fest, dass der Public-Store-Build keine Weiterleitung ausliefert; die DPO-/Rechtsentscheidung selbst bleibt Lücke #6 |
| Betriebsrat-Briefing | **OK** | `docs/security/betriebsrat-briefing.md` dokumentiert die überwachungsrelevanten Punkte für Arbeitnehmervertretungen vor einem Enterprise-Rollout |

## Strukturierte Inhalte — Stufe A (aktiv im Paste- und Drop-Pfad, auditiert 2026-12-28)

Paste- und Drop-Pfad lesen `text/plain` und `text/html` aus demselben Ereignis. Nur ein geparstes `<table>` nimmt den Zellpfad (Offscreen-Zellscan → Tabellen-Overlay → TSV); alles andere bleibt auf dem unveränderten Fließtextpfad, ein Fallback ist sichtbar gekennzeichnet. Die Bausteine sind Ende-zu-Ende verdrahtet und getestet und in beiden Pfaden aktiv, kein Feature-Flag (auditiert 2026-12-28: `paste-interceptor.ts:238-253,288-339`; `node scripts/checks/check-structured-tables.js` exit 0; `node tools/clipboard-spike/parse-sample.mjs --self-check` exit 0 (33 Fixtures); Jest 24 Suiten/287 Tests grün; siehe `docs/status/capability-matrix.md`); externe Kommunikation nennt den Scope.

| Aussage | Status | Evidenz |
|---|---|---|
| Zellweise Tabellen-Erkennung bei Paste/Drop (Stufe A) | **OK (Scope: Paste oder Drop mit `text/html`-Tabelle; reiner TSV-Text bleibt Fließtext; kein NER im Zellmodus)** | `src/content/paste-interceptor.ts` liest `text/html` in `handlePaste` und `handleDrop` und nimmt nur bei `kind === 'table'` den Zellpfad; Zellscan über `src/offscreen/offscreen.ts` und `src/offscreen/wasm-bridge.ts`; Tabellen-Overlay aus `src/ui/overlay/`; TSV-Ausgabe über `renderTableTsv`; `tests/content/structured-paste-e2e.test.ts`, `tests/content/drop-table-parity.test.ts`, `tests/content/table-review.test.ts`, `tests/content/review-overlay-controller.test.ts`, `tests/offscreen/offscreen-message-filter.test.ts`; ADR 0012 |
| Tabellen-Parser mit Caps und sichtbarem Fallback | **OK** | `src/content/structured/table-parser.ts` (2.000 Zeilen, 20.000 Zellen, 10.000 Zeichen pro Zelle, 200.000 Zeichen pro Tabelle); Caps im Parser, Fallback ohne Abschneiden; `tests/content/table-parser.test.ts`; ADR 0012 §5–6 |
| Zellweise Redaktion mit TSV-Round-Trip | **OK** | `src/content/structured/table-redaction.ts`; zellweise Freigabe ersetzt die ganze Zelle durch einen kanonischen Platzhalter, TSV quotet TAB/CR/LF/`"`; unvollständig geprüfte Zellen (`partial`/`skipped`) tragen einen Kommentar-Marker statt als clean zu gelten; `parseTsvTable` entfernt die Marker beim Round-Trip; `tests/content/table-redaction.test.ts` (inkl. partial/skipped-Marker-Round-Trip), `tests/content/review-overlay-controller.test.ts`; ADR 0012 §7–§8 |
| Tabellen-Invarianten als ausführbares Gate | **OK (Guard)** | `scripts/checks/check-structured-tables.js` prüft die ADR-Caps, den Fallback ohne Abschneiden, den Zellstatus (`complete`/`partial`/`skipped`), den TSV-Round-Trip und den Konformitätsfall; `tools/clipboard-spike/parse-sample.mjs --self-check` prüft 33 synthetische A1-Fixtures gegen `expected.json`; in `npm run check:docs` verdrahtet; `tests/scripts/check-structured-tables.test.js`; ADR 0012 §5–§8 |
| Cross-Core-WASM-Zellscan mit Status | **OK** | `detect_company_cells` in `crate/src/regex_recognizers.rs`, über die bestehende Offscreen-Bridge (`src/offscreen/wasm-bridge.ts`, `src/offscreen/offscreen.ts`); globales Zeitbudget, Status `complete`/`partial`/`skipped`, fehlendes Ergebnis = `skipped`; Rust-Tests, `tests/offscreen/offscreen-message-filter.test.ts`, `tests/content/table-review.test.ts`; ADR 0012 §7 |
| Grenze: nur Clipboard (Paste/Drop), keine Datei-Uploads, kein PDF-Redigieren | **OK (Grenze)** | ADR 0012 „Nicht Gegenstand“; `docs/security/bypass-resistance.md`; Paste- und Drop-Pfad lesen `text/plain` und `text/html` aus dem Clipboard-Ereignis, es gibt keinen File-Input-Hook und keine Datei-Redaktion |

## Company-Secrets-Baseline (2026-12-14)

| Aussage | Status | Evidenz |
|---|---|---|
| Auswählbare Company-Secrets-Baseline (`none`/`core10`/`extended20`, Standard `core10`) | **OK** | `src/shared/company-secrets.ts::filterRulesByBaseline` filtert nur Regeln mit `cs-`-Präfix; der Cache bleibt ungefiltert, gefiltert wird beim Anwenden; `tests/shared/managed-policy.test.ts`, `tests/background/company-secrets-sync.test.ts` (Default, extended20, none, Reapply, Severity-Counts) |
| 20 Konzeptregeln als Inline-Managed-Policy-Beispiele mit Korpus-Gate | **OK (Beispiele)** | `examples/company-secrets/concepts-core10.rules.json`, `concepts-extended20.rules.json`, `corpus.json`; `npm run check:company-concepts` (`scripts/checks/eval-company-concepts.js`) wertet 20 Leak- und 20 saubere Sätze aus und verlangt 20 TP / 0 FP / 0 FN |
| Signierter Konzept-Pack | **MISSING (geplant/offen)** | Noch kein signierter Pack; er braucht den Offline-Release-Signaturschlüssel, einen Pack-Versionssprung und eine CI-Gate-Entscheidung (O1 in `docs/release/company-secrets-baseline-review.md`). Der signierte Starter-Pack bleibt bei 10 Identifier-Regeln |
| Severity-Mapping der Baseline | **OK** | `high` sperrt im Review-Overlay, `medium`/`low` bleiben Review; `companySecrets.enforceSeverity: medium` erweitert die Sperre; `src/ui/overlay/overlay-model.ts` |

## Korrigierte Dokumentationsaussagen

Der Phase-0-Snapshot fand falsche Aussagen im alten README, in `docs/ARCHITECTURE.md` (internes, nicht versioniertes Dokument) und in `docs/DEPLOYMENT_B2B.md`. Beide liegen im Haupt-Checkout, nicht im getrackten Repo; jede gefundene Aussage wurde korrigiert oder aufgelöst. Das ist mit jeder Aussage geschehen.

| Frühere Aussage | Auflösung | Evidenz |
|---|---|---|
| „Enterprise-grade“, „KRITIS/BSI-compliant“, „EU AI Act high-risk ready“ | **REMOVED** | Das README stellt jetzt beta, assistiv, kein Compliance-Produkt fest; `check-docs` blockt die Formulierungen |
| Links auf `docs/ENGINE_API.md`, `docs/TRAINING_GUIDE.md`, `docs/DEPLOYMENT.md`, `docs/SBOM.md`, `docs/TROUBLESHOOTING.md` | **REMOVED** | Tote Links gelöscht; das README verlinkt nur existierende Dateien; `check-docs`-Link-Gate |
| Verwendung von `pnpm`, Git LFS, `pnpm run sbom`, `delivery:edge` | **REMOVED** | Das README nutzt npm und echte Skripte; `check-docs` blockt veraltete Verweise |
| „983 tests, 100 % green“ und ein handschriftlicher Coverage-/Sign-off-Bericht | **REMOVED** | `TEST_REPORT.md` wird von `npm run test:report` erzeugt; keine Coverage-/Performance-/Compliance-/Sign-off-Abschnitte |
| „Non-bypassable human oversight“ | **REMOVED** aus öffentlichen Docs | Das Produkt fängt Paste, Text-Drag&Drop und strukturierte Tabellen im Drop-Pfad ab; Tippen nur über die optionale Typing-Review (Standard aus; ADR 0020), Datei-/Bild-Drop (nur Warnung, nicht geprüft) und direktes DOM-Einfügen bleiben offen; siehe `docs/status/capability-matrix.md` |
| „Immutable audit log“ | **REMOVED** | Ersetzt durch „tamper-evident hash chain with HMAC checkpoint; no external anchoring“ |
| „OS-level encryption (DPAPI / Keychain)“ | **OK** | AES-256-GCM mit passphrase-gewrapptem Schlüssel und optionalem DPAPI/Keychain/libsecret-Wrap über NMH; #185 |
| Intune OMA-URI `.../Extensions/{EXTENSION_ID}/companySecrets` | **REMOVED** | Das README dokumentiert den `3rdparty.extensions.<id>`-Namespace und sagt, dass Intune Registry-Werte über Plattform-Skript/Custom-OMA-URI schreiben muss |
| SIEM-Forwarder, Incident-Reporter, signierte CRX/SBOM als Deployment-Fakten | **REMOVED** | README und ADR 0007 markieren sie als nicht implementiert |
| MIT-Lizenz | **RESOLVED** | ADR 0009 hält das Repository unter Apache-2.0; README, `package.json`, `LICENSE` und `NOTICE` stimmen überein |

## Offene Widersprüche und Lücken

| # | Aussage / Lücke | Status | Auflösung |
|---|---|---|---|
| 1 | SIEM-Weiterleitung, Batching, Retry, Spool, Kill-Switch | **OK** | ADR 0007 Stufe 2a/2b: `native-messaging-host/siem/`, `src/background/siem-export.ts`; host-seitiges mTLS nach ADR 0021 implementiert und getestet, Kundenpilot-Nachweis ausstehend (`docs/security/siem-pilot.md`) |
| 2 | Abfangen von Tippen (opt-in), IME (teilweise) und Drag-and-Drop (Text und strukturierte Tabellen ja, Datei nein) | **GEMISCHT** | siehe `docs/status/capability-matrix.md`: Tippen OK (opt-in, Standard aus), IME TEILWEISE, Text-/Tabellen-Drop OK, Datei-Drop MISSING |
| 3 | Signierte CRX- und SBOM-Release-Artefakte | **OK** | ZIP + SBOM signiert mit keyless Sigstore, SHA-256, CycloneDX-SBOM; CRX-Signierung bleibt beim Chrome Web Store oder beim selbst gehosteten Schlüssel |
| 4 | `CHANGELOG.md` endet bei öffentlichem 0.5.0 und erwähnt B2B-Änderungen nicht | **PARTIAL** | Das Changelog des Arbeits-Repos trägt jetzt 0.6.0 mit den B2B-Änderungen; das öffentliche Repo endet weiterhin bei 0.5.0 bis zum kuratierten öffentlichen Push (`docs/developer/releasing.md`) |
| 5 | Real-Account-ChatGPT-Smoke-Test | **PARTIAL** | Automatisierter Test 6 deckt die Policy-Regression ab; der Real-Site-Smoke-Test bleibt in der Pilot-Checkliste |
| 6 | DPO-/Rechts-Freigabe für Vault-Verschlüsselung und Datenschutz-Docs | **PARTIAL** | Review-Paket vorbereitet (`docs/security/dpo-review-package.md`); DPO-/Rechtsentscheidung ausstehend unter #23 |

## Regeln für neue Dokumentation

1. Jede Aussage über Sicherheit, Datenschutz, Compliance oder Testergebnisse muss auf Code, einen Test oder ein verfolgtes Issue verlinken.
2. „Compliant“, „certified“, „guaranteed“, „non-bypassable“ und „100 %“ sind nur mit einem verlinkten Evidenz-Artefakt erlaubt, oder in einem klar verneinten Satz.
3. Referenzierte Dateien und Skripte müssen existieren. CI schlägt bei toten Links und fehlenden npm-Skripten fehl.
4. `TEST_REPORT.md` wird erzeugt, niemals handbearbeitet.
5. Geplante Funktionalität ist als **planned** oder **not implemented** gekennzeichnet und mit ihrem Issue verlinkt.
