<!-- doc-face: internal -->
# AI Gateway Plugin Evaluierung

| | |
|---|---|
| **Status** | Entwurf, intern |
| **Stand** | 2026-12-07 |
| **Umfang** | Analyse der Bifrost-Integrationsanalyse (`privacy guardrail enterprise bifrost plugin.md`, Stand 2026-12-04) und Ausweitung des Produkt-/Analyse-Scopes auf AI-Gateways generell (LiteLLM, Azure AI Gateway, Kong, Portkey); kritische Marketing-Claim-Matrix; Schritt-für-Schritt-Entwicklungsplan in der Funktion Principal Reviewer |
| **Bezug** | `mcp-server-vs-plugin-evaluierung.md` (Kanal 1–3: MCP, VS Code, JetBrains), [Claim-Matrix](../status/claim-matrix.md), [README](../../README.md) |
| **Vertraulichkeit** | Intern. Wettbewerbs- und Schwächenanalyse — nicht für externe Weitergabe, nicht im README-Index verlinken. |

---

## Kurzfazit

1. **Der Gateway-Kanal ist der erste echte Netzwerk-Enforcement-Punkt.** Alles, was über das Gateway geroutet wird — SDK-Calls, interne Apps, Agenten-Plattformen, MCP-Federation-Traffic — passiert deterministisch, ohne dass ein Agent, eine IDE oder ein Tool freiwillig kooperieren muss. Kein zuvor evaluierter Kanal (MCP: advisory; VS Code/JetBrains: assistiv bis teils deterministisch) erreicht diese Netzwerkschärfe für API-Traffic.
2. **Aber er deckt nur gerouteten Traffic** (Shadow-Traffic über direkte API-Keys bleibt offen), und die PGE-Signatur-UX (Review-Overlay, „verlässt das Gerät nie") entfällt zwangsläufig: Am Gateway wird aus dem Endanwender-Produkt ein **Engine-/Infra-Produkt**. Das ist strategisch okay — muss aber kommuniziert und entwickelt werden wie Infra, nicht wie eine Extension.
3. **Die Bifrost-Analyse ist tragfähig** (commit-gepinnt,Stub-NER offengelegt, saubere Variantenökonomie A0–D). Ihre wichtigste Erkenntnis generalisiert über Bifrost hinaus: Die **Presidio-kompatible Fassade (A0) ist gateway-agnostisch** — LiteLLM und Bifrost (und jedes „bring your own Presidio"-Gateway) konsumieren externe Presidio-Endpoints. Ein Detektionsservice bedient mehrere Gateways.
4. **Das Wettbewerbsfeld ist besetzt, aber nicht geschlossen:** LiteLLM liefert Presidio-PII-Masking und Guardrail-Policies, Bifrost Enterprise Guardrails inkl. Presidio/Azure-AI-Language-Redaction, Azure AI Gateway Prompt Shields und Content Filters, Portkey block+redact. Das Round-Trip-Konzept („Provider sieht nie Original-PII") existiert als OSS-Präzedenz (LLM Shield Proxy, LiteLLM-Integration). PGEs greifbare Differenzierung: **EU-/DACH-Entities (IBAN, Steuer-ID, Personalausweis), lokal betreibbarer Detektionsservice, Ed25519-signierte Firmenregeln, Metadata-only-Audit, betriebene Vollsemantik**.
5. **Pflicht-Claim-Shift:** „device-local" gilt am Gateway nicht. Der Kanal kommuniziert ausschließlich „self-hosted / verlässt das Tenant-Netz nicht". Zwei Produkte, zwei Claims, nie mischen. Zusätzlich fällt neue Rechtsarbeit an (DPIA, Betriebsrat, AVV mit dem Gateway-Betreiber), die die Extension nie brauchte.
6. **Verdict:** Engine-first (Detektionsservice + Presidio-Fassade, multi-Gateway), Adapter-second (LiteLLM vor Bifrost wegen Marktdurchdringung; endgültig entscheidet die G0-Partnerregel), Vollsemantik (Vault-Round-Trip) nur bei schriftlich bestätigter Nachfrage, Azure AI Gateway konditional und zuletzt, HTTP-Sidecar nur als Notfallbrücke, Koexistenz mit der Extension als Standard-Deployment-Empfehlung.
7. **Größte Einzelgefahr (Principal Reviewer):** Der Server-Vault wird zur **Reidentifikations-Datenbank** und das Plugin zum Klartext-Sichtgeber über den gesamten Tenant-Traffic; Fail-closed kann den **gesamten AI-Traffic des Unternehmens lahmlegen**. Betriebsreife (SLO, Circuit-Breaker/Degraded-Mode, Content-Logging-off-Assert) ist hier keine Option, sondern Eintrittskarte.

---

## Teil 1 — Konsolidierte Evaluierung

### 1.1 Analyse der Vorlage: Bifrost-Integrationsanalyse (Stand 2026-12-04)

Die Vorlage prüft Bifrost `1b9b36d` gegen PGE `3ba1187` / v0.6.0 und kommt zu vier Kernergebnissen: technisch machbar; keine 1:1-Portierung (serverseitiges Gateway ≠ clientseitige Paste-Interception); schnellster Weg = Presidio-kompatible Fassade über Bifrosts bestehenden Presidio-Provider; einziger Weg mit voller PGE-Semantik = Go-Plugin mit eigener Mapping- und Vault-Schicht. Bewertung als Principal Reviewer:

| Dimension | Befund |
|---|---|
| Aktualität & Präzision | Stark — commit-gepinnt auf beiden Seiten, konkrete Hook-/Schema-Referenzen (`core/schemas/plugin.go`, `core/schemas/redaction.go`) |
| Ehrlichkeit | Stark — `crate/src/ner.rs` als Stub und NER via Transformers.js (`src/offscreen/detection.ts`) offengelegt; „Nicht geprüft"-Abschnitt vorhanden |
| Variantenökonomie | Stark — A0 (Presidio-Fassade) / A (Enterprise-Provider) / B (Go-Plugin) / C (Sidecar) / D (Koexistenz) mit Bewertungsmatrix und „Nicht empfehlenswert"-Liste |
| Claim-Shift erkannt | Stark — Privacy-Claim kippt von „verlässt das Gerät nie" zu „verlässt das Tenant-Netz nie" |
| Marktsicht | Lücke — nur Bifrost; LiteLLM (verbreitetstes self-hosted Gateway) und Azure AI Gateway fehlen komplett |
| Generalisierung | Lücke — A0 wird als Bifrost-Pfad beschrieben, ist aber gateway-agnostisch (LiteLLM konsumiert ebenfalls externe Presidio-Analyzer/-Anonymizer) |
| Präzedenz Round-Trip | Lücke — LLM Shield Proxy (OSS, LiteLLM-Integration, Session-Vault, „Provider erhält keine Originale") wird nicht eingeordnet |
| Governance | Lücke — Stufenplan ohne Partner-Gates, ohne datierte Kill-Kriterien, ohne Claim-Matrix, ohne Persona-/ICP-Ableitung |

**Schluss aus 1.1:** Die Vorlage ist die korrekte technische Basis für Bifrost. Die folgenden Abschnitte heben sie auf die Kanal-Ebene „AI-Gateway generell" und ergänzen Markt, Claims und Governance.

### 1.2 Was der Gateway-Kanal neu deckt — und was er nicht kann

| Kanal | Enforcement-Charakter | Traffic, den er sieht |
|---|---|---|
| Browser-Extension (heute) | Deterministisch, **nur Paste** in Web-Chats | Human-Chat-Prompts |
| MCP-Server (Kanal 1) | **Advisory** — Agent ruft Tools freiwillig auf | Nur was der Agent selbst scannt |
| IDE-Plugin / Hooks / CI (Kanal 2–3) | Assistiv bis deterministisch (Hooks, CI) | Dev-Workflow, Workspace, Commits |
| **AI-Gateway (Kanal 4)** | **Deterministisch am Netzwerk-Choke-Point** | **Alle gerouteten API-Calls: Apps, SDKs, Agenten-Plattformen, MCP-Federation** |

Nicht gedeckt vom Gateway (Lücken, die kommuniziert werden müssen — siehe R6):

- **Shadow-Traffic:** Apps/Agenten mit direkten Provider-API-Keys umgehen das Gateway.
- **Hosted-IDE-Assistenten** (Copilot, JetBrains AI Assistant) laufen über Provider-Backends, nicht über das Unternehmens-Gateway.
- **Browser-Chat** bleibt Canal der Extension; der Gateway-Kanal ergänzt, ersetzt nicht (Variante D der Vorlage).

Produkt-strategische Konsequenz: Am Gateway existieren weder Review-Overlay noch „device-local". Das Produktargument verschiebt sich von UX zu **Engine + Policy + Audit**. Wer das als Verlust verkauft, hat verloren; wer es als „Enterprise-Control-Plane für LLM-Traffic" verkauft, spielt die Stärke des Kanals.

### 1.3 Gateway-Markt 2026

| Gateway | Typ / Lizenz | Eingebaute Guardrail-Fähigkeit (Stand 2026-12) | Relevanz für PGE |
|---|---|---|---|
| **LiteLLM** | Self-hosted Python-Proxy, OSS + Enterprise | Guardrails-Framework (OSS: Custom Guardrails); Presidio-PII-Masking mit `pre_call`/`post_call`/`logging_only`; Guardrail-Policies mit Vererbung (global-baseline → Team); Presidio maskiert inzwischen auch Streamed-/Non-Streamed-Tool-Calls (v1.113.0rc1); OWASP-LLM-Top-10-Mapping-Seite. Built-in-Presidio-Integrationen laut Doku an Enterprise-Tier gekoppelt (Grenze in Schritt G1 verifizieren) | **Höchste Marktdurchdringung self-hosted** — erste Adapter-Plattform; PGE-Detektionsservice als eigener Presidio-Analyzer/-Anonymizer einhängbar |
| **Bifrost** | Self-hosted Go-Gateway, Apache-2.0 OSS + Enterprise | Enterprise-Guardrails: CEL-Regeln, Profile, `detect_only`/`block`/`redact`, `runtime`/`logs_only`/`runtime_reversible`; Presidio, Azure AI Language PII, Custom Regex, Secrets Detection; `fail_closed` (Default false); Go-Plugin-Hooks (PreLLM/PostLLM/HTTPTransport/StreamChunk/PreMCP/PostMCP); `runtime_reversible` löst Platzhalter **nur in Logs** auf, nicht beim Client; Go-Plugins: exakte Go-Version, nur Linux/macOS, kein Windows, WASM deprecated | Bestens analysiert (Vorlage); Top-10-Ranking 2026; OSS-Plugin-Pfad (Variante B) ist der einzige Weg zu voller PGE-Semantik am Gateway ohne Enterprise-Lizenz |
| **Azure AI Gateway** | Managed (Preview, auf Azure API Management) | Content Guardrails: Prompt Shields (Jailbreak UPIA + indirekte Injektion XPIA), Content Filters (Hate/SelfHarm/Sexual/Violence, Severity 0–7), Blocklists, Block via `400`; Policies/Expressions; MCP-Federation | Enterprise-Glaubwürdigkeit + Procurement-Kanal in Azure-Shops; **aber**: Microsoft-Absorptionsrisiko (Azure AI Language PII existiert als Dienst, Bifrost integriert es bereits), Preview-Status, verwalteter Dienst = neue AVV. Konditional, zuletzt |
| **Kong AI Gateway** | Self-hosted/hybrid, Plugins | Guardrails/Rate-Limiting-Advanced/MCP-Tooling; Quellenlage widersprüchlich: „block-only" (Fiddler) vs. „AI Sanitizer"-Redaktion (Marktblog) — verifizieren | Adapter nur on demand (G3) |
| **Portkey** | Hosted + self-hosted | Guardrails mit **block und redact** für PII/Secrets | Adapter nur on demand (G3) |
| Randbeobachtung | Vercel, Cloudflare, nexos.ai u. a. | PII-Controls/SOC-2-Angaben in Paid-Tiers; „Best-of"-Listen 2026 nennen PII-Redaktion als Gateway-Standardfeature | Beobachten; Feature-Absorption laufend prüfen (Kill-Kriterium K5) |

Zentraler struktureller Befund — anders als bei Microsoft/Anthropic in Kanal 1–3 **wollen** Gateway-Anbieter Plugins: Sie verkaufen Infrastruktur, nicht die letzte Guardrail-Meile. Absorptionsrisiko besteht (eingebaute Presidio-Integrationen), aber die Tür für Partnerschaften steht offen — Bifrost-Doku zeigt mit dem Presidio-Integrationpfad genau diese Konsumtionsbereitschaft.

### 1.4 Differenzierungsfeld PGE (ehrlich, beidseitig)

**Angriffbare Differenzierung:**

- **EU-/DACH-Entities:** IBAN, Personalausweis, Steuer-ID — Bifrost nennt das Presidio-PII-Template selbst „US-lastig".
- **Lokal betreibbarer Detektionsservice:** kein Presidio-Analyzer-SaaS, keine Azure-AI-Language-Abhängigkeit; Verarbeitung im Tenant.
- **Ed25519-signierte Firmenregeln** mit Vier-Augen-Lebenszyklus — Gateways haben CEL/RBAC, aber kein signiertes Regel-Bundle-Modell.
- **Metadata-only-Audit-Disziplin** (Hash-Chain + HMAC) — Gateway-Ökosysteme neigen zu Content-Logging.
- **Vollsemantik-Round-Trip:** De-Anonymisierung **beim Client** — Bifrost `runtime_reversible` deckt nur Log-Reveal ab; LLM Shield Proxy (OSS) hat das Konzept als Session-Vault besetzt → Differenzierung über EU-Entities, signierte Regeln, Audit-Kette und Betriebssupport, nicht über Konzept-Erfindung.

**Anti-Differenzierung (in jede Kommunikation ehrlich einbauen):**

- Presidio ist mehrsprachig, etabliert, Kostenlose-Doku-Pflege durch Microsoft; pauschale „besser als"-Claims ohne Benchmark-Evidenz sind verboten (R3).
- LiteLLM-Kunden bekommen Presidio-Masking „aus dem Ökosystem" — PGE muss als Drop-in-Verbesserung, nicht als Neuanschaffung positioniert werden.
- Die Vorlage bestätigt: Guardrail-Provider-Logik liegt bei Bifrost im Enterprise-Backend; LiteLLM koppelt built-in-Presidio-Callbacks an Enterprise. PGEs Chance: **PII-Schutz ohne Gateway-Enterprise-Lizenz-Upgrade**.

### 1.5 Verdicts je Integrationsoption

| Option | Verdict | Kern-Begründung |
|---|---|---|
| **O1 — Detektionsservice + Presidio-Fassade (A0, generalisiert)** | ✅ Empfohlener Einstieg | Kein Gateway-Code; ein Service bedient LiteLLM + Bifrost + jede Presidio-kompatible Plattform; schnellster laufender Pilot. Nachteil: keine De-Anonymisierung; PGE startet als Detektionsbackend |
| **O2 — LiteLLM-native Anbindung (Custom-Guardrail/eigene Presidio-URLs)** | ✅ Zweiter Schritt | Größte self-hosted Installationsbasis; OSS-Guardrail-Framework; Vorsicht: Tier-Grenze built-in-Presidio verifizieren (G1) |
| **O3 — Bifrost-Go-Plugin (Variante B, Vollsemantik)** | ⚠️ Nur bei bestätigter Nachfrage | Einziger Weg mit Vault-Round-Trip am Gateway auf OSS-Basis; höchster Aufwand, ABI-Kopplung, kein Windows, In-Process-Risiko |
| **O4 — Bifrost nativer Guardrail-Provider (Variante A)** | ⚠️ Partnerschaftsthema | First-Class-UX, aber Enterprise-Backend-Kopplung und weiterhin keine Client-De-Anonymisierung |
| **O5 — Azure AI Gateway** | ⚠️ Konditional, zuletzt | APIM-Policy-/Content-Safety-Anbindung vermutlich machbar (unverifiziert, Schritt I0); Preview-Churn; Microsoft-Absorption; verwalteter Dienst |
| **O6 — HTTP-Sidecar vor dem Gateway (Variante C)** | ❌ Nur Notfallbrücke | Eigene Provider-Format-/SSE-/Tool-Call-Beherrschung, Bypass möglich, kein Governance-Integration — nur für Gateways ohne Plugin-API |
| **D — Koexistenz Extension + Gateway** | ✅ Portfolio-Logik | Extension = Human-Chat/device-local, Gateway = API/Agenten/tenant-local; gemeinsame signierte Regeln, Policy-Schema, Entity-Typen, Audit-Semantik. Kein separater Entwicklungsstream, aber Standard-Deployment-Empfehlung |

**Pro/Contra O1 (Einstieg) kompakt:** Pro — kein Gateway-Code, nutzt bestehende Guardrail-/Redaction-/Logging-Maschinerie, Pilot in Wochen. Contra — Enterprise-Tier bei Bifrost/LiteLLM evtl. nötig, PGE nur Detektionsbackend, keine Review-UX, Byte- vs. Character-Offsets-Fallstrick.

**Pro/Contra O3 (Vollsemantik) kompakt:** Pro — echte PGE-Semantik (typisierte, reversible Pseudonyme), MCP- und Streaming-Hooks, OSS, keine Enterprise-Lizenz. Contra — Go-Plugin-ABI (.so pro Bifrost-Version/Architektur), Server-Vault-Neubau (KMS, TTL, Konkurrenz, HA), Streaming-Restorer, Circuit-Breaker, Sicherheitsreview.

### 1.6 Portfolio-Einordnung (Kanal 4 von 4)

Die Coverage-Logik aus `mcp-server-vs-plugin-evaluierung.md` (Anhang A dort) erweitert sich: **Extension (Human-Chat, device-local) + Hooks/CI (Dev-Workflow) + Gateway (API-/Agenten-/App-Traffic, tenant-local)** = drei deterministische Gates mit unterschiedlichen Trust-Boundaries, plus MCP-Server als advisory Ergänzung. Der Gateway-Kanal **schließt die bislang größte offene Lücke** (programmatischer API-Traffic), ersetzt aber keinen anderen Kanal. Details in Anhang A.

### 1.7 Zielgruppe (Kurzfassung; Messaging in Teil 2)

Neue Einstiegs-Persona: **Gateway-/Platform-Operator** — das Team, das LiteLLM/Bifrost/Kong bereits betreibt. Diese Persona kennt Egress-Kontrolle, Budgets, Key-Management und hat Schmerz bei „Agenten schicken alles zum Provider". Sie existiert in der Zielgruppe der Kanäle 1–3 nicht als Käufer und ist der schnellste Weg in regulierte EU-Unternehmen, **vorausgesetzt die Organisation betreibt bereits ein self-hosted Gateway**. Wer kein Gateway betreibt, ist für diesen Kanal kein früher Kunde — das ist die zentrale ICP-Einschränkung.

---

## Teil 2 — Marketing-Claim-Matrix (AI-Gateway-Kanal)

Bezug: [Claim-Matrix](../status/claim-matrix.md) ist „authoritative"; ihre fünf Doku-Regeln gelten unverändert. Legende: ✅ = mit Scope haltbar (Evidenz existiert oder wird im jeweiligen Schritt erzeugt) · ⚠️ = nur mit Scope + Evidenz aus Teil 3 · ❌ = verboten / nicht haltbar. **Status „geplant" heißt: Claim erst nach Evidenz-Generierung des jeweiligen Schritts verwenden (R3).**

### 2.1 Claim-Tabelle

| # | Naiver Claim | Status | Fakten / Evidenz | Kommunikation (empfohlen) |
|---|---|---|---|---|
| 1 | „Schützt jeden LLM-Aufruf im Unternehmen" | ❌ | Shadow-Traffic (direkte API-Keys), Hosted-IDE-Assistenten, Browser-Chat ungedeckt | „Schützt alle über das Gateway gerouteten LLM-Aufrufe" + Bypass-Doku (R6) |
| 2 | „Fängt KI-Traffic am zentralen Netzwerk-Gate deterministisch ab" | ✅ | Gateway-Hook-Kette (Vorlage: PreLLM/HTTPTransport), Block-Modus | Genau so formulieren — mit „geroutet"-Scope und Block-Modus-Hinweis |
| 3 | „Redigiert PII, bevor sie den Provider erreicht" | ⚠️ | Nur mit O1-Redaction bzw. O3; Evidenz: E2E-Tests G2/H2 | Erst nach G2 (Bifrost-Redaction) bzw. H2 nutzen |
| 4 | „Der Provider sieht niemals echte PII" | ⚠️ | Nur nach H2/H3 + Streaming-Tool-Call-E2E; OSS-Präzedenz LLM Shield Proxy nennen | Erst nach Vollsemantik-Evidenz; vorher verboten |
| 5 | „Läuft komplett lokal auf dem Gerät" | ❌ | Gateway-Variante ist serverseitig — Vorlage: „Privacy-Claim kippt zu Tenant-Netz" | **Claim-Shift (R7):** „self-hosted, verlässt das Tenant-Netz nicht" |
| 6 | „Keine Datenweitergabe an Dritte" | ⚠️ | Detektionsservice self-hosted; aber Gateway sieht Klartext | „Verarbeitung vollständig im eigenen Tenant; keine Drittland-Weitergabe durch das Guardrail" |
| 7 | „Presidio-kompatibel" | ⚠️ | Nur mit bestandener Facade-Testsuite (S0.3) | „Drop-in für Presidio-Analyzer/-Anonymizer-Schnittstellen (getestet gegen LiteLLM/Bifrost vX.Y)" |
| 8 | „Besser als Presidio" | ❌ | Pauschal nicht belegt; Presidio mehrsprachig/etabliert | „Ergänzt Presidio um EU-Entities (IBAN, Steuer-ID, Personalausweis), signierte Firmenregeln und lokalen Betrieb" + OpenPII-Benchmark-Zahlen |
| 9 | „Erkennt IBAN, Personalausweis, Steuer-ID (DACH)" | ✅ | Extension-Testsuite deckt diese Typen; Benchmark-Verifikation auf Gateway-Korpora in S0.4 | So formulieren, mit Test-/Benchmark-Referenz |
| 10 | „NER läuft lokal, kein Drittanbieter-API-Call" | ✅ | Transformers.js-Pipeline läuft im Detektionsservice im Tenant (`src/offscreen/detection.ts` als Basis) | So formulieren; Offenlegung: Modell-Assets liegen im Container |
| 11 | „Zero-/Low-Latency" | ❌ | NER ist Kostentreiber (Vorlage); keine Zahlen | p95-Zahlen veröffentlichen; Latenzbudget als Feature verkaufen (S0.4) |
| 12 | „Fail-closed-Schutz" | ⚠️ | `fail_closed` ist Option, nicht Default (Bifrost Default false); Fail-closed kann gesamten AI-Traffic blockieren | „Optionaler Fail-closed-Modus mit Circuit-Breaker und dokumentiertem Degraded-Mode" |
| 13 | „Manipulationssicheres/unveränderliches Audit-Log" | ❌ | HMAC-Kette ≠ Signatur (Claim-Matrix-Disziplin) | „Metadata-only-Audit mit Hash-Kette und HMAC-Checkpoint, offline verifizierbar" |
| 14 | „Keine Inhaltslogs" | ⚠️ | Nur durchsetzbar mit Content-Logging-off-Assert (H6); Gateway-Reveal-Features müssen aus sein | „Guardrail verweigert den Start bei aktivem Content-Logging" — erst nach H6 behaupten |
| 15 | „MCP-Tool-Calls werden geprüft" | ⚠️ | Nur via Gateway-MCP-Federation/Hooks (Bifrost Pre/PostMCPHook); LiteLLM-MCP-Scope verifizieren (H4) | Pro Gateway-Version belegen; kein generisches Claim |
| 16 | „DSGVO-/EU-AI-Act-konform / zertifiziert" | ❌ | Compliance certification MISSING (Claim-Matrix); UWG§5-Risiko | „Unterstützt Datenminimierung (Art. 25/32)" — nie „konform" |
| 17 | „Ersetzt DLP/Endpoint-Schutz" | ❌ | README sagt selbst: kein DLP, kein Netzwerk-Sensor | „Schließt die Lücke zwischen Endpoint-UI-Schutz und DLP für gerouteten LLM-Traffic" |
| 18 | „Ein Plugin für alle Gateways" | ⚠️ | Kompatibilität nur je getesteter Version | Kompatibilitäts-Matrix mit Versionen + Testdatum veröffentlichen |
| 19 | „Non-bypassable" / „100 % Abdeckung" | ❌ | Claim-Matrix-Historie (REMOVED-Disziplin); Shadow-Traffic | Nie verwenden; stattdessen Bypass-Doku als Glaubwürdigkeits-Beweis |
| 20 | „Kill-Switch für gesamten AI-Traffic" | ⚠️ | Nur als Degraded-Mode/Circuit-Breaker nach H6 | „Not-Aus mit dokumentiertem Degraded-Mode" |

### 2.2 Formulierungs-Leitfaden

- **Erlaubte Verben (mit Scope):** erkennt · markiert · redigiert (nur mit Redaction-/Gate-Scope) · blockt (nur Block-Modus + gerouteter Traffic) · ergänzt (statt „ersetzt" bei Presidio/Konkurrenz) · unterstützt (bei DSGVO/AI-Act) · stellt wieder her (nur nach H2/H3-Evidenz).
- **Verbotene Wörter/Claim-Muster** (Claim-Matrix-Disziplin, ergänzt um Gateway-Fälle): konform · zertifiziert · garantiert · non-bypassable · 100 % · enterprise-grade · unveränderlich · „jeden LLM-Aufruf" (ohne Routed-Scope) · „device-local" (am Gateway-Kanal, R7) · „besser als Presidio" (ohne Benchmark-Evidenz).
- **Neue Regel R7 (Claim-Shift):** Jede öffentliche Aussage muss den Kanal benennen. „Lokal" heißt bei der Extension „auf dem Gerät", beim Gateway „im Tenant". Vermischung ist ein Kündigungsgrund für die Glaubwürdigkeit der gesamten Claim-Matrix.

### 2.3 Persona-Messaging

| Persona | Rolle im Kauf | Kern-Botschaft | Caveat in der Kommunikation |
|---|---|---|---|
| Gateway-/Platform-Operator (neu) | Betreiber, technischer Entscheider | „PII-Gate in Ihrem bestehenden Gateway — Presidio-Drop-in, self-hosted, ohne Gateway-Enterprise-Upgrade" | Latenz-/SLO-Verantwortung teilen; Versionstest-Matrix zeigen |
| Platform-Eng-Lead | Sponsor | „Ein Policy-Source-of-Truth (signierte Bundles) für Extension und Gateway, kompiliert in Gateway-Config" | Zwei-Control-Planes-Integration ist Projektarbeit (H5), kein Klick |
| CISO | Budget-Owner | „Egress-Kontrolle für LLM-Traffic, Block-Modus, Metadata-only-Audit, Not-Aus mit Degraded-Mode" | Kein DLP; Shadow-Traffic-Lücke dokumentiert |
| DPO | Veto/Berater | „Datenminimierung: Provider erhält (bei Vollsemantik) typisierte Platzhalter statt Original-PII; DPIA-Template wird mitgeliefert" | Gateway sieht Klartext — neue Trust-Boundary, AVV mit Gateway-Betreiber, Claims 16 beachten |
| Betriebsrat (DACH) | Veto bei Überwachungsbefürchtung | „Metadata-only: keine Inhaltslogs, keine_promptbasierte Leistungskontrolle, Content-Logging-off wird erzwungen (H6)" | Gateway-Content-Logs des Betreibers außerhalb PGE-Kontrolle → Assert + Vertragsempfehlung |
| Procurement | Abschluss | „Apache-2.0-Kern + Enterprise-Module (ADR 0009); Selbst-Hosting; keine Cloud-Pflicht" | Enterprise-Module bei LiteLLM/Bifrost-Guardrails sind Fremd-Lizenzen, nicht PGE-Kosten |

### 2.4 ICP (Ideal Customer Profile)

EU-/DACH-Unternehmen (Mittelstand ab ~500 MA bis Konzern), die **bereits ein self-hosted AI-Gateway betreiben oder fest geplant haben** (LiteLLM, Bifrost; sekundär Kong/Portkey self-hosted), **Agenten- oder LLM-App-Traffic in Produktion** haben und **regulierte/PII-tragende Daten** verarbeiten. Sekundärspäter: Azure-Shops mit Foundry/APIM-Strecke (Stream I, nur mit Design-Partner). Explizite Anti-Persona für diesen Kanal: Unternehmen ohne Gateway-Betrieb — sie brauchen erst die Infrastruktur, dann das Guardrail (Lead-Nurturing, kein Early-Pilot).

### 2.5 Kommunikations-Empfehlungen

1. **Claim-Trennung proaktiv machen:** Zwei-Produkt-Erzählung („device-local" Extension / „tenant-local" Gateway) als Feature, nicht als Schwäche — mit R7-Disziplin und Beispielformulierungen für Sales.
2. **Presidio-Drop-in als Einstiegsnarrativ:** „Kein Rip-and-Replace — Ihr Gateway kennt Presidio bereits, wir sind der bessere Analyzer." Reduziert Adoption-Friction und umgeht Vergleichsdeals mit Guardrail-Suiten.
3. **Round-Trip (De-Anonymisierung) als Unikat erst nach Evidenz:** Dann mit Abgrenzung zu Bifrost-`runtime_reversible` (nur Log-Reveal) und LLM Shield Proxy (Konzept-Präzedenz, OSS). Bis dahin: nicht erwähnen.
4. **EU-Entity-Fokus mit Benchmark-Zahlen:** IBAN/Steuer-ID/Personalausweis plus signierte Firmenregeln; Zahlen aus der OpenPII-Benchmark-Familie (`benchmark:openpii*` in [package.json](../../package.json)), erweitert um Gateway-Korpora (S0.4).
5. **Latenz-Transparenz als Zuverlässigkeitssignal:** p95-Budgets pro Pipeline-Stufe veröffentlichen (Pattern vs. NER getrennt); Gateways verkaufen Performance — Ehrlichkeit hier ist Differenzierung.
6. **Coverage-Ehrlichkeit als Marke:** Bypass-Doku (Shadow-Traffic, Hosted-IDE-Assistenten, Browser-Chat) in jede Gateway-Angebotsunterlage — konsistent mit README-Grenzen der Extension und R6.
7. **Rechtspaket mitliefern:** DPIA-Template, AVV-Baustein für Gateway-Betrieb, Betriebsrats-Handzettel (DACH). Der Kanal erzeugt neue Trust-Boundaries — wer die Dokument-Arbeit abnimmt, gewinnt den DPO.
8. **Kein „DLP-Ersatz"-Positioning:** Der Kanal verkauft LLM-Egress-Kontrolle mit EU-PII-Fokus; alles andere tritt in Konkurrenz mit Enterprise-DLP-Suiten, die PGE nicht gewinnen kann.

---

## Teil 3 — Entwicklungsplan (Principal Reviewer)

> **Statushinweis:** Alles in Teil 3 ist **Planung, nicht implementiert**. Implementierungs-Status und Claim-Disziplin regelt [Claim-Matrix](../status/claim-matrix.md); DPO-/Legal-Sign-off läuft über Issue #23.

### 3.0 Prinzipien (R1–R8)

| # | Prinzip |
|---|---|
| R1 | **Ein-Stream-Regel:** Der Gateway-Stream läuft nicht parallel zu MCP-/IDE-Streams über Phase 0 hinaus; gemeinsame Engine-Extraktion (S0.2) bedient alle Kanäle |
| R2 | **Evidenzregel:** Jeder Schritt endet mit Befehl + Exit-Status + Artefakt (Report, Test-Suite, Matrix) |
| R3 | **Claim-Regel:** Kein Marketing-Claim ohne Zeile in 2.1 bzw. [Claim-Matrix](../status/claim-matrix.md) |
| R4 | **Datierte Kill-Kriterien:** 8-Wochen-Prüfung je Stream (3.4) |
| R5 | **Privacy-Guard je Kanal:** Adapter/Plugin verweigert Start bei aktivem Content-Logging (Config-Assert); Audit metadata-only; Telemetry off |
| R6 | **Bypass-Doku je Gate:** Shadow-Traffic, direkte Keys, Hosted-IDE-Assistenten, Browser-Chat dokumentiert und in Angebotsunterlagen |
| R7 | **Claim-Shift-Regel (neu):** „device-local" nur für die Extension; Gateway-Kanal ausschließlich „self-hosted/tenant-local" |
| R8 | **Betriebsreife-Regel (neu):** Gateway-Plugin ist Produktionsinfrastruktur: SLO, Circuit-Breaker/Degraded-Mode, Last- und Upgrade-Tests sind Eintrittskarten, keine Enhancements |

### 3.1 Phase 0 — Gemeinsames Fundament

#### S0.1 — Design-Partner & Plattform-ADR (Gate G0)

- **Ziel:** ≥2 schriftliche Pilot-Commits von Organisationen, **die bereits ein self-hosted Gateway betreiben** (mind. 1 LiteLLM ODER 1 Bifrost); ARD „LiteLLM zuerst oder Bifrost zuerst".
- **Herausforderungen:** Zielgruppe ist neu (Infra-Betreiber, nicht Dev-Leads); Kontaktwege laufen über Platform-Engineering-Communities, nicht DevRel-Kanäle der Kanäle 1–3; Pilot-Kriterien müssen Latenzbudget und Traffic-Volumen einschließen.
- **Gefahren:** Für niemanden bauen (G0 hart durchsetzen: kein Commit, kein Code); Partner erwarten Detektion als kostenlose Zugabe ohne Enterprise-Modul-Kauf → Preispositionierung vorab schriftlich; ein einziger Partner = Design-Feedback ohne Marktsignal.
- **Reviewer-Gate G0:** 2 schriftliche Commits mit Gateway-Typ, Traffic-Volumen, Latenzbudget, Rechts-Clearance (DPIA-Willigkeit). **Kein Code vor G0.**

#### S0.2 — PGE-Detektionsservice (Engine-Extraktion)

- **Ziel:** Node-Sidecar/Container mit HTTP-API (Semver-vertraglich), der die vorhandene Detektion (Patterns + NER über Transformers.js, Basis: `src/offscreen/detection.ts`, `src/offscreen/ner-provider.ts`, Harness-Muster aus `benchmark/detection-harness.ts`) als langlaufenden Dienst bereitstellt. Warmup, Batching, Timeouts, Health-Endpoints.
- **Herausforderungen:** `crate/src/ner.rs` ist Stub — aller Qualitätscode liegt im TS-Bereich, es gibt heute **keinen eigenständigen Detektionsdienst und keine stabile HTTP-API** (Vorlage); Modell-Assets im Container (Größe, Lizenz der Modelle); CPU-/Speicher-Sizing pro Requestvolumen; Sprach-/Entity-Abdeckung; strukturierte Inhalte (JSON/Code) sind Neuland für die Pipeline.
- **Gefahren:** **Qualitätsdrift zur Extension** (gleiche Korpora und Versionierung nötig, sonst divergiert der Claim „gleiche Detektion"); der Dienst wird selbst Angriffsfläche im Tenant (Netzwerk-Exposition auf Gateway beschränken); Detektionslücken wirken sich jetzt auf ALLEN Tenant-Traffic aus, nicht nur auf einen Paste.
- **Gate S0.2:** HTTP-API-Contract + Conformance-Testsuite gegen Extension-Referenzfälle (identische Spans/Typen), Exit 0 im CI; `validate:ci` der Extension bleibt grün.

#### S0.3 — Presidio-kompatible Fassade (gateway-agnostisch)

- **Ziel:** `POST /analyze` + Anonymizer-Endpoints im Presidio-Format; Entity-Mapping (`EMAIL → EMAIL_ADDRESS`, `IBAN → IBAN_CODE`, …), Sprach-Mapping, Score-Thresholds, Health/Timeout. **Byte-Offsets → Character-Offsets konvertieren** (Umlaute/Emoji).
- **Herausforderungen:** Presidio-API-Vertrag im Detail (Analyzer- wie Anonymizer-Schnittstelle, Threshold-Semantik); Offsets-Fallstrick ist laut Vorlage bekannt und muss testgetrieben gelöst werden (Umlaut-/Emoji-Korpora).
- **Gefahren:** **Stille Entity-Mismatches** (Typ-Mapping falsch → Gateway redigiert falsch oder gar nicht) = Scheinsicherheit, die schlimmer ist als kein Guardrail; „Presidio-kompatibel"-Claim ohne Testsuite ist R3-Verstoß.
- **Gate S0.3:** Facade-Testsuite (Analyzer + Anonymizer + Offsets) gegen Presidio-Referenzfälle, Exit 0; Kompatibilitäts-Matrix-Zeile „getestet gegen LiteLLM vX / Bifrost vY" erst nach G1/G2.

#### S0.4 — Gateway-Korpus-Baseline + Perf-Budget

- **Ziel:** p95-Budgets (Patterns z. B. <50 ms; NER budgetiert/amortisiert, getrennt ausgewiesen); Korpus: Agenten-Prompts, JSON-/strukturierte Payloads, Code, DACH-Entities; OpenPII-Benchmark-Familie (`benchmark:openpii*`) um Gateway-Korpora erweitern; Bericht als Artefakt.
- **Herausforderungen:** NER ist der Kostentreiber (Vorlage); Code/JSON wurden nie als Detektions-Domain getestet; p95 unter Produktionslast ≠ Einzelrequest-Latenz.
- **Gefahren:** Unkalkulierbare Latenz tötet die Adoption im Performance-orientierten Gateway-Markt (Bifrost verkauft Speed); Benchmark ohne Last-Profil ist R2-wertlos.
- **Gate S0.4:** Benchmark-Report (Korpus-Definition, p50/p95/p99, Lastprofil) als committetes Artefakt; Budgets im ADR verankert.

### 3.2 Stream G — Pilot-Adapter (nach G0)

#### G1 — LiteLLM-Integration (empfohlene erste Plattform, marktbreiteste)

- **Ziel:** PGE-Detektionsservice als Presidio-Guardrail (eigene Analyzer-/Anonymizer-URLs) und/oder als Custom-Guardrail-Callback in LiteLLM; Config-Mapping aus signierten Bundles; Pilot beim G0-Partner.
- **Herausforderungen:** **Tier-Grenze verifizieren:** LiteLLM-Doku koppelt built-in-Presidio-Callbacks an LiteLLM-Enterprise — Custom-Guardrail-Weg im OSS-Rahmen prüfen; YAML-/Config-Semantik (Guardrail-Policies, Vererbung) korrekt mappen; E2E inkl. **Streaming-Tool-Calls** — Präzedenz: LiteLLM hatte den Bug, dass Presidio PII in gestreamten Tool-Calls nicht maskierte (behoben v1.113.0rc1) → eigene Tests sind Pflicht, Plattform-Fixes sind keine Garantie.
- **Gefahren:** Fehlblockierungen im Produktionstraffic beschädigen den Pilot-Partner; Config-Drift zwischen Partner-YAML und signierten Bundles (H5 vorziehen, wenn Partner doppelt kanalisiert); „LiteLLM-kompatibel"-Claim nur mit Versionstest-Matrix (R3).
- **Gate G1:** E2E-Suite (non-streaming, streaming, Tool-Calls, Offsets) grün gegen die getestete LiteLLM-Version; Pilot-Traffic-Zahlen (Requests, p95, Fehlalarmquote) als Bericht.

#### G2 — Bifrost-Integration via Presidio-Provider (A0-Pfad der Vorlage)

- **Ziel:** Anbindung über Bifrosts bestehenden Presidio-Provider (Enterprise-Guardrails): `detect_only` → `redact`, `fail_closed`-Konfiguration nach Partner-Betriebsmode, Content-Logging restriktiv, Semantic-Cache für pseudonymisierte Requests deaktiviert/isoliert.
- **Herausforderungen:** Partner braucht Bifrost-Enterprise-Lizenz für Guardrails; CEL-/Profile-Welt auf PGE-Policy-Semantik mappen (Mapping-Doku, Compiler in H5); `runtime_reversible` nur Log-Reveal — Client-Round-Trip bleibt Stream H vorbehalten.
- **Gefahren:** Cache-Poisoning: Cache-Hits auf pseudonymisierten Requests können Cross-Session-Leakage erzeugen → Isolation verifizieren, nicht nur konfigurieren; Fail-closed beim Partner ohne Degraded-Mode-Plan = möglicher Full-AI-Outage (R8).
- **Gate G2:** Bifrost-Test-Matrix (Version, Guardrail-Modes, Cache-Isolation, Content-Logging-off-Assert) grün; Pilot-Bericht wie G1.

#### G3 — Weitere Adapter on demand (Kong, Portkey, nexos.ai, …)

- **Ziel:** Nur bei weiteren Partner-Commits; Kompatibilitäts-Matrix füllen.
- **Herausforderungen:** Quellenlage zu Kong-Guardrails widersprüchlich („block-only" vs. „AI Sanitizer"-Redaktion) — vor jedem Claim verifizieren; jede Plattform hat eigene Config/Guardrail-Semantik.
- **Gefahren:** Kompatibilitäts-Breite ohne Testtiefe = Claim-Matrix-Verstoß; Wartungsaufwand pro weiterem Adapter unterschätzt.
- **Gate G3:** Pro Adapter dieselbe E2E-Disziplin wie G1; keine Matrix-Zeile ohne Testlauf.

### 3.3 Stream H — Vollsemantik (nur nach bestätigter De-Anonymisierungs-Nachfrage)

> **Gate G-H:** Stream H startet nur, wenn ≥2 G0/G1-Partner schriftlich bestätigen, dass Client-seitige De-Anonymisierung Pflicht ist (Vorlage, offene Entscheidung 2: „Nein → A0/A genügt").

#### H1 — Server-Vault + Mapping-Schema

- **Ziel:** Vault (AES-256-GCM, KMS-Anbindung, TTL, pro-Request eindeutige Platzhalter, pro Tenant isoliert); Mapping pro Request/Session; Voraussetzung: OIDC/SSO mit Per-User-Zuordnung am Gateway (sonst nur Per-Tenant-Granularität ehrlich kommunizieren).
- **Herausforderungen:** Vault-Konsistenz über HA-Gateway-Repliken (neu: die Extension kannte nur ein Gerät); Key-Custody und Rotation; Konkurrenz/Transaktionen; TTL-/Lösch-Politik.
- **Gefahren:** **Der Vault ist eine Reidentifikations-Datenbank** — höchstwertiges Angriffsziel im Tenant; KMS-Pflicht, TTL, Vier-Augen-Zugriff, DPIA **vor** Livegang; geteilte API-Keys am Gateway machen Per-User-Schutz unmöglich → ehrlich als Grenze dokumentieren (R6).
- **Gate H1:** Vault-Design-Review + Sicherheitstest (Zugriff, TTL, Tenant-Isolation) + DPIA-Entwurf liegt dem Partner-DPO vor.

#### H2 — Round-Trip-Restorer (non-streaming)

- **Ziel:** Platzhalter-Ersetzung in Antworten vor Client-Auslieferung; Fehler-Politik: keine halben Restorationen (fehlendes Mapping → markieren, nie raten).
- **Herausforderungen:** Provider paraphrasieren Platzhalter (`[PERSON_1]` → „Person 1") → Matching-Strategien; Teil-Restoration; Längen-/Token-Delta.
- **Gefahren:** **Falsche Restoration = PII-Fälschung im Output** (rechtlich heikler als fehlende); fehlende Mappings als Datenverlust-Signal an den Client.
- **Gate H2:** E2E-Suite Round-Trip inkl. Paraphrasier-/Fehlerfällen; Bericht.

#### H3 — Streaming-Restorer (SSE, Tool-Call-Deltas, Reasoning)

- **Ziel:** Platzhalter-Restoration über Chunk-Grenzen; Pufferstrategie mit TTFT-Budget; Tool-Call-Deltas und Reasoning-Streams abgedeckt.
- **Herausforderungen:** Platzhalter-Splits über Chunks; Puffern kostet TTFT (Vorlage: „Puffern kostet TTFT"); jede Provider-SSE-Sonderform (GenAI/Bedrock/Anthropic/OpenAI-Formate).
- **Gefahren:** TTFT-Budget-Verletzung macht das Feature unattraktiv; ungetestete Provider-Formate = falsche Restoration live.
- **Gate H3:** TTFT-Messung (p95) gegen S0.4-Budget; E2E über alle Ziel-Provider-Formate.

#### H4 — MCP-Hooks am Gateway

- **Ziel:** Bifrost `PreMCPHook`/`PostMCPHook` (Tool-Argumente scannen/redigieren, Tool-Ergebnisse restaurieren); LiteLLM-MCP-Scope separat verifizieren.
- **Herausforderungen:** Bidirektionale Mappings (Tool-Result-PII fließt zurück in Prompt-Loops); MCP-Federation-Semantik je Gateway.
- **Gefahren:** Tool-Ergebnisse Dritter können PII enthalten, die nicht im eigenen Vault liegt → Policy-Frage (restaurieren vs. blocken) sauber entscheiden; sonst Restoration-Artefakte.
- **Gate H4:** MCP-E2E-Suite; Policy-Entscheidung (Fremd-PII) im ADR.

#### H5 — Policy-Compiler (Single Source of Truth)

- **Ziel:** Signierte Bundles als Quelle → Generierung gateway-nativer Config (LiteLLM-Guardrail-Policies, Bifrost-CEL/Profile); Diffs sichtbar; Rollback.
- **Herausforderungen:** Feature-Deltas (Vier-Augen vs. RBAC/OIDC; CEL-Ausdrucksmächtigkeit); Versionierung der Compiler-Targets bei Gateway-Releases.
- **Gefahren:** **Policy-Drift = divergierende Enforcement-Realität** zwischen Extension und Gateway — der Glaubwürdigkeitskiller des „ein Policy-Source"-Claims.
- **Gate H5:** Diff-Test: Bundle-Änderung → erwartete Config-Änderungen (Golden-Files); Partner-Review des generierten Config-Sets.

#### H6 — Audit-Emitter + Config-Asserts + Degraded-Mode

- **Ziel:** Metadata-only-Events in die Gateway-Observability (Event-Semantik mit Hash-Chain/HMAC-Schema zusammenführen); **Content-Logging-off-Assert** beim Plugin-/Adapterstart (R5); Kill-Switch als dokumentierter Degraded-Mode/Circuit-Breaker (R8).
- **Herausforderungen:** Event-Semantik-Zusammenführung (Extension-Hash-Chain vs. Gateway-Logs); Reveal-Features der Gateways müssen aus sein (Bifrost `Logs:Reveal`).
- **Gefahren:** Gateway-Content-Logs brechen Claim 14 und den Betriebsrat-Konsens — Assert + Vertrags-Empfehlung sind Pflicht; fehlender Degraded-Mode macht Fail-closed zum existentiellen Risiko.
- **Gate H6:** Assert-Testsuite (Adapter startet nicht bei aktivem Content-Logging); Degraded-Mode-Übung im Pilot (Abschaltung unter Last simuliert).

### 3.4 Stream I — Azure AI Gateway (konditional, zuletzt)

#### I0 — Spike + Go/No-Go-ADR

- **Ziel:** Machbarkeit prüfen: Azure AI Gateway (Preview, APIM-basiert) via Policy-Expressions/Callout auf den PGE-Detektionsservice; Content-Safety-Lab-Muster als Referenz; EU-Region-Deployment; nur mit Azure-Shop-Design-Partner starten.
- **Herausforderungen:** Preview-Status/API-Churn; Latenz (Policy-Callout pro Request); verwalteter Dienst → AVV-Datenverarbeitung neu bewerten; genaue Policy-Mechanik des AI-Gateway-Tiers unverifiziert (offene Frage 4).
- **Gefahren:** **Microsoft absorbiert** (Azure AI Language PII existiert als Dienst, Bifrost integriert es bereits) — das Fenster kann sich schließen, deshalb nur konditional; Spike ohne Partner = Forschung ohne Marktbezug (G0-Logik gilt auch hier).
- **Gate I0:** Go/No-Go-ADR mit Latenzmessung, Kosten pro Callout, Rechts-Clearance; ohne Go: Stream bleibt geschlossen.

#### I1/I2 — Pilot + Distribution (nur nach I0-Go)

- **Ziel:** Pilot: Content-Safety-Policies + PGE-Callout-Kombination (Block via `400`-Semantik), dann Distribution über Marketplace/Private Offer.
- **Herausforderungen/Kosten:** Callout-Kosten pro Request; Azure-Procurement-Zykklus (lang); Preview→GA-Migrationspfad.
- **Gefahren:** Feature-Stillstand nach GA-Brüchen; Preisdruck durch natives Content-Safety-Bundling.
- **Gate I1/I2:** Pilot-Zahlen wie G1/G2; Marketplace-Anforderungen erfüllt (SBOM, Sigstore — vorhanden aus dem Extension-Release-Prozess).

### 3.5 Kill-Kriterien (datiert, 8-Wochen-Rhythmus)

| ID | Kriterium | Datum/Trigger | Konsequenz |
|---|---|---|---|
| K1 | G0 nicht erfüllt (keine 2 Gateway-Betreiber-Commits) | 2027-Q1 | Kein Gateway-Code; Kanal ruht; Re-Evaluation nur bei neuer Nachfrage |
| K2 | Kein Pilot-Gateway nach G1/G2 produktiv | G-Start + 8 Wochen | Stream G stoppen; Ursachenanalyse (Preis? Latenz? Detection-Qualität?) |
| K3 | LiteLLM built-in PII-Masking deckt EU-Entities + Custom-Regeln ab | Beobachtung 2027-Q2 | LiteLLM-Adapter neu bewerten; Differenzierung nur noch über Vault/Audit |
| K4 | Bifrost-Guardrail-API/ABI-Churn ohne Upgrade-Pfad | fortlaufend | Variante B/O3 zurückstellen; auf A0/O1 beschränken |
| K5 | Azure AI Gateway liefert natives EU-PII-Redaction-Feature | fortlaufend | Stream I killen |
| K6 | Keine 2 Partner mit schriftlicher De-Anonymisierungs-Pflicht | G2 + 8 Wochen | Stream H nicht starten (A0/A-Genüge dokumentieren) |

### 3.6 Betriebs- und Sicherheitsgefahren (Principal-Reviewer-Übersicht)

1. **Fail-closed-Blasteradius:** Am Gateway blockt der Guardrail bei Ausfall potenziell **den gesamten AI-Traffic des Unternehmens** (Vorlage: „Fail-closed kann gesamten AI-Traffic blockieren"). Degraded-Mode/Circuit-Breaker sind R8-Eintrittskarte, keine Option.
2. **Trust-Paradox:** Das Plugin sieht **aller Klartext vor der Redaktion** — PGE wird zur datenreichsten Komponente im Tenant, datenreicher als der Model-Provider. Metadata-only-Disziplin (R5) gilt hier mit Nachdruck; Inhaltsdaten dürfen nirgends persistieren.
3. **Vault = Reidentifikations-Datenbank:** Neuer, hochwertiger Angriffsziel-Asset; KMS, TTL, Tenant-Isolation, Vier-Augen, DPIA (H1).
4. **ABI-/Upgrade-Kopplung:** Go-Plugins nur Linux/macOS, `.so` pro Bifrost-Version/Architektur, kein Windows; Upgrade-Matrix ist laufende Betriebslast (R8).
5. **Cache-Poisoning:** Semantic Cache mit pseudonymisierten Requests ohne Isolation → Cross-Session-Restoration-Fehler; Isolation testen, nicht nur konfigurieren (G2).
6. **Zwei Control Planes:** Signierte Bundles vs. CEL/Guardrail-Config — ohne Compiler (H5) driftet Enforcement zwischen Kanälen.
7. **Neue Rechtsarbeit:** DPIA, Betriebsrat (DACH), AVV mit Gateway-Betreiber — Arbeit, die die Extension nie brauchte; ohne sie blockiert der DPO die Pilot-Produktivsetzung (S0.1-Commit „Rechts-Clearance").

---

## Anhang A — Coverage-Matrix mit Gateway-Kanal

| Leak-Pfad | Extension (Browser) | IDE-Plugin/Hooks/CI | MCP-Server (advisory) | **Gateway (Kanal 4)** |
|---|---|---|---|---|
| Web-Chat-Paste (Human) | ✔ deterministisch | ✖ | ✖ | ✖ (Chat-UIs routen nicht) |
| IDE-Workspace/Commits | ✖ | ⚠️ assistiv; CI ✔ deterministisch | ✖ | ✖ |
| CLI-/Agenten-Kontext | ✖ | ⚠️ Hooks | ⚠️ nur wenn Agent Tools nutzt | ⚠️ nur wenn Agent via Gateway routet |
| App-/SDK-API-Traffic | ✖ | ✖ | ✖ | **✔ deterministisch (geroutet)** — die Lücke, die vorher offen war |
| MCP-Tool-Traffic | ✖ | ✖ | ⚠️ advisory | ⚠️ via Gateway-MCP-Federation/Hooks (H4) |
| Direkte Provider-Keys (Shadow) | ✖ | ✖ | ✖ | ✖ — ** dokumentieren (R6), kein Kanal deckt dies ab** |

Fazit der Matrix: Der Gateway-Kanal schließt die größte bislang ungedeckte Lücke (programmatischer API-Traffic), deckt aber als einziger Kanal keine der anderen Zeilen vollständig — Portfolio-Logik (Koexistenz D) ist Produktstrategie, nicht Verzicht.

## Anhang B — Offene Fragen

**Aus der Bifrost-Vorlage (dort Abschnitt 7, unverändert gültig):** Ergänzung oder Ersatz zur Extension? Platzhalter-Restaurierung im Client Pflicht? Bifrost OSS-Plugin oder Enterprise-Guardrails? OIDC/SSO mit Per-User-Zuordnung am Gateway? Deutsch/EU-Entity-Fokus (IBAN, Ausweis, Steuer-ID)? Latenzbudget pro Request? Wer darf Mappings sehen? Erwartete Zertifizierung/Prüfung?

**Neu aus der Scope-Ausweitung:**

1. LiteLLM: OSS/Enterprise-Tier-Grenze für built-in-Presidio-Callbacks exakt verifizieren (G1) — Quelle deutet auf Enterprise-Pflicht.
2. LiteLLM Custom-Guardrail-API im OSS-Rahmen: Umfang/Stabilität für einen PGE-Callback (G1-Alternative).
3. Kong: „block-only" (Fiddler) vs. „AI Sanitizer"-Redaktion (Marktblog) — widersprüchlich, vor Adapter-Entscheidung klären (G3).
4. Azure AI Gateway: Policy-Callout-Mechanik (`send-request`-Äquivalent) im AI-Gateway-Tier machbar? Preview-Bruchrisiko? (I0).
5. Bifrost-ABI: Upgrade-Versprechen/Support-Fenster pro Release (R8-Planung, K4).
6. LLM Shield Proxy (OSS, Session-Vault, LiteLLM-Integration): Positionierung als Konkurrenz, Kooperations- oder Referenzobjekt? Einordnung vor dem ersten Round-Trip-Marketing (Claim 4).
7. Windows-Betrieb: Go-Plugins nur Linux/macOS — Partner-Landschaft vor Varianten-Entscheid prüfen (O3).
8. DPO-/Legal-Sign-off (Issue #23) gilt auch für alle Gateway-Claims; DPIA-Template muss vor G1-Produktivsetzung vorliegen.

## Anhang C — Quellen

**Vorlage (repo-intern):** `privacy guardrail enterprise bifrost plugin.md` (Stand 2026-12-04; Bifrost `1b9b36d`, PGE `3ba1187`/v0.6.0) — Hook-Tabellen, Varianten A0–D, Bewertungsmatrix, Herausforderungen 1–7, Stufenplan, „Nicht geprüft"-Hinweise.

**LiteLLM:**

- https://docs.litellm.ai/docs/proxy/guardrails/pii_masking_v2 — Presidio-PII-Masking, `pre_call`/`post_call`/`logging_only`
- https://docs.litellm.ai/docs/proxy/guardrails/guardrail_policies — Guardrail-Policies mit Vererbung
- https://docs.litellm.ai/docs/enterprise — OSS-Guardrail-Framework vs. Enterprise-Tier
- https://docs.litellm.ai/docs/proxy/security_owasp_llm_top10 — OWASP-LLM-Top-10-Mapping
- https://docs.litellm.ai/release_notes/v1.113.0rc1/v1-113-0-rc-1 — Fix: Presidio maskiert PII in gestreamten/nicht-gestreamten Tool-Calls
- https://docs.litellm.ai/docs/proxy/guardrails/llm_shield_proxy — Session-Vault-Präzedenz („Provider erhält keine Originale")
- https://github.com/ninadphalak/LLM-Shield-Proxy

**Azure:**

- https://ai.gateway.azure.com — Content Guardrails, Policies/Expressions, MCP-Federation
- https://azure.github.io/aigateway/labs/08-content-safety — Content-Safety-Lab, Block via `400`
- https://learn.microsoft.com/en-ca/azure/api-management/ai-gateway-govern-secure-assets — AI-Gateway-Tier (Preview) auf API Management
- https://learn.microsoft.com/en-us/azure/ai-services/content-safety/concepts/jailbreak-detection — Prompt Shields (UPIA/XPIA)
- https://infoq.com/news/2026/06/azure-apim-ai-gateway-build — Build-2026: Unified Model API, MCP Content Safety

**Marktvergleiche 2026:**

- https://www.marktechpost.com/2026/12/01/10-best-ai-gateways/ — Top-10-Ranking inkl. Bifrost, Portkey, LiteLLM, Kong, nexos.ai
- https://www.truefoundry.com/blog/a-definitive-guide-to-ai-gateways-in-2026-competitive-landscape-comparison
- https://langwatch.ai/blog/best-llm-gateways-in-2026
- https://docs.fiddler.ai/protection/portkey-guardrails — Portkey block+redact vs. Kong block-only
- https://infro.io/blog/best-ai-gateways-2026 — Kong-Plugin-Landschaft

**Repo-intern:** [README](../../README.md) · [Claim-Matrix](../status/claim-matrix.md) · [package.json](../../package.json) (`benchmark:openpii*`, `validate:ci`) · `src/offscreen/detection.ts` · `src/offscreen/ner-provider.ts` · `benchmark/detection-harness.ts` · `crate/src/ner.rs` (Stub) · `native-messaging-host/` · ADR 0007 (SIEM-Export) · ADR 0009 (Lizenzmodell) · Issue #23 (DPO-/Legal-Sign-off)

---

*Nicht geprüft: Bifrost-Enterprise-Quellcode (nicht im OSS-Repo) und PGE-Detektionsqualität auf Gateway-Corpora (Vorlage-Anmerkung, bleibt gültig); LiteLLM-Tier-Grenzen und Azure-Policy-Mechanik sind Dokumentations-Befunde, keine Code-Befunde. Alle Teil-3-Streams sind Planung ohne Implementierung.*
