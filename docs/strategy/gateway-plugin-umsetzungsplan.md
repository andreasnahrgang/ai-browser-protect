<!-- doc-face: internal -->

# Gateway Plugin: detaillierter Umsetzungsplan

> **Gate-Status (ADR 0019, 2026-12-12):** G0 und G1 gelten per Eigentümerdeklaration als erfüllt. Aussagen in diesem Dokument, die G0/G1 als offen oder D2 als „Nein" beschreiben, sind damit überholt. G3 (Recht) bleibt Release-Kriterium.

Stand: 2026-12-13. Internes Arbeitsdokument. Baut auf `docs/strategy/ai-gateway-plugin-evaluierung.md`
(Evaluierung, Optionen O1–O6, Claims R7/R8) und einem internen Bifrost-Stufenplan-Entwurf
(nicht im Repo) auf. Dieses Dokument ersetzt nicht die Evaluierung, sondern detailliert die
Umsetzung.

Dieses Dokument beschreibt die **Gateway-Variante (V4)** der PGE-Produktfamilie, nicht das
Gesamtprodukt. Die Variantenübersicht steht in `docs/strategy/produktvarianten.md`, die
Entscheidung in ADR 0017.

## 1. Zielbild

Privacy Guardrail Enterprise (PGE) wird am AI-Gateway als Guardrail-Engine eingesetzt, damit
LLM- und Agenten-Traffic zentral auf PII geprüft, redigiert und – nur wo nötig – reversibel
pseudonymisiert wird. Das Gateway-Plugin ist dabei **eine Produktvariante neben Extension,
MCP-Server und VS-Code-Extension**, nicht das Gesamtprodukt. Das Gateway ist der erste echte
Netzwerk-Enforcement-Punkt der Firma, deckt aber nur gerouteten Traffic ab.

Definition „Gateway Plugin" in diesem Dokument: die Gesamtheit aus

1. **Detektionsservice** (PGE-Engine mit HTTP-API),
2. **Gateway-Adapter** (Presidio-kompatible Fassade, nativer Provider, Plugin oder Sidecar),
3. **optionalem Round-Trip** (Server-Vault + Mapping + Streaming-Restorer).

Nicht Teil dieses Variantenplans: Review-Overlay, Browser-Extension-UI und device-local-Claim.
Sie bleiben Teil der Leitvariante Extension. Am Gateway entfallen diese Produkteigenschaften;
der Claim verschiebt sich für V4 auf „self-hosted / verlässt das Tenant-Netz nicht" (Claim-
Matrix Teil 2, R7).

**Nicht-Ziele (V4):** kein Ersatz für DLP oder Netzwerk-Sensor, kein Volltext-Logging, kein
Cloud-Egress des Detektionsdienstes, kein Cross-Tenant-Cache, kein Modell-Training auf
Kundendaten, keine Browser-UI oder Review-Overlay, kein Windows-Support für Go-Plugins und
kein pauschaler „non-bypassable"-Claim – direkte API-Keys, Hosted-IDE-Assistenten und
Browser-Chat bleiben am Gateway vorbei.

## 2. Architekturüberblick

```
Client / Agent / IDE
        │  OpenAI- o. a. API
        ▼
┌─────────────────────┐   pre: scan/redact   ┌──────────────────────┐
│  AI Gateway         │ ───────────────────► │  PGE Detection       │
│  (LiteLLM/Bifrost/  │                      │  Service (self-      │
│   APIM/Kong/…)      │ ◄─────────────────── │  hosted, HTTP)       │
│                     │   spans / masked     └──────────────────────┘
│  optional: Vault +  │
│  Streaming-Restorer │ ──► Upstream-LLM/Provider
└─────────────────────┘
        │ post: restore (optional)
        ▼
Client
```

Drei Ausbaustufen:

- **Stufe A (Enforcement, nicht reversibel):** erkennen + blocken/redigieren. Nutzt Gateway-Guardrails oder einen externen Guardrail-Call.
- **Stufe B (reversibel am Gateway):** Platzhalter + Vault + Restore im Gateway-Plugin. Nur mit bestätigter Pflicht.
- **Stufe C (Enterprise-Provider/Partnerschaft):** native UX, Profile, MCP, Support.

## 3. Gates (vor Code)

**G0 – Nachfrage-Gate.** Mindestens zwei schriftliche Pilot-Commits von Gateway-Betreibern
(oder ein Design-Partner mit Budget). Kein Produktionscode vor G0; erlaubt sind Spikes und
Doku.

**G1 – Semantik-Gate.** Entscheidung: Muss der Client die Originalwerte zurückerhalten
(De-Anonymisierung), oder reicht Redaktion/Blocken? Nur bei Ja wird Stream H gebaut.

**G2 – Tier-Gate.** Bifrost OSS-Plugin vs. Bifrost-Enterprise-Guardrails; LiteLLM OSS vs.
Enterprise. Bestimmt Lizenz-, Support- und ABI-Aufwand.

**G3 – Rechts-Gate.** DPIA, AVV/DPA, Betriebsrat, Logging-/Reveal-Policy sind begonnen.
Ohne G3 kein Pilot mit Echtdaten.

## 4. Phasenplan

### Phase 0 – Discovery und Design-Partner (S0.1)

**Ziel:** Problem, Käufer und erste Integration festnageln.

**Aufgaben**
- Gateway-Betreiber interviewen: Welches Gateway, welche Version, welcher Traffic, welche Datenklassen, welches Team betreibt es?
- Buyer-Map erstellen: Platform-Operator (Betreiber), Platform-Eng-Lead (Sponsor), CISO (Budget), DPO (Veto), Betriebsrat (Veto DACH), Procurement.
- Zwei konkrete Deployment-Szenarien schriftlich festhalten (z. B. „LiteLLM self-hosted in K8s, EU-Region" und „Bifrost OSS-Plugin im Tenant-Cluster").
- ADR „Platform-Integration" schreiben: Wo läuft PGE, wer betreibt es, wer sieht Klartext?
- Variante im Portfolio verankern: ADR 0017 referenzieren, Claims für V4 getrennt von V1 in der Claim-Matrix führen, Artefakt-/Packaging-Namen der Variante festlegen.

**Deliverables:** Interview-Notizen, Buyer-Map, 2 Szenario-Steckbriefe, ADR-Entwurf, G0-Entscheid.

**Validierung/Gate:** G0 erfüllt (≥2 schriftliche Commits; per Eigentümerdeklaration, ADR 0019).

**Herausforderungen:** Unklare Ansprechpartner; „wir schauen uns das mal an" ist kein Commit.
Betreiber wollen oft erst einen PoC sehen, der PoC braucht aber einen Betreiber.

**Risiken:** Fehlende Nachfrage → Stop. Falsches Gateway gewählt → teurer Umbau.
Pilotdaten sind sensibler als erwartet → G3 vorziehen.

**Abbruchkriterien:** Nach 6–8 Wochen kein schriftlicher Commit → Projekt parken, Koexistenz-Modus (Extension + Gateway nebeneinander) beibehalten.

### Phase 1 – Detektionsservice extrahieren (S0.2)

**Ziel:** Die vorhandene PGE-Detektion als eigenständig betreibbaren HTTP-Dienst bereitstellen.

**Aufgaben**
- API-Vertrag definieren (v1):
  - `POST /v1/analyze` – Text + Sprache + Entity-Allowlist → Spans (Typ, Byte-Offsets, Char-Offsets, Score, Source); Offset-Konvertierung mit den vorhandenen Funktionen aus `src/shared/text-offsets.ts` (`byteOffsetToStringIndex`, `sliceTextByByteOffsets`), nicht neu implementieren.
  - `POST /v1/anonymize` – Text + Operator pro Entity → maskierter Text + Mapping-Referenz (ohne Werte in der Antwort).
  - `GET /v1/health`, `GET /v1/ready`, `GET /metrics` (Prometheus, metadata-only).
  - Fehlerformat, Timeouts, Request-Limit (Bytes), Rate-Limit.
- Engine-Adapter: auf vorhandenen, bereits Node-fähigen Bausteinen aufsetzen statt neu zu extrahieren – `mcp-server/src/engine.ts` lädt die WASM-Engine in Node (`getEngine`, `isEngineReady`, `detectPii`), der NER-Provider liegt in `src/offscreen/ner/` (Transformers.js) und die Orchestrierung in `src/offscreen/detection.ts` (`detectWithExternalNer`). `benchmark/detection-harness.ts` ist die Referenz-Pipeline für den Golden-Set-Vergleich.
- Modell-Assets paketieren, Warmup, Lazy-Load, Memory-Limit.
- Batching und Backpressure; pro Request ein Budget (z. B. 5 s), harte Limits.
- Health/Readiness: Modell geladen? WASM initialisiert?
- Deployment: Container (Linux, amd64/arm64) + Helm/K8s-Manifest, keine Internet-Egress-Abhängigkeit.
- Logging: metadata-only, keine Texte; strukturierte JSON-Logs, Request-ID.

**Deliverables:** lauffähiger Dienst, OpenAPI-Spec, Dockerfile, Helm-Chart, Lasttest-Skript, README mit Betriebsgrenzen.

**Validierung/Gate:** Facade-/API-Testsuite grün; p95-Latenz auf Referenz-Hardware gemessen; golden set aus vorhandenen Tests identische Spans wie die Extension-Pipeline (Qualitätsdrift ≤ definierter Toleranz).

**Herausforderungen:** Die Detektion lebt heute im Extension-Kontext (Offscreen-Document, Chrome-APIs). Herauslösen ohne Verhaltensänderung ist der schwierigste Teil. NER über Transformers.js braucht ONNX-Modelle und CPU/GPU; Memory und Cold-Start sind real. Byte- vs. Character-Offsets müssen im API-Vertrag eindeutig sein.

**Risiken:** Qualitätsdrift beim Refactor; neue Angriffsfläche (offener HTTP-Port); Denial-of-Service über große Inputs; Modell-Assets vergrößern das Image; NER-Latenz sprengt das Budget.

**Abbruchkriterien:** Qualitätsdrift nicht innerhalb von 2 Wochen behebbar oder p95 > vereinbartem Budget ohne Aussicht auf Optimierung → Engine bleibt Extension-lokal, Gateway-Ansatz neu bewerten.

