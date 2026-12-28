<!-- doc-face: evidence -->
# Kritische Marketing-Claim-Matrix — Kommunikation am Markt und Zielgruppen

| Feld | Wert |
|---|---|
| Datum | 2026-12-07 |
| Basis | Privacy Guardrail 0.7.0 (Release-Vorbereitung, Stand vor dem kuratierten Public-Push), Public-Beta-Status; Zeilen 19–26 spiegeln die 0.7.0-Changelog-Fähigkeiten aus #255–#258 |
| Status | Operative Kommunikations-Leitlinie; kein Belegdokument |
| Verbindliche Quelle | `docs/status/claim-matrix.md` ist die autoritative Belegzuordnung. Diese Matrix übersetzt sie in Kommunikation — im Zweifel gewinnt die Claim-Matrix. |
| Harter Rahmen | `scripts/check-docs.js` blockt tote Links, unzulässige Zertifikats-Formulierungen und unbelegte Superlative; `docs/release/**` verbietet das bloße Wort „compliant" |
| Rollenverteilung | Diese Matrix sagt *was gesagt werden darf*; die Claim-Matrix sagt *was wahr ist* |

## 1. Zielgruppen

| Zielgruppe | Rolle im Kaufprozess | Schmerz | Was sie hören will | Wo ansprechen |
|---|---|---|---|---|
| **Datenschutzbeauftragte (DPO/DSB)** | Gatekeeper, oft Erstkontakt | LLM-Paste ist ein unbeaufsichtigter Datenabfluss; Nachweispflicht | „Daten verlassen das Gerät nicht", Audit nur Metadaten, Human-in-the-Loop, DPO-Review läuft | Direktansprache, Pilot-Angebot, Fachartikel |
| **CISO / IT-Sicherheitsleitung** | Budget-Owner | Neue Exfiltration ohne DLP-Abdeckung; Shadow-AI | Enforcement-Modi, Severity-Lock (high nicht abwählbar), fail-closed Paste-Gate, SIEM-Metadaten, ehrliche Bypass-Grenzen | Direktansprache, Security-Briefing |
| **Intune-/IT-Admin** | Ermöglicher, Skeptiker | „Noch ein Tool, das ich rollen muss" | Zwei-Gleise-Intune (.intunewin + Forcelist), signierte Packs mit Rollback, Fleet-Inventory, Policy-Locks, ein Nachmittag Aufwand | Technische Docs, Deployment-Guide, Pilot-Begleitung |
| **AI-/Innovations-Verantwortliche** | interner Sponsor | Will LLM-Rollout *ermöglichen*, nicht blocken | Assistiver Modus statt Verbot; per-Site-Policy; „sichere Freigabe von Chat-Tools" | Pilot-Angebot, interne Roadmap-Decks |
| **Endanwender** | Nutzer, nicht Käufer | Angst vor Überwachung | „Assistiv, kein Keystroke-Logger; Overlay fragt dich, Audit speichert keine Inhalte" | Onboarding-Text im Pilot, Options-UI |
| **Anti-Zielgruppen** (aktiv abgrenzen) | — | — | KRITIS-Betreiber, die ein zertifiziertes Produkt einkaufen; Shops mit Firefox-Satzung; wer Typing-/DOM-Abdeckung verlangt | ehrlicher Ausschluss im Erstgespräch spart Pilote |

## 2. Kernbotschaften — Hierarchie

1. **USP, immer zuerst:** „Die Erkennung läuft lokal im Browser. Inhalte
   verlassen das Gerät nicht — Audit und Diagnose speichern nur Metadaten."
2. **Differenzierung:** „Der Mensch entscheidet vor dem Versand" —
   Review-Overlay, Severity-Lock für Hochrisiko-Firmendaten.
3. **Enterprise-Governance:** signierte Regel-Packs, Vier-Augen-Regel-Lifecycle,
   tamper-evidente Hash-Kette, opt-in SIEM-Metadaten.
4. **Rollout-Praktikabilität:** Intune zwei-Gleise, Kill-Switch, Fleet-Inventory.

