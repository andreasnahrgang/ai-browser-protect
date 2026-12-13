<!-- doc-face: internal -->

# Gateway: Zielgruppen, Anbieter und Integrationswege

Stand: 2026-12-13. Internes Arbeitsdokument. Ergänzt `docs/strategy/ai-gateway-plugin-evaluierung.md`
und `docs/strategy/gateway-plugin-umsetzungsplan.md`. Marktangaben sind Momentaufnahmen und vor
jeder Kundenaussage zu verifizieren.

Dieses Dokument beschreibt Zielgruppen und Anbieter für die **Gateway-Variante (V4)** der
PGE-Produktfamilie. Es definiert nicht das Gesamtprodukt: Extension, MCP-Server und
VS-Code-Extension haben eigene Zielgruppen (siehe `docs/strategy/produktvarianten.md`,
ADR 0017).

## 1. Zielgruppen

### 1.1 Segmentierung

| Segment | Merkmale | Kaufmotiv | Gateway-Relevanz |
|---|---|---|---|
| **Regulierte Großunternehmen (DACH/EU)** | Finanz, Versicherung, Health, Energie, Automotive, Legal; Betriebsrat; DPO; hohe Compliance | Nachweisbare PII-Kontrolle, Audit, EU-Regeln | Hoch – betreiben meist self-hosted Gateways |
| **Mittelstand mit AI-Initiativen** | 100–1.000 MA, erste Copiloten im Einsatz | Schnell kontrollieren, ohne Big-Tech-Bindung | Mittel – oft noch kein Gateway |
| **Software-/AI-native Unternehmen** | Agenten, Developer-Tools, viele API-Keys | Schutz vor Datenabfluss, schnelle Integration | Hoch – haben Gateways bereits |
| **MSPs, Beratungen, Systemintegratoren** | Betreuen viele Kunden, verteilen Produkte | Wiederverkäuflich, Standardkonfiguration | Hoch als Kanal |
| **Öffentlicher Sektor / Bildung** | Extrem langsame Beschaffung, hohe Sensitivität | Datenschutz, keine Cloud-Pflicht | Mittel – langfristig, aber zäh |
| **Gateway-/Platform-Operatoren** | Betreiben LiteLLM/Bifrost/APIM für andere Teams | Ein Point of Control für alle AI-Nutzung | **Primäre Betreiberrolle** |

### 1.2 ICP und Anti-Persona

**ICP:** EU/DACH-Unternehmen ab ca. 500 Mitarbeitenden, die bereits ein self-hosted AI-Gateway
betreiben oder gerade einführen und produktiven LLM-/Agenten-Traffic mit personenbezogenen oder
regulierten Daten haben.

**Anti-Persona:** Unternehmen ohne Gateway (dann ist die Extension das Produkt), reine
Consumer-Nutzung, Teams ohne Betreiberverantwortung für AI-Traffic, Kunden, die nur ein
Browser-Add-on wollen.

### 1.3 Buying Center

| Rolle | Interesse | Einwand | Botschaft |
|---|---|---|---|
| **Platform-/Gateway-Operator** | Betreibbarkeit, Latenz, Abdeckung | „Bricht das mein Gateway?" | Ein Guardrail-Call, messbar, mit Circuit Breaker |
| **Platform-Eng-Lead / AI-Lead** | Zeit bis Wert, Integration | „Warum nicht Presidio?" | EU-Entities, signierte Regeln, Audit – mit Benchmark belegbar |
| **CISO** | Datenabfluss, Audit, Incident-Fähigkeit | „Wer sieht den Klartext?" | Self-hosted, metadata-only Audit, HMAC-Kette |
| **DPO** | Rechtsgrundlage, DPIA, Datenminimierung | „Neue Verarbeitung!" | Detektion ohne Speicherung, Vault optional mit TTL |
| **Betriebsrat (DACH)** | Leistungskontrolle, Transparenz | „Wird Mitbestimmung umgangen?" | Kein Beschäftigten-Monitoring, metadata-only |
| **Procurement** | Lizenz, Support, Haftung | „Public beta?" | Open Source Kern, klare Claim-Grenzen |

## 2. Gateway-Anbieter und Integrationswege

