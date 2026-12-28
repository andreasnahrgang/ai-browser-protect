<!-- doc-face: internal -->
# Executive Summary für den CTO

## Produktsuite im Überblick (Stand 17.12.2026)

Privacy Guardrail Enterprise ist eine Produktfamilie mit gemeinsamem Erkennungskern (ADR 0017). Fünf Produktlinien sind heute relevant; KI Blocker ist noch nicht Teil der ADR-0017-Varianten.

### 1. Privacy Guardrail Browser-Extension (V1, Leitvariante)

- **Funktion:** lokale PII-Erkennung vor dem Einfügen in KI-Chats (Rust/WASM-Engine mit RE2-Mustern, Company Rules, lokales NER), Review-Overlay, typisierte Platzhalter, Wiederherstellung von Modellantworten.
- **Vault:** Identity Vault mit konsistenten Ersetzungen, AES-256-GCM, PBKDF2 (600.000 Iterationen), Idle-Autolock, optional OS-Schlüsselbund über den Native Messaging Host.
- **Audit:** metadata-only, Hash-Kette + HMAC-Checkpoint, Offline-Verifizierer, JSON-Export; SIEM-Weiterleitung opt-in im Enterprise-Build (Bearer-Webhook über den NMH).
- **Company Secrets:** signierte Firmenregeln (Ed25519, Schema v2) laufen in derselben WASM-Engine; Fail-closed-Paste-Gate; Details im Abschnitt unten.
- **Managed Policy:** zentrale Vorgaben über `chrome.storage.managed`, Kill-Switch, Enforcement-Modi assistiv/warn/block, Site-Allowlists.
- **Status:** Public Beta, assistiv, device-local, Paste-only; Chrome/Edge. Nicht abgedeckt: Eintippen, Datei-Drag&Drop. Enterprise-Installation nur Windows (Stufe 1).

### 2. Company Secrets

- **Signierte Regel-Packs:** Ed25519, Schema v2, Key-Rotation, Revocation (`revoked.json`), Trust-Root auf dem Endpoint.
- **Verteilung:** Native Messaging Host (Go), Intune/MSI oder Offline-Bundle; Rollback und Kill-Switch.
- **Native-Messaging-Host:** Signaturprüfung vor dem Laden, OS-Keystore, Fleet-Status, SIEM-Spool.
- **Admin-Konsole:** heute Admin-CLI (`validate`, `diff`, `simulate`, `sign`) plus Vier-Augen-Lifecycle und Optionskarten; die grafische Konsole ist ein separates Produkt (S4) und rudimentär vorhanden (console-api/core/web, UI Login/Status-only; auditiert 2026-12-22: 13 Suiten/210 Tests + 15 node-Tests grün); Ausbau offen (RBAC-Rollen, Publish-UI, Fleet- und Audit-Ansicht, W3).
- **Beleglage:** Funktionalität vorhanden; die interne Semantik ist nicht Zeile für Zeile geprüft. Eingeschränkt belegt: Vier-Augen ohne Quorum/Multisig, Rollback nicht produktiv verdrahtet, Offline-Bundle in diesem Prüfbatch nicht verifiziert.

### 3. MCP Server (V2)

- Lokaler stdio-Server, **assistiv, kein Gate**; vier Tools: `scan_text`, `scan_files` (max. 50 Pfade), `redact`, `policy_check`.
- Metadata-only-Findings (Typ, Byte-Offsets, Score, Quelle); NER standardmäßig aus, per `PG_MCP_NER=transformers` und lokalen Modelldateien aktivierbar.
- Verteilung als Tarball über Partner (keine npm-Registry); optionaler Claude-Code-Hook (`PreToolUse`) inklusive `pgscan` und zustimmungsbasiertem Installer.
- **Status:** A1 läuft; kein Release.

### 4. VS Code Extension (V3) und AI Gateway Plugin (V4)

