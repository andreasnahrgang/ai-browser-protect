# Privacy Guardrail Enterprise × Bifrost: Integrationsanalyse

**Stand:** 2026-12-04  
**Geprüft:** Bifrost `1b9b36d` (2026-12-04) gegen Privacy Guardrail Enterprise (PGE) `3ba1187` / v0.6.0  
**Ziel:** Bewertung, wie PGE in Bifrost integriert werden kann, inklusive Varianten, Vor-/Nachteilen und Herausforderungen.

---

## Kurzfazit

- **Technisch machbar:** Bifrost bietet passende Erweiterungspunkte (Guardrail-Provider, CEL-Regeln, Redaction, Go-Plugin-Hooks für LLM/MCP/HTTP/Streaming).
- **Keine 1:1-Portierung:** PGE ist clientseitige Paste-Interception mit Review-Overlay und lokalem Vault; Bifrost ist ein serverseitiges Gateway. Ein Großteil der PGE-UX und des Privacy-Modells geht verloren oder muss neu gebaut werden.
- **Schnellster Weg:** Presidio-kompatible Fassade vor der PGE-Detektion, genutzt über Bifrosts bestehenden Presidio-Provider. Kein Bifrost-Code, aber **keine De-Anonymisierung** und kein Vault.
- **Einziger Weg mit PGE-Semantik:** Go-Plugin mit eigener Mapping- und Vault-Schicht (reversible Pseudonyme, De-Anonymisierung, MCP, Streaming). Höchster Aufwand.
- **Größte Risiken:** Privacy-Claim kippt von „verlässt das Gerät nie“ zu „verlässt das Tenant-Netz nie“; Detektion muss als Service extrahiert werden (Rust-NER ist ein Stub, NER läuft über Transformers.js); Streaming/Cache/Tool-Calls sind komplex; Bifrosts Guardrails sind Enterprise-Features.

---

## 1. Bifrost: Andockpunkte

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

---

## 2. PGE: was übertragbar ist

| Schicht | Technik | Bifrost-Relevanz |
|---|---|---|
| Extension | TypeScript/Svelte, MV3, Content Scripts, Review-Overlay | Nur UX-Referenz |
| Detektion | Rust/WASM (RE2, Company Rules) + NER über Transformers.js | **Ja, als Service extrahierbar** |
| Enterprise-Host | Go NMH: signierte Regeln, Policy, OS-Keystore, SIEM | Teilweise wiederverwendbar |

**Kritisch:** `crate/src/ner.rs` ist ein Stub; die echte NER läuft über Transformers.js in `src/offscreen/detection.ts`. Es gibt **keinen eigenständigen Detektionsdienst** und keine stabile HTTP-API. Jede Integration braucht zuerst einen PGE-Detektionsservice (Node-Sidecar oder Neuimplementierung).

**PGE-Stärken:** IBAN, NER, Ed25519-signierte Firmenregeln, Vier-Augen-Lebenszyklus, Identity Vault, metadata-only Audit mit Hash-Kette/HMAC, Fail-closed-Paste-Gate, Kill-Switch, EU/Offline.

**PGE-Grenzen:** nur vier Chat-Seiten, nur Paste, kein Typing/Drag-and-Drop, kein MCP, keine multimodalen Inhalte, kein Review im API-Traffic, keine Zertifizierung, Public Beta, keine Server-API/Mandantenfähigkeit.

---

## 3. Integrationsvarianten

### A0 — Presidio-kompatible Fassade (schnellster Pilot)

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

### A — Nativer Bifrost-Guardrail-Provider

PGE als eigener Provider (analog Presidio) in Bifrost Enterprise.

- **Pro:** First-Class-UX, Profile, chained profiles, `fail_closed`, Sampling, MCP, Reporting.
- **Contra:** Enterprise-Code/Partnerschaft nötig; weiterhin keine Client-De-Anonymisierung; Kopplung an Provider-API.
- **Aufwand:** mittel–hoch.

### B — Go-Plugin (OSS, volle Kontrolle)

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

### C — HTTP-Sidecar vor Bifrost

Proxy parst Requests, redigiert, leitet an Bifrost weiter, restauriert Antworten.

- **Pro:** Keine Bifrost-Änderung; funktioniert mit jedem Gateway; schneller MVP.
- **Contra:** Provider-Formate (OpenAI/Anthropic/GenAI/Bedrock), SSE/Tool-Calls selbst beherrschen; Bypass möglich; Extra-Hop; keine Governance-/Audit-Integration.
- **Aufwand:** mittel, abhängig von Provider-Abdeckung.

### D — Koexistenz statt Datenpfad-Integration