Legende: **A** = externer Guardrail-Call / Presidio-Fassade, **B** = natives Plugin/Provider,
**C** = Sidecar/Proxy davor, **D** = Koexistenz. „Tier" = OSS/Enterprise/Preview (zu prüfen).

### 2.1 Übersicht

| Gateway | Typ / Tier | Erweiterungspunkte | PGE-Integrationsweg | Aufwand | Empfehlung |
|---|---|---|---|---|---|
| **LiteLLM** | Python-Proxy, OSS + Enterprise | Guardrails-Framework, Custom Guardrail (Python), Callbacks, Pre/Post-Hooks, Presidio-Integration | **A** (Presidio-Endpoint) oder **B** (Custom Guardrail importiert PGE-Client) | Niedrig–mittel | **Erster Adapter** |
| **Bifrost** | Go-Gateway, OSS (Apache-2.0) + Enterprise | Presidio-Provider, Enterprise-Guardrails (CEL/Profile), Go-Plugin-Hooks (Pre/Post LLM, Stream, MCP) | **A** (Presidio-Provider) oder **B** (Go-Plugin, nur bei Bedarf) | Mittel (A) / Hoch (B) | **Zweiter Adapter** |
| **Azure AI Gateway (APIM)** | Managed/APIM-basiert, Preview | Prompt Shields, Content Filters, Blocklists, MCP-Federation, Policies | **A/C** (Backend als APIM-Backend oder Policy-Call) | Mittel | Konditional für Microsoft-Shops |
| **Kong AI Gateway** | API-Gateway, OSS + Enterprise | AI-Plugins (Prompt Guard, Request/Response Transformer, PII), Go/Lua-Plugins | **A/B** (Plugin oder externer Call) | Mittel | On demand; Quellenlage prüfen |
| **Portkey** | AI-Gateway, OSS + Enterprise | Guardrails-Hooks, Custom Guardrails, Routing/Caching | **A** (Webhook) oder **B** (Custom Guardrail) | Mittel | On demand |
| **Cloudflare AI Gateway** | Managed, Edge | Caching, Rate-Limits, Observability, Routing | **C/D** – nur eingeschränkte Enforcement-Punkte | Niedrig–mittel | Beobachten |
| **Vercel AI Gateway** | Managed, Developer-fokussiert | Unified API, Caching, Observability, Budgets | **C/D** | Niedrig–mittel | Beobachten |
| **nexos.ai** | EU-AI-Gateway (Anbieter) | AI-Gateway-Funktionen, EU-Fokus | **A/C** | Mittel | Beobachten, EU-Positionierung prüfen |
| **LLM Shield Proxy** | OSS-Proxy | Eigenständiger Proxy | **C** | Mittel | OSS-Präzedenz für Round-Trip |

### 2.2 Detail pro Anbieter

#### LiteLLM (erster Adapter)

**Warum:** höchste Verbreitung im self-hosted Umfeld, Python, gut dokumentiertes Guardrails-
Framework, Presidio bereits als Integration vorhanden.

**Integration A (Presidio-Fassade):**
1. PGE Detektionsservice deployed die `/analyze`-Fassade (Phase 2).
2. LiteLLM-Config: Presidio-Guardrail mit `pii_entities_config`, `presidio_analyzer_api_base` auf PGE zeigen.
3. Mode `pre_call` (Request) und `post_call` (Antwort) konfigurieren; `mask`/`block` wählen.
4. Streaming und Tool-Calls testen; Cache-Key-Isolation prüfen.

**Integration B (Custom Guardrail):**
- Eine kleine Python-Klasse implementiert LiteLLMs `CustomGuardrail` und ruft den PGE-HTTP-Client.
- Vorteil: PGE-Entities und -Semantik ohne Presidio-Mapping.
- Nachteil: Python-Code im Kunden-Gateway, Version-Kopplung an LiteLLM.

**Herausforderungen:** Tier-Grenze (welche Guardrail-Features sind Enterprise?), Streaming,
Tool-Call-Argumente, Timeouts, doppelte Konfiguration (LiteLLM-Policy vs. PGE-Policy).

**Risiken:** LiteLLM-Upgrades brechen die Integration; Presidio-Mapping ist unvollständig;
Latenz addiert sich pro Call.