- **VS Code Extension v0.1.0 (B0–B2):** On-open/On-save-Scan, Diagnostics, Quick-Fix, Workspace-Scan, Status-Item; registriert denselben stdio-MCP-Server für Copilot (VS Code ≥ 1.102); Copilot-PreToolUse-Hook (allow/deny), Pre-Commit-Installer und CI-Templates; Paste-Redaktion wird angeboten, nie erzwungen. 39/39 Tests, VSIX gebaut (~5 MB), nicht veröffentlicht und nicht auf einer sauberen VS-Code-Instanz installiert; Marketplace-Publisher-Konto offen; NER fehlt; Plattformmatrix offen.
- **AI Gateway Plugin (V4):** tenant-local/self-hosted Detektionsdienst in `gateway-service/` (Node-HTTP) mit derselben WASM-Engine; `/v1/analyze`, `/v1/anonymize`, `/v1/restore`, `/v1/restore/stream`, `/v1/restore/sse`, `/v1/mcp/scan`, `/v1/health`, `/v1/ready`, `/metrics` sowie Presidio-Fassade `/analyze`, `/anonymize` für die dokumentierte Oberfläche. Echte NER (Transformers.js/BardsAI, Node/CPU), metadata-only, keine Textlogs. In-Memory-Mapping-Vault (AES-256-GCM, per-Tenant-HKDF, TTL; kein KMS). LiteLLM-Spike gegen Mock-Upstream (1.112.4/1.113.0/1.113.2), Bifrost-Go-Shim (PreLLMHook, fail-closed). p95 ≈ 148 ms; OpenPII F1 49,9 % mit Labelraum-Einschränkung. **Spike, keine Release-Zusage; G0/G1 per Eigentümerdeklaration erfüllt (ADR 0019), G3 (Recht) offen.**

### 5. KI Blocker (intern: AI Site Shield, Namespace `aiSiteShield`)

**Was es ist:** Ein neues Produkt für eine kontinuierlich gepflegte, signierte Blockliste von KI-Sammelverzeichnissen und KI-Wrappern, damit Firmengeheimnisse und PII nicht an diese Oberflächen abfließen. Gesperrt wird nach Fähigkeit (`chat`, `upload`, `generate`, `wrapper`, `aggregator`, `directory-readonly`), nicht nach dem Etikett „KI-Tool“: Risikostufen 0–2; Defaults: Wrapper mit Upload/Generate blockieren, Verzeichnisse/Aggregatoren warnen. Durchsetzung per Extension (DNR) und optional über das Gateway.

**Grundlagen:** Konzept und Betriebshandbuch liegen vor (`docs/strategy/ai-endpoint-shield-concept.md`, `ai-endpoint-shield-operations.md`). Das P0-Design (ADR 0025) ist offen, geführt in `docs/management/development-plans-open-limits.md` §6. Startliste: 25 Verzeichnis-Domains. Der Seed-Katalog enthält 35 Einträge (20 aktive Verzeichnisse/Aggregatoren, 15 Kandidaten aus Assistant/Builder/Wrapper). Die Sammelverzeichnisse bündeln laut Konzept mehr als 10.000 KI-Seiten und Wrapper – eine Scope-Annahme, keine geprüfte Zahl.

**Status: P0/P1-Fundament → Pilot → kein GA.** Heute umgesetzt: Registry-Manifest-Validierung, Capability-Fingerprint/Risk-Tiers, Policy-Normalisierung, DNR-Regel-Generierung (reine Logik), Canary-/Rollout-Logik, Seed-Katalog, JSON-Schema (`schemas/ai-site-shield-registry.schema.json`) und der Managed-Policy-Namespace `aiSiteShield` (Schema + Validierung). Tests: `tests/shared/ai-site-shield/`.

**Noch nicht umgesetzt:** DNR-Permission und Verdrahtung in der Extension, Interstitial-Seite, Sync-Scheduler, Crawler-/Registry-Dienst, Paket-Transport. Der bestehende NMH-Pack-Envelope ist strikt `company-secrets`; der Manifest-Transport braucht ein eigenes Paket oder eine Host-Erweiterung.

**Nächste Schritte:** Extension-Verdrahtung in vier kleinen PRs; Registry-Dienst mit Postgres; signierter Manifest-Transport; Canary 1 % → 10 % → 100 %; Rollback-RTO 30 min (Drill pro Quartal); Vier-Augen-Prinzip für Tier 0/1 und jede Manifest-Signierung (Reviewer ≠ Signer). Governance: Manifeste 180 Tage, Evidenz 90 Tage, Kunden-Overrides über Managed Policy mit Ablaufzeit, Widerspruchs-SLA 3 Werktage.