Extension bleibt Human-Chat-Schutz, Bifrost API-/Agenten-Schutz; gemeinsam genutzt werden signierte Regeln, Policy-Schema, Audit-Events und Entity-Typen.

- **Pro:** Erhält Device-local-Privacy; kein neuer Trust-Boundary; geringstes Risiko; deckt beide Welten.
- **Contra:** Zwei Produkte/Control Planes; Policy-Drift; kein zentrales Browser-Enforcement.
- **Aufwand:** niedrig.

---

## 4. Bewertungsmatrix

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

---

## 5. Harte Herausforderungen

1. **Privacy/Recht:** Gateway sieht Klartext vor der Redaktion → neue DPIA, Betriebsrat, DPA, Logging-/Reveal-Policy. Claim ändern auf „verlässt das Tenant-Netz nicht“.
2. **Detektionsservice:** Node-Sidecar mit vorhandenem Benchmark-/Offscreen-Code; Modell-Assets, Warmup, CPU/GPU, Timeout, Batching, Sprache/Entity-Abdeckung, strukturierte Inhalte/JSON/Code.
3. **Vault/Mapping:** Bifrosts Redaction reicht nicht; Server-Vault mit KMS, Rotation, TTL, Löschung, Konkurrenz, Audit; Platzhalter pro Request/Session eindeutig; Identität über OIDC/SSO statt geteilter API-Keys.
4. **Streaming/Cache:** De-Anonymisierung über SSE-Chunks, Tool-Call-Deltas, Reasoning; Puffern kostet TTFT; Semantic Cache für pseudonymisierte Requests deaktivieren oder per Mapping-ID keyen.
5. **Policy/Audit:** PGE (signierte Bundles, Intune, Vier-Augen) vs. Bifrost (CEL, RBAC, OIDC) = zwei Control Planes; gemeinsame Quelle/Compiler nötig. Audit: metadata-only/HMAC vs. Content-Logs/Reveal; Content-Logging aus, Event-Semantik zusammenführen.
6. **Betrieb/ABI:** `.so` pro Bifrost-Version/Architektur, Linux/macOS, kein Windows; Signierung/SBOM; Upgrade-Tests; Fail-closed kann gesamten AI-Traffic blockieren → Circuit Breaker/Degraded Mode.
7. **Wettbewerb:** Presidio ist etablierter und mehrsprachiger; PGE muss IBAN/EU, NER, signierte Regeln, Vault und Audit als Mehrwert belegen.

---

## 6. Empfehlung: Stufenplan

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

---

## 7. Offene Entscheidungen

1. Ergänzung zur Extension oder Ersatz?
2. Müssen Platzhalter im Client wieder aufgelöst werden? (Nein → A0/A reicht.)
3. Bifrost OSS-Plugin oder Enterprise-Guardrails?
4. Gibt es OIDC/SSO und Per-User-Zuordnung am Gateway?
5. Deutsch/EU-Fokus? IBAN, Personalausweis, Steuer-ID?
6. Latenzbudget pro Request? NER ist der Kostentreiber.
7. Wer darf Mappings sehen? Content-Logging aus?
8. Wird eine Zertifizierung/Prüfung erwartet, die PGE heute nicht hat?

---

## Quellen

**Bifrost**
- `README.md`
- `docs/plugins/getting-started.mdx`, `writing-go-plugin.mdx`, `building-dynamic-binary.mdx`, `sequencing.mdx`
- `docs/enterprise/guardrails.mdx`, `guardrails/redaction.mdx`, `guardrails/custom-regex.mdx`, `guardrails/secrets-detection.mdx`
- `docs/integrations/guardrails/presidio.mdx`
- `docs/features/observability/content-logging.mdx`, `docs/features/semantic-caching.mdx`
- `docs/architecture/core/request-flow.mdx`, `docs/architecture/core/plugins.mdx`
- `core/schemas/plugin.go`, `core/schemas/redaction.go`, `core/schemas/guardrailmetadata.go`

**PGE**
- `README.md`, `docs/ARCHITECTURE.md`, `docs/status/claim-matrix.md`
- `crate/src/ner.rs`, `crate/src/pipeline.rs`
- `src/offscreen/detection.ts`, `src/offscreen/ner-provider.ts`, `benchmark/detection-harness.ts`
- `native-messaging-host/README.md`
- `docs/management/executive-summary.en.md`, `docs/management/cto-technical-roadmap.en.md`

**Nicht geprüft:** Bifrost-Enterprise-Quellcode (nicht im OSS-Repo) und PGE-Detektionsqualität auf Gateway-Corpora. Die Aussagen zu Enterprise-Guardrails basieren auf der Doku, nicht auf dem Code; NER-Latenz/-Qualität müssen im Pilot gemessen werden.