**Gegenmaßnahmen:** Golden-Set aus bestehenden Tests, Shadow-Vergleich alt/neu, harte Input-Limits, Auth (mTLS/Token) auch im internen Netz, Metadata-only-Logging.

### Phase 2 – Presidio-kompatible Fassade (S0.3)

**Ziel:** Ein Gateway, das Presidio bereits unterstützt, kann PGE ohne Gateway-Code nutzen.

**Aufgaben**
- `POST /analyze` im Presidio-Format implementieren: `text`, `language`, `entities` → Liste aus `entity_type`, `start`, `end`, `score`.
- `POST /anonymize` im Presidio-Format: `analyzer_results`, `anonymizers` → `text`, `items`.
- Entity-Mapping: PGE → Presidio (z. B. `EMAIL` → `EMAIL_ADDRESS`, `IBAN` → `IBAN_CODE`, `CREDIT_CARD` → `CREDIT_CARD`, `PERSON` → `PERSON`). Unbekannte Typen explizit auf `MISC` abbilden oder ablehnen; Mapping dokumentieren.
- Sprach-Mapping: PGE-Sprache → Presidio-Sprachcodes; Fallback.
- **Byte-Offsets → Character-Offsets** konvertieren (Presidio erwartet Character-Indizes). Surrogate-Paare, Emoji, Umlaute, CRLF testen.
- Kompatibilitätsharness: dieselben Requests gegen echtes Presidio und gegen PGE laufen lassen, Ergebnisse vergleichen.
- Timeout-/Health-Verhalten wie ein Presidio-Endpoint.

**Deliverables:** Facade-Endpoints, Mapping-Tabelle, Kompatibilitätstests, Doku „PGE als Presidio-Ersatz".

**Validierung/Gate:** Facade-Testsuite; mindestens ein reales Gateway (Bifrost Presidio-Provider oder LiteLLM Presidio-Guardrail) läuft im Test gegen die Fassade; Offset-Konvertierung ist mit Multi-Byte-Fixtures getestet.

**Herausforderungen:** Presidio-Semantik ist subtiler als das Schema (Operator-Namen, Default-Werte, `score`-Bedeutung, Sprache). Byte↔Char ist die klassische Fehlerquelle. Presidio liefert mehr Entities als PGE; Nutzer erwarten dann Vollständigkeit.

**Risiken:** Scheinbare Kompatibilität, die bei Umlauten still falsche Spans redigiert (Datenschutz-Leak). Gateway-Versionen ändern das erwartete Format. Lizenz-/Tier-Grenze des Gateways.

**Abbruchkriterien:** Kein reales Gateway lässt sich ohne Codeänderung gegen die Fassade betreiben → Fassade bleibt reines Testwerkzeug, Phase 3 direkt.

### Phase 3 – Erster Gateway-Adapter und Benchmarks (S0.4, G1/G2)

**Ziel:** Ein produktionsnaher Pilotpfad mit gemessenem p95-Budget.

**Aufgaben**
- Gateway-Korpus bauen: echte, anonymisierte Requests (Chat, Code, Agent-Tool-Calls, JSON, mehrsprachig, lang).
- Latenz-Budget: Pattern-Detektion < 50 ms p95; NER separat budgetiert (z. B. < 300 ms p95) oder async/opt-in.
- Adapter G1 (LiteLLM): Pre/Post-Guiltrail-Hooks, Streaming und Tool-Calls testen; prüfen, welche Tier-Features verfügbar sind.
- Adapter G2 (Bifrost): Presidio-Provider gegen die Fassade; bei Enterprise-Guardrails `detect_only`/`block`/`redact`, Profile, `fail_closed`; Cache-Isolation prüfen.
- Adapter-G3 (optional): Kong, Portkey, APIM nur nach Nachfrage.
- Metrics/Dashboards: Request-Rate, p50/p95/p99, Timeout-Rate, Block-Rate, Entity-Verteilung (metadata-only).
- Betriebs-Runbook: Fail-closed vs. fail-open, Circuit Breaker, Degraded Mode.

**Deliverables:** Adapter-Implementierung (oder Konfiguration), Benchmark-Report, Runbook, Pilot-Deployment.

**Validierung/Gate:** p95-Budget erfüllt; kein PII-Leak im Korpus-Test (Redaction korrekt); Streaming funktioniert; ein Pilot-Nutzer akzeptiert.

**Herausforderungen:** Streaming ist schwer: Chunk-Grenzen können Platzhalter oder PII zerschneiden. Tool-Call-Argumente sind JSON und können strukturiert redigiert werden müssen. Cache kann pseudonymisierte Antworten wiederverwenden. Fail-closed kann den gesamten AI-Traffic lahmlegen.

**Risiken:** Latenz macht das Gateway unbenutzbar → Umgehung durch Teams. Cache-Poisoning. Doppelte Control Planes (PGE-Policy vs. Gateway-RBAC). Betriebsrat/DPO stoppen den Pilot.

**Abbruchkriterien:** p95 > 2× Budget nach Optimierung oder Streaming nicht korrekt lösbar → Stufe A (non-streaming, block/redact) als Pilot zulassen, Rest verschieben.

### Phase 4 – Reversible Pseudonymisierung (Stream H, G1 per ADR 0019 erfüllt)

**Ziel:** Platzhalter → LLM → Antwort mit Originalwerten beim Client, ohne Klartext-Leak.

**H1 – Server-Vault + Mapping**
- Mapping pro Request/Session, kollisionsfreie Platzhalter (`[EMAIL_1]`), TTL, Löschung, Rotation.
- Verschlüsselung AES-256-GCM, Key via KMS/HSM oder OS-Keystore; Tenant-Isolation; Access-Control.
- Audit: metadata-only, wer wann welches Mapping aufgelöst hat.
- **Herausforderung:** Der Vault ist eine Reidentifikations-DB und damit ein hochattraktives Ziel.
- **Risiko:** Fehlkonfiguration → Cross-Tenant-Leak. **Gate:** Security-Review + Pen-Test vor Pilot.

**H2 – Round-Trip non-streaming**
- Request redigieren, Antwort restaurieren, Platzhalter-Varianten tolerieren (LLM verändert Format).
- **Herausforderung:** LLMs paraphrasieren Platzhalter, zerlegen sie, erfinden neue.
- **Risiko:** Nicht restaurierbare oder falsch zugeordnete Werte. **Gate:** Fuzz-Tests mit veränderten Platzhaltern.

**H3 – Streaming-Restorer**
- SSE-Chunks puffern mit Overlap-Fenster, Tool-Call-Deltas, Reasoning-Tokens.
- **Herausforderung:** TTFT-Latenz vs. Korrektheit.
- **Risiko:** Fragmentierte Platzhalter leaken oder bleiben stehen. **Gate:** Property-Tests über zufällige Chunk-Grenzen.

**H4 – MCP-Hooks** (Tool-Args/-Ergebnisse), **H5 – Policy-Compiler** (PGE-Policy → Gateway-Regeln, eine Quelle), **H6 – Audit-Emitter + Content-Logging-off-Assert + Degraded Mode**.

**Validierung/Gate:** Round-Trip-Tests, Tenant-Isolationstests, Lasttest, Audit-Integrität (Hash-Kette + HMAC), Content-Logging nachweislich aus.

**Abbruchkriterien:** Kein belastbares Mapping/Restore ohne Klartext im LLM-Prompt oder ohne TTFT-Regression → nur Stufe A anbieten.

### Phase 5 – Härtung, Distribution, Go-to-Market

**Aufgaben**
- SLO definieren (Verfügbarkeit, p95, Fehlerbudget), Alerting, On-Call-Konzept.
- Upgrade-/ABI-Tests (Go-Plugin exakte Version, Linux/macOS, kein Windows).
- SBOM, Signierung, Supply-Chain-Checks.
- Security-Review: Threat Model (Gateway sieht Klartext), Secrets, AuthN/Z, Tenant-Isolation.
- Doku: Deployment-Guides pro Gateway, Troubleshooting, Claim-Matrix Update.
- Varianten-Distribution: eigene Artefakte, Doku und Support-Aussage für V4; keine Vermischung mit V1-Claims.
- Pilot → GA-Entscheidung; ggf. Partner-Integration (Bifrost Enterprise, Microsoft).
- Zertifizierungs-/Compliance-Unterlagen nur, wenn Kunden sie fordern und die Claims gedeckt sind.

**Validierung/Gate:** R8 Betriebsreife erfüllt (SLO, Circuit Breaker, Last-/Upgrade-Tests). Erst dann öffentliche Claims.

### Messbare Exit-Kriterien (Definition of Done)

| Phase | Exit-Kriterium (messbar) |
|---|---|
| 0 | ≥2 schriftliche Pilot-Commits (per Eigentümerdeklaration erfüllt, ADR 0019); ADR „Platform-Integration" angenommen; V4-Claims in der Claim-Matrix getrennt von V1 geführt |
| 1 | Golden-Set gegen `benchmark/detection-harness.ts`: Span-Exact-Match ≥ 99 %; p95 `/v1/analyze` ≤ 50 ms (Patterns, 8 KiB) und ≤ 300 ms (NER, 1 KiB) auf Referenz-Hardware; 0 PII in Logs (automatisierter Grep-Test); Auth auf allen Endpoints |
| 2 | Facade-Kompatibilitätstests grün; Offset-Fixtures (Emoji, Umlaut, CRLF, Surrogate) korrekt; ein reales Gateway läuft ohne Codeänderung gegen die Fassade |
| 3 | p95-Budget im Pilot gehalten; 0 Leak im Korpus-Test; Streaming und Tool-Calls korrekt; Runbook und Circuit Breaker getestet |
| 4 | Tenant-Isolationstests grün; Pen-Test ohne kritische/hohe Findings; Round-Trip-Fuzz bestanden; Content-Logging nachweislich aus |
| 5 | SLO, Alerting und On-Call stehen; Upgrade-/ABI-Test; SBOM/Signierung; R8 erfüllt |

## 5. Betriebsanforderungen (Eintrittskarte)