### 6. Anonymisiertes Management-Reporting (neu, Stand 17.12.2026)

Familienweite Management-Kennzahlen, ausschließlich als Aggregate: verrauscht (Laplace), gebucketet, mit k-Suppression, ohne Inhalte, ohne Geräte-IDs. Bibliothek in `src/shared/reporting/`: `metric-catalog.ts` (10 Metriken – `installations_active`, `activation_rate`, `protected_values`, `company_rule_effectiveness`, `false_positive_rate`, `policy_enforcement`, `ai_blocker_effect`, `latency_reliability`, `retention`, `audit_integrity` – über die Varianten browser, mcp, vscode, gateway, ai-blocker), `privacy.ts` (Laplace-Rauschen, Bucketing, k-Suppression, ε-Komposition), `suppression.ts` (komplementäre Suppression, Carry-Forward über Berichtsperioden), `secure-aggregation.ts` (additive Secret Shares, keine Geräte-IDs), `management-report.ts` (`buildManagementReport`, `renderManagementReport`); Schema `schemas/management-report.schema.json`.

- **Parameter:** k-Schwelle Default 20, harte Untergrenze 5; ε 0,1 je Metrik (Budget je Metrik einmal pro Report); Retention 13 Monate für Aggregate, keine Rohbeiträge.
- **Interface:** Mockup `docs/management/management-reporting-dashboard.html`; feste Karten je Metrik, Filter nur oberhalb der k-Schwelle, unterdrückte Zellen als „<k“, kein Drill-down unter k, kein Export kleiner Zellen, sichtbares ε-Budget und Stand-Datum.
- **Tests:** 23 Tests in 4 Suiten (privacy 6, management-report 8, suppression 4, secure-aggregation 5); Gesamtsuite 2283 Tests grün; `tsc` clean.
- **Dokumente:** Metrik-Spezifikation `docs/management/management-reporting-katalog.md`; Partner-Testanleitung `docs/release/management-reporting-partner-test-guide.md`.
- **Ehrlicher Status:** Engine fertig und testbar; offen sind echte Telemetrie-Erfassung in den Produkten, Aggregations-Server, Verwaltungs-UI in der Konsole (bisher Mockup) und DPIA/Betriebsvereinbarung. Kein GA-Termin.

## Company Secrets – technischer Kern

- Engine: Company Rules laufen in der Rust/WASM-Engine (crate/src/regex_recognizers.rs, COMPANY_RULES-Mutex), verbunden über src/offscreen/wasm-bridge.ts und offscreen.ts.
- Lifecycle/Sync: src/background/company-secrets-lifecycle.ts, company-secrets-sync.ts, fleet-status.ts, message-router.ts, settings-reaction.ts.
- Datenmodell/Sicherheit: src/shared/company-rule-bundle.ts, company-rule-schema.ts, company-secrets.ts, admin-policy.ts, managed-policy.ts, rule-diagnostics.ts – Ed25519-signierte Bundles, Schema v2, Rotation, Vier-Augen, Rollback, Kill-Switch, metadata-only Audit (Hash-Kette + HMAC), SIEM-Spool opt-in.
- Enterprise/NMH: native-messaging-host/ (Signaturprüfung, rules_test.go), cmd/sign-rules/main.go, packs/.
- UI: src/options (rules-model.ts, CompanyPackCard.svelte, ManagedPolicyNotice.svelte), src/popup/models/protection-model.ts, src/content/review-overlay-controller.ts.
- Status: Funktionalität vorhanden; Leitfaden in `docs/security/company-secrets.md`. Die interne Semantik ist nicht Zeile für Zeile geprüft.

## Status (2026-12-13)