**Elevator Pitch (DE):**
> „Privacy Guardrail ist eine Chromium-Extension für Unternehmen, die
> Mitarbeiter:innen den Umgang mit Chat-LLMs erlaubt, ohne dass
> Personendaten oder Firmengeheimnisse im Prompt landen. Die Erkennung läuft
> lokal — Inhalte verlassen das Gerät nicht; vor dem Einfügen erscheint ein
> Review-Overlay; Hochrisiko-Funde sind gesperrt. Rollout über Intune in
> einem Nachmittag, inklusive signierter Regel-Packs und Metadaten-Audit."

**Elevator Pitch (EN, Store/README-Sprache):**
> "A Chromium extension for organizations that allow chat-LLM use without
> leaking personal or company data in prompts. Detection runs locally —
> nothing leaves the device. A review overlay appears before the paste;
> high-severity findings cannot be skipped. Intune rollout in an afternoon,
> with signed rule packs and metadata-only audit."

## 3. Kritische Claim-Matrix

Legende: **OK** = belegt und kommunizierbar · **PARTIAL** = nur mit
geschriebener Einschränkung · **MISSING** = existiert nicht · **GEPLANT** =
Roadmap-Item mit Label. Beweis-Spalte verweist auszugsweise; vollständige
Zuordnung in `claim-matrix.md`. Zeilen 19–26 sind 0.7.0-Changelog-Fähigkeiten
(Belege in der Claim-Matrix-Sektion „Aussagen aus dem 0.7.0-Changelog") —
extern erst nach der README-/Store-Beförderung ohne Label kommunizierbar, bis
dahin nur mit „geplant/unveröffentlicht".

| # | Claim | Status | Beweis (Kurzform) | **Sag so** | **Sag niemals** | Zielgruppe |
|---|---|---|---|---|---|---|
| 1 | Erkennung läuft lokal, kein Egress | **OK** | `check-privacy-boundary.js`, keine Netzwerk-Primitives | „Erkennung läuft lokal im Browser" | „verschlüsselt in der Cloud verarbeitet" | alle |
| 2 | Audit/Diagnose nur Metadaten | **OK** | Hash-Kette, integer Hit-Counter, redigiertes `status.json` | „das Audit speichert keine Inhalte" | „vollständige Protokollierung" | DPO, CISO |
| 3 | Human-in-the-Loop-Overlay | **OK** | `overlay-model.ts`, Jest-Suite | „Review vor dem Einfügen" | „non-bypassable oversight" (verboten, s. #9) | alle |
| 4 | Signierte Company-Regel-Packs, Rollback | **OK** | Ed25519, `PG-SIG-1`, LKG-Cache, `install-pack.ps1` | „signierte Regel-Packs mit Rollback" | „unantastbare Regeln" | CISO, Admin |
| 5 | Severity-Enforcement | **OK** | ADR 0010 Pkt. 13, `overlay-model.ts` | „Hochrisiko-Funde sind gesperrt" | „verhindert jeden Leak" | DPO, CISO |
| 6 | Enforcement-Modi + per-Site-Policy | **OK** | assistive/warn/block, managed overrides | „drei Modi, pro Site verwaltbar" | „blockiert alles automatisch" | CISO, Admin |
| 7 | Fail-closed Paste-Gate | **OK (nur Paste/Drop/IME-Pfad)** | `bypass-resistance.md` | „fail-closed auf dem Paste-Pfad" | „nicht übergehbarer Schutz" | CISO |
| 8 | Tamper-evidente Audit-Kette | **OK** | HMAC-Checkpoint, `audit-verify.js` | „manipulationserkennbar (tamper-evident)" | „immutable", „unveränderlich" | DPO, CISO |
| 9 | Tippen (Typing-Review) | **OK (opt-in, Standard aus)** | `ComposerObserver`/`SendGate`, ADR 0020, `src/shared/constants.ts:126`, `docs/status/capability-matrix.md` | „Tippen ist nur mit aktivierter Typing-Review abgedeckt (Standard aus); Datei-/Bild-Drops sind offen." | jede Form von „non-bypassable", „lückenlos", „DLP-complete" | CISO |
| 9b | Direkte DOM-Inserts | **MISSING** | offen | „direktes DOM-Einfügen ist ausdrücklich außerhalb des Schutzbereichs — dokumentiert" | jede Form von „non-bypassable", „lückenlos", „DLP-complete" | CISO |
| 10 | „100 % Erkennung" | — (unmöglich als Beleg) | keine | „musterbasiert; False Positives/Negatives sind möglich; das Regelbeispiel-Gate senkt Authoring-Fehler" | „100 %", „alle Daten", „guaranteed" | alle |
| 11 | Zertifizierung / Konformität | **MISSING** | keine existiert | „Public Beta; kein Zertifizierungsprodukt; DPO-Review läuft (#23)" | „DSGVO-konform zertifiziert", „ISO-27001", „EU-AI-Act-ready", „BSI", „KRITIS-tauglich", „compliant" | alle |
| 12 | SIEM-Weiterleitung | **OK (Enterprise-Build, opt-in)** | `AUDIT_BATCH`, NMH spool, ADR 0007 | „opt-in, metadaten-only, über den Native Host" | „full-content SIEM feed" | CISO |
| 13 | Intune-Deployment | **OK** | `build-intune.ps1`, `.intunewin` (2,7 MB), Forcelist-Track (#254) | „zwei Gleise: Win32-App + Extension-Forcelist" | „MDM-agnostic one-click" | Admin |
| 14 | Browser-Abdeckung | **PARTIAL** | Chromium; Linux+Windows CI, macOS manuell | „Chromium (Chrome/Edge); Matrix in `browser-os-matrix.md`" | „works everywhere", Firefox-Support-Ankündigung ohne Datum | alle |
| 15 | Supported Sites | **OK (4 Hosts + customSites Enterprise)** | Upstream-Scope, `site-coverage.md` | „vier Chat-Hosts out-of-the-box; eigene Hosts per Policy im Enterprise-Build" | „schützt jede Webseite" (ohne Grant-Mechanik zu nennen) | CISO, Admin |
| 16 | „KI-gestützte Erkennung" | **PARTIAL** | lokale RE2-+NER-Pipeline | „muster- und NER-basiert, lokal im Browser" (Technik benennen) | „AI-powered document analysis", „LLM-basiert" | alle |
| 17 | „zellweise Tabellen-Erkennung beim Einfügen" (Stufe A) | **OK (Scope: Paste oder Drop mit text/html-Tabelle; kein NER im Zellmodus)** | ADR 0012; Paste- und Drop-Pfad lesen `text/html` und routen Tabellen über `parsePastedTable` (aktiv, kein Feature-Flag; auditiert 2026-12-28: `check-structured-tables` exit 0, 33 Fixtures, 24 Suiten/287 Tests grün) | „zellweise Tabellen-Erkennung beim Einfügen (Stufe A) — nur beim Einfügen von Tabellen, ohne NER im Zellmodus" | „Dokumenten-Scanner", „DLP für Dateien", „schützt Excel/Word/PDF" (heute) | alle |
| 18 | Test-Evidenz | **OK** | 1521/1521 Jest (Stand v0.6.0), Coverage-Gates, ESLint-Korrektheits-Gate (#255), SAST/DAST, Windows-Install-CI | „CI-gate-getestet; laufender Report wird generiert" | „100 % grün, handgeschriebenes Testat" (exakt der frühere Fehl-Claim) | CISO, Admin |
| 19 | Offline-Bundle (Air-Gap) | **OK (unreleased)** | `package:offline-bundle`, per-file `SHA256SUMS` | „luftspaltbare Auslieferung: Host-Staging, signierter Pack mit Trust-Root und geprüftes Extension-ZIP in einem Ordner mit Prüfsummen" | „ein Klick für jede Umgebung" | Admin, CISO |
| 20 | MSI-Installationspfad | **OK (unreleased)** | `build-msi.ps1`, msiexec-Silent-Pfade in CI getestet | „MSI: stille Installation, Upgrade und Deinstallation per `msiexec`, gleiche ACLs wie `install.ps1`" | „plattformübergreifender Installer" (Windows-only) | Admin |
| 21 | Offline Pack-Verifier vor dem Rollout | **OK (unreleased)** | `CompanySecretsHost.exe -verify`, `verify.go::runVerify` | „denselben Code, der den Pack später validiert, führen Sie vor dem Rollout aus — JSON-Summary, Urteil im Exit-Code" | „verhindert fehlerhafte Regeln vollständig" (prüft Vertrauen und Signatur, nicht Regel-Semantik) | Admin, CISO |
| 22 | Rollout-Ringe + Rollback-Drill | **OK (unreleased)** | Windows-Integrationstest mit Budget-Timer, Ring-Modell + Runbook im Deployment-Guide | „gestufter Rollout mit dokumentierten Exit-Gates; Rollback ist ein aktiver, geübter Schritt (Pointer zurücksetzen)" | „Rollback garantiert / nur ein Klick" | Admin, CISO |
| 23 | Migration von 0.5.0 | **OK (unreleased)** | `tests/migration/v0.5.0-storage.test.ts` | „0.5.0-Zustände laden ohne Feldverlust; Aktivierung der Vault-Verschlüsselung migriert die Datensätze in das Envelope" | „Downgrades jederzeit unterstützt" (nach Verschlüsselung dokumentiert nicht unterstützt) | Admin, DPO |
| 24 | CSP-Invariant-Test | **OK (unreleased)** | `build-manifest.test.js` pinnt CSP in beiden Builds | „Manifest-CSP per Test gepinnt: nur lokale Skripte (`'self'` + WASM), identisch in Public- und Enterprise-Build" | „garantiert sicher gegen jede Injection" | CISO |
| 25 | DPO-Paket spiegelt SIEM stage 2a; PRIVACY.md-Aussage | **OK (unreleased; Entscheidung läuft)** | `dpo-review-package.md`, `PRIVACY.md` | „SIEM-Weiterleitung ist opt-in und metadaten-only; der Public-Store-Build liefert keine Weiterleitung — in PRIVACY.md dokumentiert" | „DPO-geprüft / freigegeben" (Entscheidung offen, #23) | DPO, CISO |
| 26 | Betriebsrat-Briefing | **OK (unreleased)** | `docs/security/betriebsrat-briefing.md` | „Betriebsrat-Briefing dokumentiert die monitoring-relevanten Punkte vor dem Enterprise-Rollout" | „betriebsratskonform abgenommen" (es ist eine Vorlage, keine Abnahme) | DPO, Admin |
| 27 | Company-Secrets-Baseline auswählbar | **OK** | `filterRulesByBaseline`; `companySecrets.baseline` im Schema; `tests/background/company-secrets-sync.test.ts` | „Baseline `none`/`core10`/`extended20`, Standard `core10`; nur generische `cs-`-Konzeptregeln" | „schaltet alle Firmenregeln ab" | Admin, DPO |
| 28 | Signierter Konzept-Pack | **GEPLANT** | Inline-Beispiele `examples/company-secrets/`; kein signierter Pack | „geplant: signierter Konzept-Pack" | „signiert ausgeliefert" | Admin, CISO |

Zeilen 27–28 dokumentieren die Company-Secrets-Baseline (2026-12-14); Zeile 28
ist geplant, nicht verfügbar.

## 4. Wortliste — verboten ohne verlinkten Beleg / empfohlene Ersatzform

| Verboten (ohne Beleg-Artefakt) | Ersatz |
|---|---|
| compliant, certified, guaranteed, konform, zertifiziert | „Public Beta; assistiv; kein Zertifizierungsprodukt" |
| non-bypassable, lückenlos, unüberwindbar | „fail-closed auf dem Paste-Pfad; Grenzen dokumentiert" |
| 100 %, alle Daten, jede Webseite | „musterbasiert mit dokumentierten Grenzen" |
| immutable, unveränderlich | „tamper-evident (Hash-Kette mit HMAC-Checkpoint)" |
| DLP (als Selbstbezeichnung) | „Paste-Guardrail; ergänzt Netzwerk-DLP, ersetzt es nicht" |
| Dokumenten-Scan / Dokumenten-Schutz (heute) | „Erkennung des eingefügten Textes; Tabellen- und Word-Pfade geplant" |
| AI-powered / KI-basiert (ohne Definition) | „muster- und NER-basiert, lokal" |

Negationsregel (aus `claim-matrix.md` übernommen): die verbotenen Wörter sind
nur in **klar verneinten Sätzen** oder mit verlinktem Beleg erlaubt. Das ist
der Stil, in dem diese Matrix selbst geschrieben ist.

## 5. Kanal-Empfehlungen

| Kanal | Sprache | Führe mit | Besonderheiten |
|---|---|---|---|
| Chrome Web Store Listing | EN | USP-Satz, Beta-Label | Status nur aus dem Chrome-Web-Store-Dashboard (einzige Wahrheitsquelle, Stand-Datum angeben); keine Einreichungsaussage ohne Beleg; Store-Text hält dieselbe Wortliste ein |
| GitHub README (b2b + später kuratierter Public-Push) | EN | Claims nur aus der Claim-Matrix-Zuordnung | `check-docs.js` läuft über den README-Text; jede neue Fähigkeit bekommt vorher eine Claim-Matrix-Zeile |
| B2B-Direktansprache / Pilot-Angebot (DACH) | DE | Zielgruppen-Zeile aus Abschnitt 1 + Pitch | Pilot-Stuktur: 4–6 Wochen, Erfolgskriterien aus der Smoke-Checkliste (4 Sites), zwei Intune-Gleise vorbereitet |
| Interne Roadmap-Decks (Sponsoren) | DE | Stufenplan aus `ai-dokumenten-scan-entwicklungsplan.md` | Roadmap-Items immer als „geplant" mit Stufe und Aufwand; kein Datum ohne Release-Disziplin |
| Fachartikel / DPO-Kanäle (später) | DE | Metadaten-Audit, Human-in-the-Loop | Erst nach DPO-Entscheid (#23) und öffentlichem Smoke-Nachweis |

## 6. Kommunikations-Leitlinie „Dokumenten-Scan" (special case)

Dies ist der anspruchsvollste Claim der nächsten Release-Zyklen, weil Stufe A aktiv ist
(auditiert 2026-12-22), aber leicht mit mehr verwechselt wird, als der Code hergibt. Regeln:

1. **Vor Stufe A (historisch):** nur als Roadmap-Item mit Wortlaut „geplant: zellweise
   Tabellen-Erkennung beim Einfügen". Kein Screenshot, keine Demo-Ankündigung,
   kein „coming soon"-Datum.
2. **Nach Stufe A:** ehrlicher Name „zellweise Tabellen-Erkennung beim
   Einfügen" (DE) / „cell-wise detection for pasted tables" (EN) — **nicht**
   „Dokumenten-Scan". Die Fähigkeit betrifft den Paste-Pfad.
3. **Nach Stufe B:** „struktur-bewusster Word-Review" — erwähnenswert ist der
   Nutzen „versteckte Word-Fragmente werden vor dem Einfügen sichtbar".
4. **Nach Stufe C-1:** „PDF-Pre-Scan mit Warnung vor dem Upload — ohne
   Redaktion der Datei". Die Nicht-Fähigkeit (keine Redaktion) gehört in
   denselben Satz wie die Fähigkeit.
5. **Stufe C-2:** nur kommunizierbar als eigenständiges Produkt mit eigener
   Ankündigung — nie als „jetzt auch Dateien" im bestehenden Listing.

## 7. Anti-Patterns aus der eigenen Geschichte

Das Repository hat einmal harte Claim-Korrektur durchlaufen müssen (Phase 0,
`claim-matrix.md` „Corrected documentation claims"). Drei Learnings, die
jede Marketing-Sprache prägen:

1. **Erfundene Enterprise-Claims brechen spätestens beim ersten
   Sicherheits-Review zusammen** — „KRITIS/BSI-konform", „EU-AI-Act-ready"
   wurden entfernt und durch den `check-docs`-Guard blockiert. Der
   Reputationsschaden einer Löschung ist größer als der Gewinn der
   Übertreibung.
2. **Handgeschriebene Testberichte sind ein Selbstbetrugs-Artefakt.**
   `TEST_REPORT.md` ist seitdem generiert und niemals handeditiert.
   Marketing-Zahlen (Tests, Coverage) dürfen nur generierte Werte zitieren.
3. **„Non-bypassable" war der gefährlichste Claim des Produkts**, weil er
   eine Vollständigkeit versprach, die kein Browser-Addon halten kann. Die
   ehrliche Grenzbenennung (Tippen/DOM außerhalb) ist verkaufsfördernder
   beim CISO als die Lücke, die er selbst findet.

## 8. Review-Gate für jedes Marketing-Artefakt

Bevor irgendein Text extern geht: (1) jede sicherheits-/privacy-/compliance-
bezogene Aussage braucht Code-, Test- oder Issue-Link (Claim-Matrix-Regel 1);
(2) `check-docs.js` läuft grün; (3) Wortliste Abschnitt 4 geprüft; (4)
„geplant"-Items gelabelt und mit Roadmap-Dokument verlinkt; (5) Zahlen stammen
aus generierten Reports. Owner: die Rolle, die das Artefakt schreibt;
Beleg-Instanz: `claim-matrix.md`.