- **Circuit Breaker:** Bei Detektions-Ausfall entscheidet die Policy: fail-closed (blocken) oder fail-open (durchlassen) – konfigurierbar, mit Alert.
- **Degraded Mode:** NER aus, nur Patterns, wenn Modell nicht geladen; sichtbar in Metrics.
- **Blast Radius:** Fail-closed darf nicht den gesamten AI-Traffic unbemerkt lahmlegen; Kill-Switch und Rate-Limit.
- **Kein Klartext in Logs/Traces/Metrics.**
- **AuthN/AuthZ** zwischen Gateway und Detektionsservice (mTLS/Token), auch im internen Netz.
- **Tenant-Isolation** für Vault und Mapping.
- **SLO (Vorschlag):** 99,5 % Verfügbarkeit des Detektionsdienstes, p95 wie in den Exit-Kriterien, Fehlerbudget 0,5 %/Monat; Alarm bei Timeout-Rate > 1 % oder Detektions-Fehlerrate > 0,5 %.

## 5a. Risiko-Register

| ID | Risiko | Phase | Wirkung | Gegenmaßnahme | Kill |
|---|---|---|---|---|---|
| R1 | Keine echte Nachfrage | 0 | Projekt ohne Käufer | Design-Partner, schriftliche Commits | K1 |
| R2 | Qualitätsdrift beim Service-Auszug | 1 | Falsche/fehlende Spans | Golden-Set, Shadow-Vergleich alt/neu | K2 |
| R3 | NER-Latenz sprengt Budget | 1/3 | Gateway unbenutzbar, Umgehung | Separat budgetieren, async/opt-in, Degraded Mode | K3 |
| R4 | Byte/Char-Offset-Fehler | 2 | Falsche Redaktion → PII-Leak | Multi-Byte-Fixtures, Property-Tests | – |
| R5 | Streaming zerschneidet Platzhalter | 3/4 | Leak oder stehengebliebene Platzhalter | Overlap-Fenster, Property-Tests | K4 |
| R6 | Vault als Reidentifikationsziel | 4 | Cross-Tenant-Leak | KMS, Tenant-Isolation, Pen-Test | K5 |
| R7 | Gateway sieht Klartext | alle | Rechts-/Betriebsratsrisiko | G3, DPIA, Claim-Shift R7 | K6 |
| R8 | Fail-closed legt AI-Traffic lahm | 3/5 | Totalausfall | Circuit Breaker, Kill-Switch, Rate-Limit | – |
| R9 | Zwei Control Planes | 3/4 | Policy-Drift | Policy-Compiler H5, eine Quelle | – |
| R10 | ABI-/Upgrade-Kopplung | 5 | Plugin bricht nach Gateway-Update | ABI-Tests, Version-Pinning, kein Windows-Support | – |
| R11 | Cache-Poisoning | 3 | Pseudonymisierte Antworten wiederverwendet | Cache-Isolation, Mapping-ID als Key | – |
| R12 | Scheinbare Presidio-Kompatibilität | 2 | Nutzer erwarten mehr Entities | Benchmark gegen Presidio, Doku der Lücken | – |

## 6. Kill-Kriterien

- **K1:** Kein schriftlicher Pilot-Commit bis Datum X.
- **K2:** Detektionsservice nicht ohne Qualitätsdrift extrahierbar.
- **K3:** p95-Budget nach 2 Optimierungsrunden klar verfehlt.
- **K4:** Keine Lösung für Streaming/Round-Trip, wenn G1 = Ja.
- **K5:** Kein Security-Review für Vault/Tenant-Isolation bestanden.
- **K6:** Rechts-Gate (DPIA/Betriebsrat) dauerhaft blockiert.

K1–K6 werden in der Evaluierung datiert geführt; hier nur die inhaltliche Definition.

## 7. Aufwand (grobe Schätzung)

| Phase | Aufwand | Abhängigkeit |
|---|---|---|
| 0 Discovery/Gates | 1–2 Wochen | Design-Partner |
| 1 Detektionsservice | 4–8 Wochen | vorhandene Engine, Node-Umgebung |
| 2 Presidio-Fassade | 2–4 Wochen | Phase 1 |
| 3 Erster Adapter + Benchmarks | 4–8 Wochen | G2, Pilot-Gateway |
| 4 Reversibel (H1–H6) | 8–16 Wochen | G1 per ADR 0019 erfüllt, Security-Review |
| 5 Härtung/Distribution | 4–8 Wochen | SLO, Pilot-Ergebnisse |

Parallelisierbar: Phase 2 kann parallel zu Phase 3 beginnen, sobald der API-Vertrag steht.
Stream H erst nach Security-Review starten (G1 ist per ADR 0019 erfüllt).

## 8. Rollen

- **Product/Lead:** Gate-Entscheidungen, Design-Partner, Claims.
- **Platform/Backend:** Detektionsservice, Adapter, Vault.
- **Security:** Threat Model, Pen-Test, KMS.
- **ML/Detection:** NER-Qualität, Latenz, Golden-Set.
- **Legal/Privacy:** DPIA, AVV, Betriebsrat, Claim-Freigabe.
- **Ops:** SLO, Runbook, On-Call.

## 9. Offene Entscheidungen

1. Erstes Gateway: LiteLLM oder Bifrost? (LiteLLM = Verbreitung/Python, Bifrost = Go/Enterprise-Guardrails)
2. De-Anonymisierung Pflicht oder optional? (bestimmt G1/Stream H)
3. Managed Service vs. Kunde betreibt den Detektionsservice?
4. Sprachen/Entities im ersten Pilot (DE/EN, IBAN/Personalausweis/Steuer-ID)?
5. Latenz-Budget pro Request und pro Agent-Tool-Call?
6. Wer darf Mappings auflösen, und ist Content-Logging am Gateway nachweislich aus?
7. Wird eine Zertifizierung erwartet, die PGE nicht hat?

**Gate-Zuordnung:** 1 → G2/Phase 3 · 2 → G1/Phase 4 · 3 → Phase 1 (Deployment) · 4 → Phase 1/2 (Golden-Set) · 5 → Phase 3/4 (SLO) · 6 → G3/Phase 4 · 7 → G3/Claim-Freigabe.

## 10. Freigabe

**Zur Freigabe vorgelegt:** dieser Plan als Rahmen für die Gateway-Variante V4.

Freigabe bedeutet:
- Phasen 0–2 (Discovery, Detektionsservice, Presidio-Fassade) dürfen nach erfülltem G0 (per Eigentümerdeklaration, ADR 0019) beginnen.
- Phasen 3–5 (Adapter, Round-Trip, Distribution) nur nach G2/G3 und der jeweiligen DoD (G1 ist per ADR 0019 erfüllt).
- Kein Release-Claim und keine öffentliche Aussage ohne R8-Betriebsreife.

**Nicht freigegeben:** Produktionscode ohne priorisierte Freigabe, Pilot mit Echtdaten vor G3, Windows-Support, Cloud-/Managed-Service-Zusage (G0/G1 sind per ADR 0019 erfüllt).

**Entscheidungen, die ich für die Freigabe brauche:** erstes Gateway (1), De-Anonymisierung Pflicht? (2), Managed Service vs. Kunde betreibt (3), Sprachen/Entities im Pilot (4).

## 11. Umsetzungsstand (Spike, 2026-12-10)

Erledigt, ausdrücklich ohne G0 zu ersetzen:
- **P0 (erledigt):** ADR 0018 „Platform-Integration der Gateway-Variante" ist Accepted (2026-12-11,
  Eigentümer-Go; Detektionsdienst im Tenant, HTTP-Adapter am Gateway, S1 LiteLLM / S2 Bifrost,
  Klartext-Sichtbarkeit).
- **P1 (Spike):** `gateway-service/src/server.ts` mit `GET /v1/health`, `GET /v1/ready`, `GET /metrics`,
  `POST /v1/analyze`, `POST /v1/anonymize` und der Presidio-Fassade `POST /analyze`, `POST /anonymize`.
  Regex-only, UTF-16-Offsets über `byteSpansToUtf16`, Token-Auth (optional), Body-Limit, keine
  Text-Persistenz, metadata-only Antworten. Geteilt mit dem MCP-Server statt kopiert:
  `detectPii`, `byteSpansToUtf16`, `redactText`.
- **Build/Test:** `tsconfig.gateway.json` → `dist-gateway`; Scripts `build:gateway`, `start:gateway`,
  `test:gateway`; Tests in `tests/gateway-service/server.test.ts`.

Seit dem ersten Spike zusätzlich: dreifacher Offset-Vertrag (UTF-16 für JS, Code
Points wie Presidio, UTF-8-Bytes wie die Engine; Presidio-Fassade liefert und erwartet Code Points),
Mapping-Referenz ohne Vault, Token-Budget je Request (5 s), Rate-Limit pro Client, `x-request-id`
und metadata-only Access-Log, Warmup vor dem Listen (`startGateway`), Golden-Set gegen
Engine-Spans (`tests/gateway-service/golden-set.test.ts`: identische Byte-Spans und konsistente
UTF-16-/Code-Point-/Byte-Offsets inkl. Emoji und Umlauten) sowie Dockerfile und Helm-Chart unter
`gateway-service/`.

mTLS wird am Ingress/Gateway terminiert; der Dienst bindet standardmäßig 127.0.0.1 und
authentifiziert per Bearer-Token. NER ist als injizierbarer Provider angebunden
(`ner: 'fixture'` bzw. `PG_GATEWAY_NER=fixture`; Tests können jeden `NerProvider` übergeben);
`ner: 'transformers'` verdrahtet den echten Transformers.js-Provider gegen On-Disk-Assets unter
`PG_GATEWAY_ASSET_ROOT` (`models/` + `vendor/onnxruntime-web/`; Modell-Assets sind gitignored und
werden lokal aus dem gepinnten BardsAI-Modell erzeugt). `scripts/gateway-assets.mjs` (`npm run assets:gateway`)
kopiert die ONNX-Runtime-Dateien aus `node_modules/onnxruntime-web/dist`, verifiziert sie gegen
`gateway-service/assets.lock.json` und bricht mit Anleitung ab, wenn `models/` fehlt.
NER-Spans werden mit Regex-Spans zusammengeführt, bei Überlappung gewinnt Regex.
Die Presidio-Fassade deckt `entities`, `score_threshold`, `allow_list` sowie die Anonymizer
`replace`, `mask` (inkl. per-Entity-`masking_char`) und `redact` ab; `language` wird akzeptiert,
aber nicht ausgewertet. `/v1/anonymize` nutzt denselben gemergten Detektor wie die Analyze-Pfade
(`redactText` akzeptiert einen injizierten Detektor).
Batching/Backpressure sind bis zur NER-Modellanbindung zurückgestellt: Regex-only ist synchron
und der Event-Loop serialisiert bereits.