| Variante | Status heute | Ausgeliefert? |
|---|---|---|
| V1 Browser-Extension | Public Beta, assistiv | ja (Chrome/Edge) |
| V2 MCP-Server | Entwickler-/Assistenzwerkzeug, Claude-Hook implementiert und getestet, nicht veröffentlicht | nein, kein Release |
| V3 VS Code Extension | Gerüst B0–B2 | nein |
| V4 AI Gateway Plugin | Spike/PoC, Umsetzung per Eigentümer-Go (2026-12-11) freigegeben | nein |

Ein Release setzt die Exit-Kriterien aus `docs/strategy/release-plans-mcp-vscode-gateway.md` voraus.

## Company Secrets – Enterprise-Kern

Company Secrets sind der Enterprise-Kern von Privacy Guardrail: signierte
Firmenregel-Bundles mit zentraler Verteilung und lokalem Enforcement.

- **Format/Signierung:** Ed25519, Schema v2, Key-Rotation und
  Vier-Augen-Lebenszyklus; Signierung in `native-messaging-host/` und
  `cmd/sign-rules`.
- **Laufzeit:** `src/background/company-secrets-sync.ts`,
  `company-secrets-lifecycle.ts`, `fleet-status.ts`; Verteiler ist der Native
  Messaging Host.
- **Verteilung:** Native-Messaging-Host, Intune/MSI oder Offline-Bundle;
  Rollback und Kill-Switch.
- **Audit:** metadata-only mit Hash-Kette und HMAC; SIEM-Forwarding opt-in.
- **Detektion:** Die Regeln laufen in derselben WASM-Engine wie die
  Standarderkennung (`src/offscreen/offscreen.ts`, `wasm-bridge.ts`,
  `crate/src/regex_recognizers.rs`); das Paste-Gate ist fail-closed
  konfigurierbar.
- **UI/Policy:** `src/options/` (Company-Pack-Karten, Managed-Policy-Hinweise),
  `src/shared/company-*.ts`, `admin-policy.ts`, `managed-policy.ts`.

Verifikation: `native-messaging-host/rules_test.go`; eine durchgängige
Dokumentation der Semantik fehlt noch.

**Stand:** 13.12.2026

## Kurzfazit

Die Gateway-Variante (V4) hat einen belegten technischen Kern, aber noch keinen Produktreife-Anspruch. Detektionsdienst, echtes NER, Konformitäts-Goldens, Presidio-Live-Abgleich und ein LiteLLM-Spike funktionieren; offen sind NER-Qualität, Lasttests, Batching, Versionsbreite und das externe KMS für den Vault. G0/G1 und der Vault/Round-Trip sind per Eigentümerdeklaration freigegeben (ADR 0019). ADR 0018 ist Accepted.

## Architektur

- **Gemeinsamer Kern:** WASM-Engine (Rust), Engine-Vertrag, Guard-Kette, Policy-Schema, Entity-Typen, Audit-Semantik, signierte Firmenregeln.
- **Varianten:** V1 Browser-Extension (Leitvariante, device-local), V2 MCP-Server, V3 VS Code, V4 Gateway (tenant-local). Jede Variante hat eigene Claims, Zielgruppen und Kill-Kriterien (ADR 0017).
- **V4-Dienst:** Node-HTTP-Dienst `gateway-service/` mit `/v1/analyze`, `/v1/anonymize`, `/v1/restore`, `/v1/restore/stream`, `/v1/restore/sse`, `/v1/mcp/scan`, `/v1/health`, `/v1/ready`, `/metrics` und Presidio-Fassade `/analyze`, `/anonymize`. Er nutzt denselben Engine-Host wie der MCP-Server; Antworten sind metadata-only, Texte werden nicht geloggt. Dazu kommen Token-Auth, Body-Limit, Rate-Limit pro Client, 5-s-Budget, `x-request-id`, metadata-only Access-Log, Circuit Breaker/Degraded Mode, Audit-Emitter, Policy-Compiler und ein In-Memory-Mapping-Vault (AES-256-GCM, per-Tenant-HKDF, TTL; Master-Key aus Env, kein KMS).
- **Adapter:** Gateway-Adapter ruft den Dienst auf (Presidio-Provider oder Plugin). Referenzszenarien S1 LiteLLM, S2 Bifrost; das Bifrost-Go-Plugin ist als dünner Shim umgesetzt (PreLLMHook → `/v1/anonymize`, fail-closed HTTP 503; PostLLMHook und MCP-Hook nicht implementiert). Ein eigener Gateway wird nicht gebaut.
- **NER:** Transformers.js-Provider mit BardsAI-Modell, in Node auf CPU (das Node-Build kennt kein `wasm`-Device), Warmup vor dem Listen, fail-closed bei nicht ladbarem NER.
- **Deployment:** Dockerfile und Helm-Chart; Modelle werden als Assets eingebunden bzw. gemountet, nicht ins Git committet.