#### Bifrost (zweiter Adapter)

**Warum:** Go, Apache-2.0 OSS, Enterprise-Guardrails bereits vorhanden, MCP-Hooks, klare
Plugin-Hooks.

**Integration A (Presidio-Provider, Enterprise-Guardrails):**
- PGE-Fassade als Presidio-kompatibler Analyzer; Bifrost-Guardrail-Profile nutzen `detect_only`/`block`/`redact`.
- `fail_closed` bewusst setzen (Default ist false).
- `runtime_reversible` **nicht** als PGE-De-Anonymisierung verkaufen: Bifrost löst nur in Bifrost-Logs auf (`Logs:Reveal`), nicht beim Client.
- Cache-Isolation: Semantic Cache kann Antworten inkl. Platzhalter wiederverwenden.

**Integration B (Go-Plugin, OSS):**
- Umgesetzt als dünner Shim in `bifrost-plugin/`: PreLLMHook schickt Chat-Text an `/v1/anonymize`; bei Dienstfehler `LLMPluginShortCircuit{Error}` mit HTTP 503 `privacy_guardrail_unavailable` (fail-closed, im echten Bifrost-Host mit gestopptem Gateway verifiziert: kein Upstream-Aufruf). Mit laufendem Gateway erhielt das Upstream `Kontakt: [EMAIL_1] und [PERSON_1]`.
- PostLLMHook (Antwort restaurieren) und MCP-Hook sind im Plugin nicht umgesetzt.
- Das `.so` ist an Bifrost-Release, Go-Toolchain, OS und Architektur gebunden; Host und Plugin müssen mit derselben Go-Toolchain und demselben Workspace gebaut werden; nur Linux/macOS, kein Windows.
- Die N/N-1-Build-Matrix ist in `docs/developer/bifrost-plugin-design.md` dokumentiert, aber nicht ausgeführt (kein GitHub-Actions-Runner in dieser Umgebung).

**Herausforderungen:** Enterprise-Tier vs. OSS-Plugin; Go-ABI; Streaming; MCP; zwei Policies
(Bifrost CEL/RBAC vs. PGE-signierte Bundles).

**Risiken:** Upgrade-Bruch, Fail-closed-Blasteradius, Cache-Poisoning, Klartext im Gateway.

#### Azure AI Gateway / APIM (konditional)

**Warum:** Viele EU-Unternehmen sind Microsoft-Shops; APIM ist zentraler API-Einstiegspunkt;
Azure AI Gateway bringt Prompt Shields, Content Filters, Blocklists und MCP-Federation.

**Integration:**
- PGE-Detektionsservice als APIM-Backend oder als Policy (`send-request`/`return-response`) in den AI-Operationen.
- Ergebnis als Header/Body-Transformation: blocken (4xx) oder redigieren.
- Bei Managed-MCP-Federation MCP-Policies einbinden.
- AVV/DPA mit Microsoft, Datenresidenz EU-Region prüfen.

**Herausforderungen:** APIM-Policies sind XML/Liquid und schnell unübersichtlich; Preview-
Features ändern sich; Managed-Dienst heißt, Microsoft ist Teil der Vertrauenskette; Latenz
durch zusätzlichen Call.

**Risiken:** Microsoft absorbiert die Funktion (Prompt Shields/Azure AI Content Safety mit
PII); Lock-in; Preview-Status für Produktion ungeeignet.

**Empfehlung:** keine eigene Entwicklung vor einem konkreten Microsoft-Kunden mit Pilot-Commit.

#### Kong AI Gateway

**Integration:** AI-Plugin (Prompt Guard / Request Transformer / Response Transformer / PII-
Sanitizer, je nach Tier) oder ein eigenes Go-Plugin, das PGE aufruft. PGE-Fassade als
Upstream für einen Transform-Call.

**Herausforderungen:** Quellenlage zu den AI-Plugins ist widersprüchlich (OSS vs. Enterprise,
welche PII-Funktionen); Kong-Versionen und Plugin-API unterscheiden sich stark.

**Risiken:** Falsche Annahmen über verfügbare Plugins; Enterprise-Lizenz nötig.

**Empfehlung:** erst nach Verifikation der aktuellen Plugin-Liste und eines Kundenbedarfs.