Seit der NER-Messung zusätzlich: echte NER-Inferenz über `ner: 'transformers'` mit lokal
paketierten Assets (BardsAI-Modell gepinnt, q8 auf CPU; das Node-Build von transformers.js kennt
kein `wasm`-Device → `deviceOverride: 'cpu'`), NER-Warmup vor dem Listen mit fail-closed Start,
p95-Messung (9 DE/EN-Texte, 40 Requests: p50 16,2 ms, p95 303,4 ms, max 312,7 ms, 1 KiB 289,4 ms)
sowie `scripts/gateway-conformance.mjs` (`npm run conformance:gateway`) mit eingefrorenem
Golden-Set (`gateway-service/conformance/gateway-ner-golden.json`; Regex exakt, NER mit
4-Byte-Toleranz; `PG_UPDATE_GOLDEN=1` regeneriert) – als Node-Runner, weil der Jest-vm-Realm die
nativen TypedArray-Checks von onnxruntime-node bricht.

Noch offen: Golden-Set gegen die volle Extension-Pipeline (der Playwright-Harness läuft,
bietet aber noch keinen Detektions-Hook; Jest lädt den Browser-WASM-Wrapper nicht), p95-Budget mit
Messunsicherheit und Margin bestätigen, Lasttests, externes KMS für den Vault und die
Adapter-Verdrahtung des In-Memory-Vaults. Presidio-Live-Abgleich, Gateway-Adapter
(LiteLLM-Spike, Bifrost-Go-Shim) und Server-Vault/Round-Trip (P4) sind umgesetzt. **G0 und G1 gelten per Eigentümerdeklaration als erfüllt (ADR 0019); die Nachweise sind vertraulich beim Eigentümer.**

### Latenz-Entscheidung (2026-12-10)

`npm run bench:gateway-ner` (9 DE/EN-Texte inkl. 1 KiB, 40 Requests, Warmup, NER q4f16/CPU)
über 5 Läufe: p95 147,6–148,5 ms (Mittel ≈ 148,0), p50 ≈ 13 ms, 1 KiB p95 147,1–156,0 ms.
Damit ist das 300-ms-DoD für NER auf 1 KiB mit ≈ 50 % Margin erfüllt. Entscheidung: 300 ms
bleibt Gate, Alarm-/Regressionsschwelle 250 ms p95; keine q4f16-/Chunk-Optimierung ohne
Überschreitung. Eine frühere Einzelmessung mit ~292 ms stammte aus einem temporären Script mit
anderem Korpus und ist nicht Referenz.

## 12. Entscheidungslog (V4)

Datiert geführt, damit spätere Adapter-Entscheidungen nicht gegen veraltete Grundannahmen laufen.
Ein Eintrag wird nicht überschrieben, sondern durch einen neuen datierten Eintrag ersetzt.
Alle Einträge stehen unter dem Vorbehalt G3 (Rechtsgrundlage); G0 und G1 sind per Eigentümerdeklaration erfüllt (ADR 0019).