## Belegte Evidenz

- **Latenz:** p95 ≈ 148 ms im Repo-Benchmark (9 DE/EN-Texte inkl. 1 KiB, 40 Requests). 300-ms-Gate mit ca. 50 % Margin; 250 ms p95 ist Alarm-/Regressionsschwelle.
- **Konformität:** Gateway-Golden-Set (Regex exakt, NER 4-Byte-Toleranz) und eingefrorene Goldens der vollen Extension-Pipeline (Regex und NER) über den Playwright-Harness. Dabei wurde ein echter Auslieferungsfehler gefunden und behoben: das WASM-Glue fehlte im Extension-Paket.
- **NER-Qualität (OpenPII, 500 Beispiele):** Precision 40,3 %, Recall 65,6 %, F1 49,9 %, Type Accuracy 76,1 %, Negativbeispiele 6/34, p95 111 ms. Caveat: Der Korpus labelt PERSON/PHONE/ORGANIZATION nicht; DATE-Recall und LOCATION-Präzision sind die echten Schwächen.
- **Threshold-Sweep (echter Harness-Scorer):** EMAIL 96,7 % @0.5, CREDIT_CARD 82,4 % @0.5, ADDRESS 74,4 % @0.6, DATE 69,9 % @0.5 (bricht ab 0.7 ein), LOCATION 58,5 % @0.8, MISC 24,7 % @0.5. Negativbeispiele 12/34 @0.8, 16/34 @0.9. Empfehlung: per-Entity-Schwellen, danach Korpus mit passenden Labels.
- **LiteLLM (OSS 1.113.2, Matrix 1.112.4 / 1.113.0 / 1.113.2):** Input-Masking inkl. NER, Streaming-Content-Masking und Masking gestreamter Tool-Call-Argumente. BLOCK → HTTP 400. Guardrail nicht erreichbar oder Timeout → HTTP 500, fail-closed (der Presidio-Hook hat kein `fail_open`). Keine pauschale Kompatibilitätsaussage.
- **Presidio-Fassade:** dokumentierte Support-Matrix; Offsets sind Codepoints; `language` wird akzeptiert, aber ignoriert. Vertraglich getestet und auf drei Texten live verglichen (identische Offsets und Antwortform; Presidio liefert zusätzlich überlappende Funde). Benchmark auf dem 6-Text-Korpus: exakt 9, unsere 10, Presidio 15 → Präzision gegenüber Presidio 90 %, Recall 60 %; deutsche Texte laufen durch Presidios englisches Modell. Keine Vollparität-Aussage.
- **Nightly:** `.github/workflows/gateway-nightly.yml` bereitet Modelle auf, führt Konformität und Benchmark aus und lädt das Ergebnis als Artefakt hoch. Auf GitHub noch nicht gelaufen.

## Offene technische Punkte

1. **NER-Qualität:** Label-Mapping zum PGE-Typsatz, per-Entity-Schwellen mit dem echten Scorer, PERSON/ORG/PHONE auf passendem Korpus, DATE-Recall und LOCATION-Präzision.
2. **Presidio-Vertiefung:** Live-Abgleich und Benchmark liegen vor; offen sind weitere Texte, Sprachabdeckung und die Bewertung der Overlap-Unterschiede.
3. **LiteLLM:** Last und Latenz durch den Proxy, weitere Versionen, Pfad B (Custom-Guardrail) nur bei Tier-Block. Tier-Grenze OSS/Enterprise nicht final belegt.
4. **Batching/Backpressure:** zurückgestellt, bis NER-Anbindung und Lastprofil stabil sind.
5. **Memory-Limit** und Modell-Paketierung im Image.
6. **mTLS** wird am Ingress terminiert, nicht im Dienst.
7. **E2E gegen ein echtes Gateway-Deployment:** heute nur Mock-Upstream.