#### Portkey

**Integration:** Custom Guardrail/Webhook, der PGE aufruft; oder Presidio-ähnlicher Endpoint,
falls unterstützt. Portkey bringt Routing, Caching und Observability, die mit PGE-Audit
zusammenstoßen können.

**Herausforderungen:** Guardrail-Hook-Semantik (pre/post, streaming), Tier-Grenzen.

**Risiken:** Caching von pseudonymisierten Antworten; doppelte Observability.

**Empfehlung:** On demand.

#### Cloudflare AI Gateway / Vercel AI Gateway / nexos.ai

Diese sind primär Routing-, Caching- und Observability-Schichten. Enforcement-Punkte für
PII sind begrenzt oder fehlen. Sie sind als **Konsumenten** eines externen Guardrail-Calls
interessant, aber nicht als erste Integrationsziele.

- **Cloudflare AI Gateway:** Edge, Caching, Rate-Limits, Logs. Prüfen, ob ein Guardrail-/Transform-Hook existiert.
- **Vercel AI Gateway:** Developer-fokussiert, Unified API, Budgets. Eher Koexistenz.
- **nexos.ai:** EU-Positionierung könnte für DACH-Kunden passen; Funktionsumfang verifizieren.
- **LLM Shield Proxy:** OSS-Präzedenz für reversible Pseudonymisierung; als Referenz für Vault/Restore-Design lesen, nicht als Integrationsziel.

## 3. Deployment-Muster

### Muster 1 – Koexistenz (Standard, geringstes Risiko)
Extension für Human-Chat im Browser, Gateway für API-/Agenten-Traffic. Gemeinsame signierte
Regeln, Entity-Typen, Policy-Schema. Getrennte Claims pro Kanal. **Empfohlen als Ausgangspunkt.**

### Muster 2 – Gateway-Guardrail (Stufe A)
PGE-Fassade hinter LiteLLM/Bifrost. Erkennen, blocken, redigieren. Keine De-Anonymisierung.
Schnellster Pilot, nutzt vorhandene Gateway-Features.

### Muster 3 – Gateway-Plugin mit Round-Trip (Stufe B)
Go-Plugin/Python-Guardrail mit Vault und Restore. Nur bei bestätigter Pflicht. Höchster
Aufwand und höchstes Betriebsrisiko.

### Muster 4 – Sidecar/Proxy davor (Notfallbrücke)
Eigener HTTP-Proxy vor dem Gateway. Funktioniert mit jedem Gateway, muss aber alle Provider-
Formate und Streaming selbst beherrschen. Nur als Übergang.

## 4. Empfohlene Reihenfolge

1. **Koexistenz** beibehalten; bestehende Extension-Kunden nicht verunsichern.
2. **LiteLLM + Presidio-Fassade** als ersten Pilot (Phase 1–3 des Umsetzungsplans).
3. **Bifrost + Presidio-Provider** als zweiten Pilot (Enterprise-Tier klären).
4. **Bifrost Go-Plugin / Portkey / Kong** nur bei schriftlichem Bedarf; G1 ist per Eigentümerdeklaration erfüllt (ADR 0019).
5. **Azure** nur mit Microsoft-Design-Partner.

## 5. Claim-Grenzen pro Segment (Kurz)

- Am Gateway **nicht** sagen: „device-local", „jeden LLM-Aufruf", „non-bypassable", „100 %", „zertifiziert".
- Sagen: „self-hosted", „verlässt das Tenant-Netz nicht" (nur wenn wahr), „metadata-only Audit", „EU-Entities", „signierte Firmenregeln".
- Shadow-Traffic (direkte API-Keys, Hosted-IDE, Browser-Chat) bleibt außerhalb des Gateway-Enforcements und muss in jedem Verkaufsgespräch benannt werden.

## 6. Zu verifizieren

- Aktuelle Tiers und Guardrail-Features von LiteLLM, Bifrost, Kong, Portkey (Stand 2026-12).
- APIM-/Azure-AI-Gateway-Preview-Umfang und EU-Datenresidenz.
- Welche Kunden tatsächlich welches Gateway betreiben (Discovery).
- Ob ein Gateway-Anbieter eine Partner-/Marketplace-Integration anbietet.