| Datum | ID | Entscheidung | Status | Empfehlung (Principal Review) |
|---|---|---|---|---|
| 2026-12-10 | D1 | Erstes Gateway | Angenommen 2026-12-10 (Eigentümer) | **LiteLLM zuerst**, Bifrost als zweiter Adapter |
| 2026-12-10 | D2 | De-Anonymisierung Pflicht im ersten Pilot? | Angenommen 2026-12-10 (Eigentümer) | **Nein** (G1 vorerst „Nein"); Round-Trip nur bei ≥2 schriftlichen Kundenpflichten |
| 2026-12-10 | D3 | Wer betreibt den Detektionsdienst im Pilot? | Angenommen 2026-12-10 (Eigentümer) | **Kunde betreibt**; PGE liefert Helm/Manifeste/Support. Managed höchstens single-tenant in der Kunden-Cloud nach KMS-/Isolations-/AVV-Grundlage |
| 2026-12-10 | D4 | Sprachen/Entities im Pilot | Angenommen 2026-12-10 (Eigentümer) | **DE + EN**; Baseline plus IBAN, Personalausweis, Steuer-ID; NER nur messen, nicht als Freigabekriterium |
| 2026-12-12 | D2 (rev.) | De-Anonymisierung Pflicht im ersten Pilot? | Geändert auf **Ja** (ADR 0019, Eigentümerdeklaration) | Stream H freigegeben; G3 bleibt Release-Kriterium |

Begründung je Eintrag (Kurzform):
- **D1:** Die Presidio-Fassade dockt an LiteLLM ohne Gateway-Code an; Bifrosts Go-Plugin koppelt an
  Go-Version und ABI (Linux/macOS, kein Windows). Der erste Adapter validiert den Dienst, nicht die
  engste Kopplung. Risiko: LiteLLM-Kunden haben Presidio aus dem Ökosystem; Mehrwert muss im
  Golden-Set belegt werden.
- **D2:** Der Round-Trip zieht Vault, KMS, TTL/Tenant-Isolation, Streaming-Restorer (TTFT),
  Cache-Isolation, Pen-Test und eine DPIA auf einer Reidentifikations-DB nach sich (P4, 8–16 Wochen).
  Einweg-Redaktion liefert den Hauptnutzen. Mapping-IDs werden in der API vorgesehen, ohne Vault.
- **D3:** Ohne Tenant-Isolation und KMS würde PGE bei Managed Service Auftragsverarbeiter mit
  Klartextzugriff – Widerspruch zum V4-Claim „tenant-local". Kundenbetrieb hält Rechtsarbeit klein
  und die Aussage wahr. Risiko: höhere Betriebslast beim Kunden.
- **D4:** EU-/DACH-Entities differenzieren gegen das US-lastige Presidio-Template; zwei Sprachen
  halten das Golden-Set klein genug, um NER-Qualität ehrlich zu messen.

Abhängigkeiten: **D2 → D3** (Vault-Zugriff entscheidet über Managed-Service-Bedarf),
**D4 → offene Entscheidung 5** (NER-Kosten bestimmen das p95-Budget). Ändert sich ein Eintrag, werden
die abhängigen Einträge neu bewertet und datiert.

Nicht entschieden: Preis-/Lizenzmodell, ob NER im Dienst standardmäßig aktiv ist, und ob PGE eine
Zertifizierung anstrebt. Diese bleiben offen, bis G0/G3 belastbare Daten liefern.

## 13. Aus der AI-Gateway-Plugin-Evaluierung (zusammengeführt am 2026-12-12)

> Produktbezug: Dieses Material bewertet die **Gateway-Variante (V4)** der PGE-Produktfamilie. Es beschreibt nicht das Gesamtprodukt; die Browser-Extension bleibt die Leitvariante. Siehe `docs/strategy/produktvarianten.md` und ADR 0017.

| | |
|---|---|
| **Status** | Entwurf, intern |
| **Stand** | 2026-12-07 |
| **Umfang** | Analyse der Bifrost-Integrationsanalyse (interner Entwurf, nicht im Repo; Stand 2026-12-04) und Ausweitung des Produkt-/Analyse-Scopes auf AI-Gateways generell (LiteLLM, Azure AI Gateway, Kong, Portkey); kritische Marketing-Claim-Matrix; Schritt-für-Schritt-Entwicklungsplan in der Funktion Principal Reviewer |
| **Bezug** | `mcp-server-vs-plugin-evaluierung.md` (Kanal 1–3: MCP, VS Code, JetBrains), `docs/status/claim-matrix.md`, `README.md` |
| **Vertraulichkeit** | Intern. Wettbewerbs- und Schwächenanalyse — nicht für externe Weitergabe, nicht im README-Index verlinken. |

### Kurzfazit

1. **Der Gateway-Kanal ist der erste echte Netzwerk-Enforcement-Punkt.** Alles, was über das Gateway geroutet wird — SDK-Calls, interne Apps, Agenten-Plattformen, MCP-Federation-Traffic — passiert deterministisch, ohne dass ein Agent, eine IDE oder ein Tool freiwillig kooperieren muss. Kein zuvor evaluierter Kanal (MCP: advisory; VS Code/JetBrains: assistiv bis teils deterministisch) erreicht diese Netzwerkschärfe für API-Traffic.
2. **Aber er deckt nur gerouteten Traffic** (Shadow-Traffic über direkte API-Keys bleibt offen), und die PGE-Signatur-UX (Review-Overlay, „verlässt das Gerät nie") entfällt zwangsläufig: Am Gateway wird aus dem Endanwender-Produkt ein **Engine-/Infra-Produkt**. Das ist strategisch okay — muss aber kommuniziert und entwickelt werden wie Infra, nicht wie eine Extension.
3. **Die Bifrost-Analyse ist tragfähig** (commit-gepinnt, Stub-NER offengelegt, saubere Variantenökonomie A0–D). Ihre wichtigste Erkenntnis generalisiert über Bifrost hinaus: Die **Presidio-kompatible Fassade (A0) ist gateway-agnostisch** — LiteLLM und Bifrost (und jedes „bring your own Presidio"-Gateway) konsumieren externe Presidio-Endpoints. Ein Detektionsservice bedient mehrere Gateways.
4. **Das Wettbewerbsfeld ist besetzt, aber nicht geschlossen:** LiteLLM liefert Presidio-PII-Masking und Guardrail-Policies, Bifrost Enterprise Guardrails inkl. Presidio/Azure-AI-Language-Redaction, Azure AI Gateway Prompt Shields und Content Filters, Portkey block+redact. Das Round-Trip-Konzept („Provider sieht nie Original-PII") existiert als OSS-Präzedenz (LLM Shield Proxy, LiteLLM-Integration). PGEs greifbare Differenzierung: **EU-/DACH-Entities (IBAN, Steuer-ID, Personalausweis), lokal betreibbarer Detektionsservice, Ed25519-signierte Firmenregeln, Metadata-only-Audit, betriebene Vollsemantik**.
5. **Pflicht-Claim-Shift:** „device-local" gilt am Gateway nicht. Der Kanal kommuniziert ausschließlich „self-hosted / verlässt das Tenant-Netz nicht". Zwei Produkte, zwei Claims, nie mischen. Zusätzlich fällt neue Rechtsarbeit an (DPIA, Betriebsrat, AVV mit dem Gateway-Betreiber), die die Extension nie brauchte.
6. **Verdict:** Engine-first (Detektionsservice + Presidio-Fassade, multi-Gateway), Adapter-second (LiteLLM vor Bifrost wegen Marktdurchdringung; endgültig entscheidet die G0-Partnerregel), Vollsemantik (Vault-Round-Trip) nur bei schriftlich bestätigter Nachfrage, Azure AI Gateway konditional und zuletzt, HTTP-Sidecar nur als Notfallbrücke, Koexistenz mit der Extension als Standard-Deployment-Empfehlung.
7. **Größte Einzelgefahr (Principal Reviewer):** Der Server-Vault wird zur **Reidentifikations-Datenbank** und das Plugin zum Klartext-Sichtgeber über den gesamten Tenant-Traffic; Fail-closed kann den **gesamten AI-Traffic des Unternehmens lahmlegen**. Betriebsreife (SLO, Circuit-Breaker/Degraded-Mode, Content-Logging-off-Assert) ist hier keine Option, sondern Eintrittskarte.

### Markt, Kanal und Positionierung

#### 1.1 Analyse der Vorlage: Bifrost-Integrationsanalyse (Stand 2026-12-04)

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

#### 1.2 Was der Gateway-Kanal neu deckt — und was er nicht kann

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

#### 1.3 Gateway-Markt 2026

| Gateway | Typ / Lizenz | Eingebaute Guardrail-Fähigkeit (Stand 2026-12) | Relevanz für PGE |
|---|---|---|---|
| **LiteLLM** | Self-hosted Python-Proxy, OSS + Enterprise | Guardrails-Framework (OSS: Custom Guardrails); Presidio-PII-Masking mit `pre_call`/`post_call`/`logging_only`; Guardrail-Policies mit Vererbung (global-baseline → Team); Presidio maskiert inzwischen auch Streamed-/Non-Streamed-Tool-Calls (v1.113.0rc1); OWASP-LLM-Top-10-Mapping-Seite. Built-in-Presidio-Integrationen laut Doku an Enterprise-Tier gekoppelt (Grenze in Schritt G1 verifizieren) | **Höchste Marktdurchdringung self-hosted** — erste Adapter-Plattform; PGE-Detektionsservice als eigener Presidio-Analyzer/-Anonymizer einhängbar |
| **Bifrost** | Self-hosted Go-Gateway, Apache-2.0 OSS + Enterprise | Enterprise-Guardrails: CEL-Regeln, Profile, `detect_only`/`block`/`redact`, `runtime`/`logs_only`/`runtime_reversible`; Presidio, Azure AI Language PII, Custom Regex, Secrets Detection; `fail_closed` (Default false); Go-Plugin-Hooks (PreLLM/PostLLM/HTTPTransport/StreamChunk/PreMCP/PostMCP); `runtime_reversible` löst Platzhalter **nur in Logs** auf, nicht beim Client; Go-Plugins: exakte Go-Version, nur Linux/macOS, kein Windows, WASM deprecated | Bestens analysiert (Vorlage); Top-10-Ranking 2026; OSS-Plugin-Pfad (Variante B) ist der einzige Weg zu voller PGE-Semantik am Gateway ohne Enterprise-Lizenz |
| **Azure AI Gateway** | Managed (Preview, auf Azure API Management) | Content Guardrails: Prompt Shields (Jailbreak UPIA + indirekte Injektion XPIA), Content Filters (Hate/SelfHarm/Sexual/Violence, Severity 0–7), Blocklists, Block via `400`; Policies/Expressions; MCP-Federation | Enterprise-Glaubwürdigkeit + Procurement-Kanal in Azure-Shops; **aber**: Microsoft-Absorptionsrisiko (Azure AI Language PII existiert als Dienst, Bifrost integriert es bereits), Preview-Status, verwalteter Dienst = neue AVV. Konditional, zuletzt |
| **Kong AI Gateway** | Self-hosted/hybrid, Plugins | Guardrails/Rate-Limiting-Advanced/MCP-Tooling; Quellenlage widersprüchlich: „block-only" (Fiddler) vs. „AI Sanitizer"-Redaktion (Marktblog) — verifizieren | Adapter nur on demand (G3) |
| **Portkey** | Hosted + self-hosted | Guardrails mit **block und redact** für PII/Secrets | Adapter nur on demand (G3) |
| Randbeobachtung | Vercel, Cloudflare, nexos.ai u. a. | PII-Controls/SOC-2-Angaben in Paid-Tiers; „Best-of"-Listen 2026 nennen PII-Redaktion als Gateway-Standardfeature | Beobachten; Feature-Absorption laufend prüfen (Kill-Kriterium E5) |

Zentraler struktureller Befund — anders als bei Microsoft/Anthropic in Kanal 1–3 **wollen** Gateway-Anbieter Plugins: Sie verkaufen Infrastruktur, nicht die letzte Guardrail-Meile. Absorptionsrisiko besteht (eingebaute Presidio-Integrationen), aber die Tür für Partnerschaften steht offen — Bifrost-Doku zeigt mit dem Presidio-Integrationpfad genau diese Konsumtionsbereitschaft.

#### 1.4 Differenzierungsfeld PGE (ehrlich, beidseitig)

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

#### 1.5 Verdicts je Integrationsoption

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

#### 1.6 Portfolio-Einordnung (Kanal 4 von 4)

Die Coverage-Logik aus `mcp-server-vs-plugin-evaluierung.md` (Anhang A dort) erweitert sich: **Extension (Human-Chat, device-local) + Hooks/CI (Dev-Workflow) + Gateway (API-/Agenten-/App-Traffic, tenant-local)** = drei deterministische Gates mit unterschiedlichen Trust-Boundaries, plus MCP-Server als advisory Ergänzung. Der Gateway-Kanal **schließt die bislang größte offene Lücke** (programmatischer API-Traffic), ersetzt aber keinen anderen Kanal. Details in Anhang A.

#### 1.7 Zielgruppe (Kurzfassung; Messaging in Teil 2)

Neue Einstiegs-Persona: **Gateway-/Platform-Operator** — das Team, das LiteLLM/Bifrost/Kong bereits betreibt. Diese Persona kennt Egress-Kontrolle, Budgets, Key-Management und hat Schmerz bei „Agenten schicken alles zum Provider". Sie existiert in der Zielgruppe der Kanäle 1–3 nicht als Käufer und ist der schnellste Weg in regulierte EU-Unternehmen, **vorausgesetzt die Organisation betreibt bereits ein self-hosted Gateway**. Wer kein Gateway betreibt, ist für diesen Kanal kein früher Kunde — das ist die zentrale ICP-Einschränkung.

### Marketing-Claim-Matrix (AI-Gateway-Kanal)

Bezug: `docs/status/claim-matrix.md` ist „authoritative"; ihre fünf Doku-Regeln gelten unverändert. Legende: ✅ = mit Scope haltbar (Evidenz existiert oder wird im jeweiligen Schritt erzeugt) · ⚠️ = nur mit Scope + Evidenz aus Teil 3 · ❌ = verboten / nicht haltbar. **Status „geplant" heißt: Claim erst nach Evidenz-Generierung des jeweiligen Schritts verwenden (R3).**

#### 2.1 Claim-Tabelle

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

#### 2.2 Formulierungs-Leitfaden

- **Erlaubte Verben (mit Scope):** erkennt · markiert · redigiert (nur mit Redaction-/Gate-Scope) · blockt (nur Block-Modus + gerouteter Traffic) · ergänzt (statt „ersetzt" bei Presidio/Konkurrenz) · unterstützt (bei DSGVO/AI-Act) · stellt wieder her (nur nach H2/H3-Evidenz).
- **Verbotene Wörter/Claim-Muster** (Claim-Matrix-Disziplin, ergänzt um Gateway-Fälle): konform · zertifiziert · garantiert · non-bypassable · 100 % · enterprise-grade · unveränderlich · „jeden LLM-Aufruf" (ohne Routed-Scope) · „device-local" (am Gateway-Kanal, R7) · „besser als Presidio" (ohne Benchmark-Evidenz).
- **Neue Regel R7 (Claim-Shift):** Jede öffentliche Aussage muss den Kanal benennen. „Lokal" heißt bei der Extension „auf dem Gerät", beim Gateway „im Tenant". Vermischung ist ein Kündigungsgrund für die Glaubwürdigkeit der gesamten Claim-Matrix.

#### 2.3 Persona-Messaging

| Persona | Rolle im Kauf | Kern-Botschaft | Caveat in der Kommunikation |
|---|---|---|---|
| Gateway-/Platform-Operator (neu) | Betreiber, technischer Entscheider | „PII-Gate in Ihrem bestehenden Gateway — Presidio-Drop-in, self-hosted, ohne Gateway-Enterprise-Upgrade" | Latenz-/SLO-Verantwortung teilen; Versionstest-Matrix zeigen |
| Platform-Eng-Lead | Sponsor | „Ein Policy-Source-of-Truth (signierte Bundles) für Extension und Gateway, kompiliert in Gateway-Config" | Zwei-Control-Planes-Integration ist Projektarbeit (H5), kein Klick |
| CISO | Budget-Owner | „Egress-Kontrolle für LLM-Traffic, Block-Modus, Metadata-only-Audit, Not-Aus mit Degraded-Mode" | Kein DLP; Shadow-Traffic-Lücke dokumentiert |
| DPO | Veto/Berater | „Datenminimierung: Provider erhält (bei Vollsemantik) typisierte Platzhalter statt Original-PII; DPIA-Template wird mitgeliefert" | Gateway sieht Klartext — neue Trust-Boundary, AVV mit Gateway-Betreiber, Claims 16 beachten |
| Betriebsrat (DACH) | Veto bei Überwachungsbefürchtung | „Metadata-only: keine Inhaltslogs, keine promptbasierte Leistungskontrolle, Content-Logging-off wird erzwungen (H6)" | Gateway-Content-Logs des Betreibers außerhalb PGE-Kontrolle → Assert + Vertragsempfehlung |
| Procurement | Abschluss | „Apache-2.0-Kern + Enterprise-Module (ADR 0009); Selbst-Hosting; keine Cloud-Pflicht" | Enterprise-Module bei LiteLLM/Bifrost-Guardrails sind Fremd-Lizenzen, nicht PGE-Kosten |

#### 2.4 ICP (Ideal Customer Profile)

EU-/DACH-Unternehmen (Mittelstand ab ~500 MA bis Konzern), die **bereits ein self-hosted AI-Gateway betreiben oder fest geplant haben** (LiteLLM, Bifrost; sekundär Kong/Portkey self-hosted), **Agenten- oder LLM-App-Traffic in Produktion** haben und **regulierte/PII-tragende Daten** verarbeiten. Sekundärspäter: Azure-Shops mit Foundry/APIM-Strecke (Stream I, nur mit Design-Partner). Explizite Anti-Persona für diesen Kanal: Unternehmen ohne Gateway-Betrieb — sie brauchen erst die Infrastruktur, dann das Guardrail (Lead-Nurturing, kein Early-Pilot).

#### 2.5 Kommunikations-Empfehlungen

1. **Claim-Trennung proaktiv machen:** Zwei-Produkt-Erzählung („device-local" Extension / „tenant-local" Gateway) als Feature, nicht als Schwäche — mit R7-Disziplin und Beispielformulierungen für Sales.
2. **Presidio-Drop-in als Einstiegsnarrativ:** „Kein Rip-and-Replace — Ihr Gateway kennt Presidio bereits, wir sind der bessere Analyzer." Reduziert Adoption-Friction und umgeht Vergleichsdeals mit Guardrail-Suiten.
3. **Round-Trip (De-Anonymisierung) als Unikat erst nach Evidenz:** Dann mit Abgrenzung zu Bifrost-`runtime_reversible` (nur Log-Reveal) und LLM Shield Proxy (Konzept-Präzedenz, OSS). Bis dahin: nicht erwähnen.
4. **EU-Entity-Fokus mit Benchmark-Zahlen:** IBAN/Steuer-ID/Personalausweis plus signierte Firmenregeln; Zahlen aus der OpenPII-Benchmark-Familie (`benchmark:openpii*` in `package.json`), erweitert um Gateway-Korpora (S0.4).
5. **Latenz-Transparenz als Zuverlässigkeitssignal:** p95-Budgets pro Pipeline-Stufe veröffentlichen (Pattern vs. NER getrennt); Gateways verkaufen Performance — Ehrlichkeit hier ist Differenzierung.
6. **Coverage-Ehrlichkeit als Marke:** Bypass-Doku (Shadow-Traffic, Hosted-IDE-Assistenten, Browser-Chat) in jede Gateway-Angebotsunterlage — konsistent mit README-Grenzen der Extension und R6.
7. **Rechtspaket mitliefern:** DPIA-Template, AVV-Baustein für Gateway-Betrieb, Betriebsrats-Handzettel (DACH). Der Kanal erzeugt neue Trust-Boundaries — wer die Dokument-Arbeit abnimmt, gewinnt den DPO.
8. **Kein „DLP-Ersatz"-Positioning:** Der Kanal verkauft LLM-Egress-Kontrolle mit EU-PII-Fokus; alles andere tritt in Konkurrenz mit Enterprise-DLP-Suiten, die PGE nicht gewinnen kann.

### Prinzipien R1–R8

| # | Prinzip |
|---|---|
| R1 | **Ein-Stream-Regel:** Der Gateway-Stream läuft nicht parallel zu MCP-/IDE-Streams über Phase 0 hinaus; gemeinsame Engine-Extraktion (S0.2) bedient alle Kanäle |
| R2 | **Evidenzregel:** Jeder Schritt endet mit Befehl + Exit-Status + Artefakt (Report, Test-Suite, Matrix) |
| R3 | **Claim-Regel:** Kein Marketing-Claim ohne Zeile in 2.1 bzw. `docs/status/claim-matrix.md` |
| R4 | **Datierte Kill-Kriterien:** 8-Wochen-Prüfung je Stream (3.4) |
| R5 | **Privacy-Guard je Kanal:** Adapter/Plugin verweigert Start bei aktivem Content-Logging (Config-Assert); Audit metadata-only; Telemetry off |
| R6 | **Bypass-Doku je Gate:** Shadow-Traffic, direkte Keys, Hosted-IDE-Assistenten, Browser-Chat dokumentiert und in Angebotsunterlagen |
| R7 | **Claim-Shift-Regel (neu):** „device-local" nur für die Extension; Gateway-Kanal ausschließlich „self-hosted/tenant-local" |
| R8 | **Betriebsreife-Regel (neu):** Gateway-Plugin ist Produktionsinfrastruktur: SLO, Circuit-Breaker/Degraded-Mode, Last- und Upgrade-Tests sind Eintrittskarten, keine Enhancements |

### Stream I — Azure AI Gateway (konditional, zuletzt)

#### I0 — Spike + Go/No-Go-ADR

- **Ziel:** Machbarkeit prüfen: Azure AI Gateway (Preview, APIM-basiert) via Policy-Expressions/Callout auf den PGE-Detektionsservice; Content-Safety-Lab-Muster als Referenz; EU-Region-Deployment; nur mit Azure-Shop-Design-Partner starten.
- **Herausforderungen:** Preview-Status/API-Churn; Latenz (Policy-Callout pro Request); verwalteter Dienst → AVV-Datenverarbeitung neu bewerten; genaue Policy-Mechanik des AI-Gateway-Tiers unverifiziert (offene Frage 4).
- **Gefahren:** **Microsoft absorbiert** (Azure AI Language PII existiert als Dienst, Bifrost integriert es bereits) — das Fenster kann sich schließen, deshalb nur konditional; Spike ohne Partner = Forschung ohne Marktbezug (G0-Logik gilt auch hier).
- **Gate I0:** Go/No-Go-ADR mit Latenzmessung, Kosten pro Callout, Rechts-Clearance; ohne Go: Stream bleibt geschlossen.

#### I1/I2 — Pilot + Distribution (nur nach I0-Go)

- **Ziel:** Pilot: Content-Safety-Policies + PGE-Callout-Kombination (Block via `400`-Semantik), dann Distribution über Marketplace/Private Offer.
- **Herausforderungen/Kosten:** Callout-Kosten pro Request; Azure-Procurement-Zyklus (lang); Preview→GA-Migrationspfad.
- **Gefahren:** Feature-Stillstand nach GA-Brüchen; Preisdruck durch natives Content-Safety-Bundling.
- **Gate I1/I2:** Pilot-Zahlen wie G1/G2; Marketplace-Anforderungen erfüllt (SBOM, Sigstore — vorhanden aus dem Extension-Release-Prozess).

### Datierte Kill-Kriterien (8-Wochen-Rhythmus)

| ID | Kriterium | Datum/Trigger | Konsequenz |
|---|---|---|---|
| E1 | G0 nicht erfüllt | 2027-Q1 | Kein Gateway-Code; Kanal ruht; Re-Evaluation nur bei neuer Nachfrage |
| E2 | Kein Pilot-Gateway nach G1/G2 produktiv | G-Start + 8 Wochen | Stream G stoppen; Ursachenanalyse (Preis? Latenz? Detection-Qualität?) |
| E3 | LiteLLM built-in PII-Masking deckt EU-Entities + Custom-Regeln ab | Beobachtung 2027-Q2 | LiteLLM-Adapter neu bewerten; Differenzierung nur noch über Vault/Audit |
| E4 | Bifrost-Guardrail-API/ABI-Churn ohne Upgrade-Pfad | fortlaufend | Variante B/O3 zurückstellen; auf A0/O1 beschränken |
| E5 | Azure AI Gateway liefert natives EU-PII-Redaction-Feature | fortlaufend | Stream I killen |
| E6 | Keine 2 Partner mit schriftlicher De-Anonymisierungs-Pflicht | G2 + 8 Wochen | Stream H nicht starten (A0/A-Genüge dokumentieren) |

Die IDs E1–E6 entsprechen den früheren K1–K6 dieses Abschnitts; die Plan-Kill-Kriterien in Abschnitt 6 bleiben K1–K6:

| Früher (Abschnitt 13) | Heute |
| --- | --- |
| Alt K1 | E1 |
| Alt K2 | E2 |
| Alt K3 | E3 |
| Alt K4 | E4 |
| Alt K5 | E5 |
| Alt K6 | E6 |

### Betriebs- und Sicherheitsgefahren (Principal-Reviewer-Übersicht)

1. **Fail-closed-Blasteradius:** Am Gateway blockt der Guardrail bei Ausfall potenziell **den gesamten AI-Traffic des Unternehmens** (Vorlage: „Fail-closed kann gesamten AI-Traffic blockieren"). Degraded-Mode/Circuit-Breaker sind R8-Eintrittskarte, keine Option.
2. **Trust-Paradox:** Das Plugin sieht **aller Klartext vor der Redaktion** — PGE wird zur datenreichsten Komponente im Tenant, datenreicher als der Model-Provider. Metadata-only-Disziplin (R5) gilt hier mit Nachdruck; Inhaltsdaten dürfen nirgends persistieren.
3. **Vault = Reidentifikations-Datenbank:** Neuer, hochwertiger Angriffsziel-Asset; KMS, TTL, Tenant-Isolation, Vier-Augen, DPIA (H1).
4. **ABI-/Upgrade-Kopplung:** Go-Plugins nur Linux/macOS, `.so` pro Bifrost-Version/Architektur, kein Windows; Upgrade-Matrix ist laufende Betriebslast (R8).
5. **Cache-Poisoning:** Semantic Cache mit pseudonymisierten Requests ohne Isolation → Cross-Session-Restoration-Fehler; Isolation testen, nicht nur konfigurieren (G2).
6. **Zwei Control Planes:** Signierte Bundles vs. CEL/Guardrail-Config — ohne Compiler (H5) driftet Enforcement zwischen Kanälen.
7. **Neue Rechtsarbeit:** DPIA, Betriebsrat (DACH), AVV mit Gateway-Betreiber — Arbeit, die die Extension nie brauchte; ohne sie blockiert der DPO die Pilot-Produktivsetzung (S0.1-Commit „Rechts-Clearance").

### Anhang A – Coverage-Matrix mit Gateway-Kanal

| Leak-Pfad | Extension (Browser) | IDE-Plugin/Hooks/CI | MCP-Server (advisory) | **Gateway (Kanal 4)** |
|---|---|---|---|---|
| Web-Chat-Paste (Human) | ✔ deterministisch | ✖ | ✖ | ✖ (Chat-UIs routen nicht) |
| IDE-Workspace/Commits | ✖ | ⚠️ assistiv; CI ✔ deterministisch | ✖ | ✖ |
| CLI-/Agenten-Kontext | ✖ | ⚠️ Hooks | ⚠️ nur wenn Agent Tools nutzt | ⚠️ nur wenn Agent via Gateway routet |
| App-/SDK-API-Traffic | ✖ | ✖ | ✖ | **✔ deterministisch (geroutet)** — die Lücke, die vorher offen war |
| MCP-Tool-Traffic | ✖ | ✖ | ⚠️ advisory | ⚠️ via Gateway-MCP-Federation/Hooks (H4) |
| Direkte Provider-Keys (Shadow) | ✖ | ✖ | ✖ | ✖ — **dokumentieren (R6), kein Kanal deckt dies ab** |

Fazit der Matrix: Der Gateway-Kanal schließt die größte bislang ungedeckte Lücke (programmatischer API-Traffic), deckt aber als einziger Kanal keine der anderen Zeilen vollständig — Portfolio-Logik (Koexistenz D) ist Produktstrategie, nicht Verzicht.

### Anhang B – Offene Fragen

**Aus der Bifrost-Vorlage (dort Abschnitt 7, unverändert gültig):** Ergänzung oder Ersatz zur Extension? Platzhalter-Restaurierung im Client Pflicht? Bifrost OSS-Plugin oder Enterprise-Guardrails? OIDC/SSO mit Per-User-Zuordnung am Gateway? Deutsch/EU-Entity-Fokus (IBAN, Ausweis, Steuer-ID)? Latenzbudget pro Request? Wer darf Mappings sehen? Erwartete Zertifizierung/Prüfung?

**Neu aus der Scope-Ausweitung:**

1. LiteLLM: OSS/Enterprise-Tier-Grenze für built-in-Presidio-Callbacks exakt verifizieren (G1) — Quelle deutet auf Enterprise-Pflicht.
2. LiteLLM Custom-Guardrail-API im OSS-Rahmen: Umfang/Stabilität für einen PGE-Callback (G1-Alternative).
3. Kong: „block-only" (Fiddler) vs. „AI Sanitizer"-Redaktion (Marktblog) — widersprüchlich, vor Adapter-Entscheidung klären (G3).
4. Azure AI Gateway: Policy-Callout-Mechanik (`send-request`-Äquivalent) im AI-Gateway-Tier machbar? Preview-Bruchrisiko? (I0).
5. Bifrost-ABI: Upgrade-Versprechen/Support-Fenster pro Release (R8-Planung, E4).
6. LLM Shield Proxy (OSS, Session-Vault, LiteLLM-Integration): Positionierung als Konkurrenz, Kooperations- oder Referenzobjekt? Einordnung vor dem ersten Round-Trip-Marketing (Claim 4).
7. Windows-Betrieb: Go-Plugins nur Linux/macOS — Partner-Landschaft vor Varianten-Entscheid prüfen (O3).
8. DPO-/Legal-Sign-off (Issue #23) gilt auch für alle Gateway-Claims; DPIA-Template muss vor Produktivsetzung (G3) vorliegen.

### Anhang C – Quellen

**Vorlage (interner Entwurf, nicht im Repo):** Bifrost-Stufenplan (Stand 2026-12-04; Bifrost `1b9b36d`, PGE `3ba1187`/v0.6.0) — Hook-Tabellen, Varianten A0–D, Bewertungsmatrix, Herausforderungen 1–7, Stufenplan, „Nicht geprüft"-Hinweise.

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

**Repo-intern:** `README.md` · `docs/status/claim-matrix.md` · `package.json` (`benchmark:openpii*`, `validate:ci`) · `src/offscreen/detection.ts` · `src/offscreen/ner-provider.ts` · `benchmark/detection-harness.ts` · `crate/src/ner.rs` (Stub) · `native-messaging-host/` · ADR 0007 (SIEM-Export) · ADR 0009 (Lizenzmodell) · Issue #23 (DPO-/Legal-Sign-off)

*Nicht geprüft: Bifrost-Enterprise-Quellcode (nicht im OSS-Repo) und PGE-Detektionsqualität auf Gateway-Corpora (Vorlage-Anmerkung, bleibt gültig); LiteLLM-Tier-Grenzen und Azure-Policy-Mechanik sind Dokumentations-Befunde, keine Code-Befunde. Alle Teil-3-Streams sind Planung ohne Implementierung.*

## 14. Aus der Bifrost-Integrationsanalyse (zusammengeführt am 2026-12-12)

> Variantenbezug: Diese Analyse betrifft die Gateway-Variante (V4) der PGE-Produktfamilie, nicht das Gesamtprodukt (siehe `docs/strategy/produktvarianten.md`, ADR 0017).

**Stand:** 2026-12-04
**Geprüft:** Bifrost `1b9b36d` (2026-12-04) gegen Privacy Guardrail Enterprise (PGE) `3ba1187` / v0.6.0
**Ziel:** Bewertung, wie PGE in Bifrost integriert werden kann, inklusive Varianten, Vor-/Nachteilen und Herausforderungen.

### Kurzfazit

- **Technisch machbar:** Bifrost bietet passende Erweiterungspunkte (Guardrail-Provider, CEL-Regeln, Redaction, Go-Plugin-Hooks für LLM/MCP/HTTP/Streaming).
- **Keine 1:1-Portierung:** PGE ist clientseitige Paste-Interception mit Review-Overlay und lokalem Vault; Bifrost ist ein serverseitiges Gateway. Ein Großteil der PGE-UX und des Privacy-Modells geht verloren oder muss neu gebaut werden.
- **Schnellster Weg:** Presidio-kompatible Fassade vor der PGE-Detektion, genutzt über Bifrosts bestehenden Presidio-Provider. Kein Bifrost-Code, aber **keine De-Anonymisierung** und kein Vault.
- **Einziger Weg mit PGE-Semantik:** Go-Plugin mit eigener Mapping- und Vault-Schicht (reversible Pseudonyme, De-Anonymisierung, MCP, Streaming). Höchster Aufwand.
- **Größte Risiken:** Privacy-Claim kippt von „verlässt das Gerät nie“ zu „verlässt das Tenant-Netz nie“; Detektion muss als Service extrahiert werden (Rust-NER ist ein Stub, NER läuft über Transformers.js); Streaming/Cache/Tool-Calls sind komplex; Bifrosts Guardrails sind Enterprise-Features.

### 1. Bifrost: Andockpunkte

Bifrost ist ein Go-basiertes AI-Gateway (Apache-2.0, OSS) mit 23+ Providern hinter einer OpenAI-kompatiblen API.

| Hook / Feature | Bedeutung für PGE |
|---|---|
| `PreRequestHook` | Einmal pro Request, Routing |
| `PreLLMHook` / `PostLLMHook` | Typisierter Request/Response, pro Provider-Versuch |
| `HTTPTransportPre/PostHook` | Rohe HTTP-Ebene |
| `HTTPTransportStreamChunkHook` | Streaming-Chunks |
| `PreMCPHook` / `PostMCPHook` | MCP-Tool-Aufrufe/-Ergebnisse |
| Guardrails (Enterprise) | CEL-Rules + Profiles, `detect_only`/`block`/`redact`, `runtime`/`logs_only`/`runtime_reversible`, LLM + MCP |
| `fail_closed` | Default **false** = fail open; für PGE auf `true` setzen |
| Content-Logging | Konfigurierbar; für PGE restriktiv setzen |
| Semantic Cache | Nur mit Cache-Key; für pseudonymisierte Requests deaktivieren oder isolieren |

**Wichtig:** Die Guardrail-Provider-Logik liegt laut Doku im Enterprise-Backend; im OSS-Repo sind nur UI-Fallbacks. Ein eigener Provider ist ein Enterprise-/Partner-Thema.

**Bifrost kann PII bereits:** Presidio, Azure AI Language PII, Custom Regex (US-lastiges PII-Template), Secrets Detection (Gitleaks). PGE muss sich über **IBAN/EU, NER, signierte Firmenregeln, Vault und Audit-Kette** differenzieren.

**Zwei Limitierungen:**
1. Bifrosts `runtime_reversible` löst Platzhalter nur in Bifrost-Logs auf (`Logs:Reveal`), nicht beim Client. PGE will die Antwort im Browser de-anonymisieren.
2. Go-Plugins: dynamischer Build, exakte Go-Version, nur Linux/macOS, kein Windows. WASM-Plugins sind deprecated.

### 2. PGE: was übertragbar ist

| Schicht | Technik | Bifrost-Relevanz |
|---|---|---|
| Extension | TypeScript/Svelte, MV3, Content Scripts, Review-Overlay | Nur UX-Referenz |
| Detektion | Rust/WASM (RE2, Company Rules) + NER über Transformers.js | **Ja, als Service extrahierbar** |
| Enterprise-Host | Go NMH: signierte Regeln, Policy, OS-Keystore, SIEM | Teilweise wiederverwendbar |

**Kritisch:** `crate/src/ner.rs` ist ein Stub; die echte NER läuft über Transformers.js in `src/offscreen/detection.ts`. Es gibt **keinen eigenständigen Detektionsdienst** und keine stabile HTTP-API. Jede Integration braucht zuerst einen PGE-Detektionsservice (Node-Sidecar oder Neuimplementierung).

**PGE-Stärken:** IBAN, NER, Ed25519-signierte Firmenregeln, Vier-Augen-Lebenszyklus, Identity Vault, metadata-only Audit mit Hash-Kette/HMAC, Fail-closed-Paste-Gate, Kill-Switch, EU/Offline.

**PGE-Grenzen:** nur vier Chat-Seiten, nur Paste, kein Typing/Drag-and-Drop, kein MCP, keine multimodalen Inhalte, kein Review im API-Traffic, keine Zertifizierung, Public Beta, keine Server-API/Mandantenfähigkeit.

### 3. Integrationsvarianten

#### A0 — Presidio-kompatible Fassade (schnellster Pilot)

PGE implementiert `POST /analyze` im Presidio-Format; Bifrost nutzt seinen bestehenden Presidio-Provider.

```
Client → Bifrost → Presidio-Provider → /analyze → PGE-Detektionsservice
                         ↓
                 Bifrost redigiert/blocks/loggt
```

- **Zu bauen:** HTTP-Service, Entity-Mapping (`EMAIL → EMAIL_ADDRESS`, `IBAN → IBAN_CODE`), Sprach-Mapping, Health/Timeout.
- **Fallstrick:** PGE liefert Byte-Offsets, Presidio Character-Offsets. Bei Umlauten/Emoji konvertieren.
- **Pro:** Kein Bifrost-Code, nutzt Guardrails/Redaction/Logging/MCP, schnellster lauffähiger Pilot.
- **Contra:** Keine De-Anonymisierung, kein Vault, keine Review-UX; Bifrost Enterprise nötig; PGE wird reines Detektionsbackend.
- **Aufwand:** niedrig–mittel.

#### A — Nativer Bifrost-Guardrail-Provider

PGE als eigener Provider (analog Presidio) in Bifrost Enterprise.

- **Pro:** First-Class-UX, Profile, chained profiles, `fail_closed`, Sampling, MCP, Reporting.
- **Contra:** Enterprise-Code/Partnerschaft nötig; weiterhin keine Client-De-Anonymisierung; Kopplung an Provider-API.
- **Aufwand:** mittel–hoch.

#### B — Go-Plugin (OSS, volle Kontrolle)

Plugin mit `PreLLMHook`, `PostLLMHook`, Stream- und MCP-Hooks; ruft PGE-Detektion auf, speichert Mapping im Vault, restauriert Antworten.

```
Client → Bifrost → PGE-Plugin (PreLLM)
                      ├─ Detektionsservice → Spans
                      ├─ Vault → Pseudonyme
                      └─ Context → Mapping
                  → Provider
Provider → PGE-Plugin (PostLLM/Stream) → De-Anonymisierung → Client
```

- **Zu bauen:** Detektions-Client, Server-Vault (per User/Tenant, AES-256-GCM, KMS, TTL), Mapping/Placeholder, Streaming-Restorer, Policy-Loader, Audit-Emitter, Fail-closed/Circuit-Breaker, Cache-Isolation.
- **Pro:** Einzige Variante mit echter PGE-Semantik; läuft auf OSS; MCP/Streaming möglich; keine Enterprise-Lizenz.
- **Contra:** Höchster Aufwand; Go-Plugin-ABI; In-Process-Risiko; Upgrade-Kopplung; eigene Guardrail-Logik; Sicherheitsreview.
- **Aufwand:** hoch.

#### C — HTTP-Sidecar vor Bifrost

Proxy parst Requests, redigiert, leitet an Bifrost weiter, restauriert Antworten.

- **Pro:** Keine Bifrost-Änderung; funktioniert mit jedem Gateway; schneller MVP.
- **Contra:** Provider-Formate (OpenAI/Anthropic/GenAI/Bedrock), SSE/Tool-Calls selbst beherrschen; Bypass möglich; Extra-Hop; keine Governance-/Audit-Integration.
- **Aufwand:** mittel, abhängig von Provider-Abdeckung.

#### D — Koexistenz statt Datenpfad-Integration

Extension bleibt Human-Chat-Schutz, Bifrost API-/Agenten-Schutz; gemeinsam genutzt werden signierte Regeln, Policy-Schema, Audit-Events und Entity-Typen.

- **Pro:** Erhält Device-local-Privacy; kein neuer Trust-Boundary; geringstes Risiko; deckt beide Welten.
- **Contra:** Zwei Produkte/Control Planes; Policy-Drift; kein zentrales Browser-Enforcement.
- **Aufwand:** niedrig.

### 4. Bewertungsmatrix

| Kriterium | A0 Presidio-Fassade | A Provider | B Go-Plugin | C Sidecar | D Koexistenz |
|---|---|---|---|---|---|
| Aufwand | niedrig | mittel–hoch | hoch | mittel | niedrig |
| Bifrost-Codeänderung | keine | Enterprise/Partner | OSS-Plugin | keine | keine |
| Reversible De-Anonymisierung | nein | nein (nur Log-Reveal) | **ja** | ja | n/a |
| Review-Overlay | nein | nein | nein | nein | **ja** |
| MCP/Tool-Calls | ja | ja | ja | nein | nein |
| Streaming | Bifrost-managed | Bifrost-managed | eigene Logik | eigene Logik | n/a |
| Privacy-Modell | Gateway sieht Klartext | Gateway sieht Klartext | Gateway sieht Klartext | Gateway sieht Klartext | **device-local** |
| Betriebsrisiko | niedrig | mittel | hoch | mittel | niedrig |
| Lizenz | Bifrost Enterprise | Bifrost Enterprise | Apache-2.0 | Apache-2.0 | Apache-2.0 |
| Upgrade-Risiko | niedrig | mittel | hoch (ABI) | niedrig | niedrig |

### 5. Harte Herausforderungen

1. **Privacy/Recht:** Gateway sieht Klartext vor der Redaktion → neue DPIA, Betriebsrat, DPA, Logging-/Reveal-Policy. Claim ändern auf „verlässt das Tenant-Netz nicht“.
2. **Detektionsservice:** Node-Sidecar mit vorhandenem Benchmark-/Offscreen-Code; Modell-Assets, Warmup, CPU/GPU, Timeout, Batching, Sprache/Entity-Abdeckung, strukturierte Inhalte/JSON/Code.
3. **Vault/Mapping:** Bifrosts Redaction reicht nicht; Server-Vault mit KMS, Rotation, TTL, Löschung, Konkurrenz, Audit; Platzhalter pro Request/Session eindeutig; Identität über OIDC/SSO statt geteilter API-Keys.
4. **Streaming/Cache:** De-Anonymisierung über SSE-Chunks, Tool-Call-Deltas, Reasoning; Puffern kostet TTFT; Semantic Cache für pseudonymisierte Requests deaktivieren oder per Mapping-ID keyen.
5. **Policy/Audit:** PGE (signierte Bundles, Intune, Vier-Augen) vs. Bifrost (CEL, RBAC, OIDC) = zwei Control Planes; gemeinsame Quelle/Compiler nötig. Audit: metadata-only/HMAC vs. Content-Logs/Reveal; Content-Logging aus, Event-Semantik zusammenführen.
6. **Betrieb/ABI:** `.so` pro Bifrost-Version/Architektur, Linux/macOS, kein Windows; Signierung/SBOM; Upgrade-Tests; Fail-closed kann gesamten AI-Traffic blockieren → Circuit Breaker/Degraded Mode.
7. **Wettbewerb:** Presidio ist etablierter und mehrsprachiger; PGE muss IBAN/EU, NER, signierte Regeln, Vault und Audit als Mehrwert belegen.

### 6. Empfehlung: Stufenplan

**Stufe 0 – Entscheidung (1–2 Wochen)**
Human-Chat oder API/Agenten? De-Anonymisierung Pflicht? Bifrost OSS oder Enterprise? Sprachen/Entities? Latenz-/Durchsatzbudget?

**Stufe 1 – Detektionsservice + Presidio-Fassade (4–8 Wochen)**
PGE-Detektion als HTTP-Service extrahieren; Presidio-`/analyze`-Fassade inkl. Byte→Character-Offsets; Pilot gegen Bifrost Enterprise; Benchmark gegen Presidio.

**Stufe 2 – Go-Plugin für reversible Pseudonymisierung (8–16 Wochen)**
Nur wenn Nachfrage und De-Anonymisierung bestätigt; Plugin mit Pre/Post/Stream/MCP, Server-Vault, Mapping, Cache-Isolation, Fail-closed; Security-/Last-/Upgrade-Tests.

**Stufe 3 – Enterprise-Provider/Partnerschaft**
Nativer Provider in Bifrost Enterprise, gemeinsame Policy-/Audit-Schnittstelle, Zertifizierungsunterlagen; alternativ OSS-Plugin.

**Nicht empfehlenswert:**
- NER nach Go portieren (hoher Aufwand, Qualitätsrisiko).
- Bifrost forken oder Core-Änderungen upstreamen.
- Semantic Cache für pseudonymisierte Requests aktiv lassen.
- „Device-local“ als Privacy-Claim für Gateway-Variante beibehalten.

### 7. Offene Entscheidungen

1. Ergänzung zur Extension oder Ersatz?
2. Müssen Platzhalter im Client wieder aufgelöst werden? (Nein → A0/A reicht.)
3. Bifrost OSS-Plugin oder Enterprise-Guardrails?
4. Gibt es OIDC/SSO und Per-User-Zuordnung am Gateway?
5. Deutsch/EU-Fokus? IBAN, Personalausweis, Steuer-ID?
6. Latenzbudget pro Request? NER ist der Kostentreiber.
7. Wer darf Mappings sehen? Content-Logging aus?
8. Wird eine Zertifizierung/Prüfung erwartet, die PGE heute nicht hat?

### Quellen

**Bifrost**
- `README.md`
- `docs/plugins/getting-started.mdx`, `writing-go-plugin.mdx`, `building-dynamic-binary.mdx`, `sequencing.mdx`
- `docs/enterprise/guardrails.mdx`, `guardrails/redaction.mdx`, `guardrails/custom-regex.mdx`, `guardrails/secrets-detection.mdx`
- `docs/integrations/guardrails/presidio.mdx`
- `docs/features/observability/content-logging.mdx`, `docs/features/semantic-caching.mdx`
- `docs/architecture/core/request-flow.mdx`, `docs/architecture/core/plugins.mdx`
- `core/schemas/plugin.go`, `core/schemas/redaction.go`, `core/schemas/guardrailmetadata.go`

**PGE**
- `README.md`, `docs/ARCHITECTURE.md` (internes, nicht versioniertes Dokument), `docs/status/claim-matrix.md`
- `crate/src/ner.rs`, `crate/src/pipeline.rs`
- `src/offscreen/detection.ts`, `src/offscreen/ner-provider.ts`, `benchmark/detection-harness.ts`
- `native-messaging-host/README.md`
- `docs/management/executive-summary.en.md`, `docs/management/cto-technical-roadmap.en.md`

**Nicht geprüft:** Bifrost-Enterprise-Quellcode (nicht im OSS-Repo) und PGE-Detektionsqualität auf Gateway-Corpora. Die Aussagen zu Enterprise-Guardrails basieren auf der Doku, nicht auf dem Code; NER-Latenz/-Qualität müssen im Pilot gemessen werden.