## Gated / nicht begonnen

- **G1:** Client-De-Anonymisierung, Server-Vault, Mapping, Streaming-Restorer, Policy-Compiler, Audit-Emitter. Entscheidung D2 ist auf „Ja" geändert; G1 gilt per Eigentümerdeklaration als erfüllt (ADR 0019). Vault/Restore sind in-memory umgesetzt, externes KMS ist offen.
- **G0:** Nachfrage-Gate. Gilt per Eigentümerdeklaration als erfüllt (ADR 0019), Nachweise vertraulich beim Eigentümer; G3 (Recht) bleibt Release-Kriterium.

## Nächste Meilensteine mit Exit-Kriterien

1. NER-Qualitätskorrektur und -messung → dokumentierte P/R/F1 pro Entity auf einem passenden Korpus, Schwellenentscheidung.
2. Presidio-Benchmark vertiefen → weitere Texte und Sprachabdeckung bewerten.
3. LiteLLM-Lasttest → p95/TTFT unter Konkurrenz, Fehlerquote, Bericht.
4. G0-Design-Partner → Kontakte und Pilot-Feedback (G0 per Eigentümerdeklaration erfüllt, ADR 0019).
5. Nach ADR 0019: Vault-Design mit KMS, TTL, Tenant-Isolation, Pen-Test vor jedem GA-Gedanken.

## Status der Entscheidungen

- ADR 0017 (Produktfamilie): Accepted.
- ADR 0018 (Platform-Integration): Accepted (2026-12-11, Eigentümer-Go).
- D1–D4: angenommen (LiteLLM zuerst; De-Anonymisierung inzwischen freigegeben, D2 „Ja" per ADR 0019; Kundenbetrieb; DE+EN mit IBAN/Personalausweis/Steuer-ID, NER messen statt gaten).

Belege: `docs/status/gateway-evidence-ledger.md`, `docs/status/gateway-ner-quality.md`, `docs/developer/gateway-presidio-compatibility.md`, `gateway-service/adapters/litellm/spike/VERSION-MATRIX.md`, `docs/strategy/gateway-plugin-umsetzungsplan.md`.

## Weiterentwicklung: Werkzeuge und Software Factory

Zusammengeführt aus `executive-summary-weiterentwicklung-cto.md` (Stand 2026-12-11). Basis: `docs/management/master-weiterentwicklungsplan.md` (Masterdokument Weiterentwicklung, v0.6.0). Charakter: Empfehlungen, keine Beschlüsse; Eigentümer-Entscheidungen (C-2, M1, Kanalwahl via G0) bleiben unberührt.

### Ausgangslage in drei Sätzen

0.7.0 (package.json) ist als Leitvariante V1 ein lokaler, deterministischer Paste-Interceptor (RE2 + NER, 50-ms-Budget, kein Netz-Egress) für Chrome/Edge; die Produktfamilie ist per ADR 0017 festgelegt. Nächste Phase ist Betrieb & Integration. Heutige Grenzen der Leitvariante: kein Datei-/Bild-Drag&Drop; strukturierte Tabellen laufen im Paste- und Drop-Pfad (auditiert 2026-12-28); Eintippen nur über die optionale Typing-Review (standardmäßig aus; ADR 0020); SIEM-mTLS und grafische Konsole implementiert und getestet (auditiert 2026-12-22: Go-Suite 216 PASS, siem 47 PASS; Konsole 13 Suiten/210 Tests + 15 node-Tests, UI Login/Status; siehe `docs/status/capability-matrix.md`); UI nur EN, Enterprise nur Windows. Die Gateway-Variante V4 ist als Spike umgesetzt, ohne Release-Zusage: Der Node-Detektionsdienst nutzt dieselbe WASM-Engine im Tenant-Netz, G0/G1 sind per Eigentümerdeklaration erfüllt (ADR 0019). Die echten Skalierungsrisiken sind **Single-Maintainer-Budget, CI-Minutenbudget, Ein-Stream-Regel und Kill-Kriterien** — genau dort setzt die Werkzeug- und Factory-Empfehlung an.

### Empfohlene Entwicklungswerkzeuge

| # | Werkzeug | Zweck | Herkunft/Status |
|---|---|---|---|
| W1 | **Detection-Core als eigenständiges, versioniertes Artefakt** — CLI `pgscan` (cdylib) + HTTP-Detektionsservice (Semver, JSON-IO, metadata-only) | EINE Engine bedient Extension, MCP-Server, IDE-Plugins, AI-Gateway; Kanäle werden dünne Adapter | S0.2, 3–4 PW; geplant — **erstes Factory-Fundament**; der Gateway-Detektionsdienst nutzt die Engine bereits im Spike (metadata-only HTTP) |
| W2 | **Benchmark- & Korpus-Fabrik** — detection-harness, OpenPII-Familie (`benchmark:openpii*`), Code-PII-Korpus (S0.3), Clipboard-Fixtures (A1), Word-HTML-Korpus (B1), Gateway-Korpus (S0.4) | Erkennungsqualität messbar machen; Benchmark-Gates klein in CI zuerst; p95-Budgets; „Laborkorpus, keine Feldgarantie“ ehrlich kommunizieren | geplant (G-Board: Gates zuerst, klein); Gateway-Golden-Set (6 Texte) und eingefrorene Extension-Pipeline-Goldens existieren bereits |
| W3 | **Policy-Tooling** — `pg-admin` CLI/GitOps + Simulator, signierte Regel-/Policy-Bundles (Envelope-Signatur/Key-ID/Expiry/Rollback/Kill-Switch), später Policy-Compiler → LiteLLM/Bifrost-CEL | Gemeinsame Policy-Sprache über alle Kanäle; Policy-Drift = Glaubwürdigkeitskiller → Compiler statt Handarbeit | teils vorhanden (Simulator-Smoke), Ausbau geplant; LiteLLM-Adapter-Spike gegen Mock-Upstream verifiziert (1.112.4/1.113.0/1.113.2) |
| W4 | **Konsole-Stack** — kundengehostete Svelte-Web-Konsole + OIDC-RBAC (Rollen viewer…admin, Vier-Augen API-enforced); Signier-Schlüssel in HSM/OS-Keystore; Fleet via status.json-Import; NUR Policy/Ledger/Metadaten, NIE Prompts/PII/Vault-Inhalte | Grafische Verwaltungskonsole als separates Produkt; harte Privacy-Boundary im Design verankern | Strang 3, 10–16 PW; geplant nach Piloterfahrung |
| W5 | **Test- & QA-Werkzeuge** — Playwright-E2E-Harness, Matrizen L3–L7 (E2E/Chaos/Upgrade), Fuzzing H6, Guards/Pack-Checker je Stufe (A6), `check:docs`/`check:privacy-boundary`/Claim-Guard | Jede Erweiterung durchläuft dieselben Tore; Rollout-Ringe mit getestetem Rückweg bereits maschinell bewiesen | teils vorhanden, Ausbau geplant; der Playwright-Harness liefert die eingefrorenen Goldens |
| W6 | **Betriebs-/GRC-Werkzeuge** — host-seitiger SIEM-mTLS-Transport (nativeMessaging, off-store; Keys nie durch die Extension), ISMS-Plattform Vanta/Drata EU-Region (Eramba prüfen), DMS Confluence/Notion + Git, `docs/isms/`-Repo | Banken-/Behörden-Pilots, Zertifizierungsfähigkeit (Organisation, nicht Produkt), Nachvollziehbarkeit | geplant; Tool-Entscheidung offen |

### Empfehlung: Software Factory für die Produkt-Erweiterungen

**Definition:** eine standardisierte, weitgehend automatisierte Werkzeugkette, die Produkt-Erweiterungen mit denselben wiederverwendbaren Schritten produziert — kein neues Team, keine neue Organisationsstruktur.

**Warum jetzt:** Die Pläne verlangen bis zu 4 neue Kanäle (MCP, VS-Code, JetBrains, Gateway) plus 3 In-Product-Stränge (Typing, SIEM-mTLS, Konsole) — unter Ein-Stream-Regel, Kill-Kriterien je Variante und Single-Maintainer-Budget. Nur eine Factory macht Kanal-Experimente billig genug, um sie seriös zu starten **und zu beenden**.

**Die fünf Fabrikbausteine:**

1. **F1 — Engine-Fabrik:** Detection-Core versionieren (Semver, JSON-IO metadata-only), Distributables je OS mit Signierung/Notarisierung. Effekt: Neuer Kanal = dünner Adapter statt neues Produkt. Der Gateway-Dienst ist ein solcher Adapter (Spike).
2. **F2 — Korpus- & Gate-Fabrik:** synthetische Korpora je Kanal + Benchmark-Gates in CI; globales Zeitbudget pro Scan mit Partial-Scan-Flag (A3-Prinzip). Gateway-Golden-Set und OpenPII-Messung liegen bereits vor.
3. **F3 — Release-Fabrik:** eine Stufe = ein Feature-PR = ein Release (0.7.0/0.8.0/0.9.0); Ringe + getesteter Rückweg (für Chrome maschinell bewiesen) auf weitere Kanäle erweitern.
4. **F4 — Policy-Fabrik:** Simulator + signierte Bundles als gemeinsame Policy-Sprache; später Compiler-Targets (LiteLLM/Bifrost); ADR 0012 vor jedem strukturierten-Inhalte-Code. Der LiteLLM-Adapter-Spike ist gegen ein Mock-Upstream verifiziert.
5. **F5 — Qualitäts-Tore:** ADR-Zwang, Claim-Gate (neue claim-matrix-Zeile vor jeder Kommunikation), Privacy-Boundary-Gate, `check:docs` — als Fabrik-Tore, nicht als Bürokratie.

**Aufbau-Reihenfolge (nutzt ausschließlich bereits geplante Schritte):**

1. S0.2 Engine-Extraktion (3–4 PW) — ist bereits Factory-Schritt 1.
2. S0.3/S0.4 Korpora + Benchmark-Gates (2 PW + parallel) — F2.
3. Release-Ringe auf Kanal-Adapter ausweiten — F3 (mit Welle 3 Konsole).
4. Simulator/Compiler-Ausbau — F4.
5. F5 läuft ab heute als Disziplin (kein neuer Aufwand).

**Grenzen der Empfehlung:** kein V4-Produktionscode ohne priorisierte Freigabe (G0/G1 per ADR 0019 erfüllt); Ein-Stream-Regel bleibt; Factory ersetzt keine Eigentümer-Entscheidungen (C-2 Pivot, M1 Lizenz, Kanalwahl); Aufwandsangaben ±30 %; CI-Minutenbudget weiterhin begrenzen (Gates klein halten).

### Ergänzende Punkte aus dem Varianten-Abschnitt

Kanal A1 (MCP-Server, stdio; V2) läuft; Kanal B (VS-Code-Extension; V3) ist in den Phasen B0–B2 umgesetzt — das Editor-E2E bleibt offen. Architektur per ADR 0015: eine WASM-Engine und ein Engine-Vertrag (`schemas/engine.contract.md`) für alle Kanäle; der Editor nutzt die Engine in-process (Modul-Reuse aus `mcp-server/src`), die Gates laufen über die `pgscan`-CLI (Exit 0/2/1). Spike-Messung: 5 KB ≈ 2,8 ms in-process gegenüber 8 ms per Prozess-Spawn; ~47 KB ≈ 150–170 ms — das 150-ms-Save-Budget ist realistisch bis ca. 40 KB bei wenigen Funden (als Budget dokumentiert). VSIX gebaut (~5 MB); die Marketplace-Publikation wartet auf Eigentümer-Schritte (Publisher-Konto, Naming). Kill-Kalender per ADR 0016 aufgehoben (bestehende Kundencommitments); die Beweis-Logik der Gates bleibt unverändert.

Das Gateway-Golden-Set umfasst 6 Texte; die LiteLLM-Tier-Grenze OSS/Enterprise ist nicht abschließend bewiesen; Design-Partner-Kit und Outreach liegen vor. Die Empfehlungen dieses Papiers bleiben Empfehlungen.
