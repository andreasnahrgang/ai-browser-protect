<!-- doc-face: internal -->

# Produktvarianten von Privacy Guardrail Enterprise

Stand: 2026-12-17. Internes Arbeitsdokument. Kanonische Übersicht der PGE-Produktfamilie.
Ergänzt `docs/strategy/ai-gateway-plugin-evaluierung.md`,
`docs/strategy/gateway-plugin-umsetzungsplan.md`,
`docs/strategy/gateway-zielgruppen-und-anbieter.md` und
`docs/developer/detection-channels.md`. Entscheidung: ADR 0017.

## 1. Grundsatz

Privacy Guardrail Enterprise ist eine Produktfamilie mit gemeinsamem Erkennungskern. Keine
einzelne Auslieferungsform ist „das Produkt". Das AI-Gateway-Plugin ist eine Variante für
Kunden, die LLM-Traffic zentral über ein Gateway routen – nicht die Produktdefinition.

Gemeinsamer Kern:

- Rust/WASM-Engine und Engine-Vertrag,
- Guard-Kette und Policy-Schema,
- Entity-Typen und Platzhalter-Semantik,
- Audit-Semantik (metadata-only, Hash-Kette + HMAC-Checkpoint),
- signierte Firmenregeln und Vier-Augen-Lebenszyklus.

Eine Variante ist ein eigener Adapter mit eigenem Deployment, eigener Trust-Boundary und
eigenem Claim-Satz. Sie ist kein Fork der Engine und keine neue Engine.

## 2. Variantenübersicht

| ID | Variante | Auslieferung | Status | Claim-Modell | Detektion | Primäre Zielgruppe |
|---|---|---|---|---|---|---|
| **V1** | Browser-Extension | Chrome/Edge MV3 | Public Beta, Leitvariante | device-local, assistiv, Paste-only | WASM-Patterns + TS-NER | Endanwender in Web-Chats |
| **V2** | MCP-Server + Claude-Code-Hook | Node stdio, lokal | A1 läuft; Hook im Tarball | assistiv, kein Gate | WASM-Regex; NER optional (PG_MCP_NER=transformers + lokale Assets) | CLI-Agenten, Entwickler |
| **V3** | VS-Code-Extension | VS Code | B0–B2 umgesetzt (2026-12-10) | assistiv | gemeinsame Engine (zu verifizieren) | Entwickler, Copilot-Nutzer |
| **V4** | AI-Gateway-Plugin | Detektionsservice + Gateway-Adapter (LiteLLM/Bifrost/…) | Spike umgesetzt (Detektionsdienst, Vault/Restore, Bifrost-Go-Shim); keine Release-Zusage | tenant-local, self-hosted, kein device-local | Detektionsservice; NER nur wenn dort aktiviert | Gateway-/Platform-Operatoren |

**KI Blocker (AI Site Shield) – neuestes Produkt.** Der KI Blocker ist die
Nutzerbenennung des neuesten Produkts der Familie; intern heißt er AI Site Shield,
der Managed-Policy-Namespace ist `aiSiteShield`. Er sperrt oder warnt KI-Verzeichnisse
und KI-Wrapper anhand eines signierten Registry-Manifests, damit Firmengeheimnisse und
PII nicht an diese Oberflächen abfließen. Er nutzt die Auslieferungswege der bestehenden
Varianten (Managed Policy, Native Messaging Host, DNR-Regeln der Extension; optional
Gateway) und ist keine neue Engine. Stand: **P0/P1-Fundament, noch kein Pilot, kein GA.**
Vorhanden sind Registry-Manifest-Validierung, Capability-Fingerprint/Risk-Tiers,
Policy-Normalisierung, DNR-Regel-Generierung als reine Logik, Canary-/Rollout-Logik,
der Seed-Katalog `packs/ai-site-shield/seed.json`, das JSON-Schema und der
Policy-Namespace `aiSiteShield` (Commit e51eca7). Noch nicht vorhanden sind die
DNR-Permission und ihre Verdrahtung in der Extension, die Interstitial-Seite, der
Sync-Scheduler, der Crawler-/Registry-Dienst und der Paket-Transport.

Querschnitt, keine eigenständigen Varianten:

- **Native Messaging Host (NMH):** Komponente von V1 (Policy, signierte Regeln, Keystore, SIEM).
- **Claude-Code-Hook:** Begleiter von V2, kein eigener Produktkopf.
- **Anonymisiertes Management-Reporting:** Querschnittsfunktion über alle Varianten. Aggregate aus
  Management-Kennzahlen, verrauscht (Laplace), gebucketet, k-supprimiert, ohne Inhalte und ohne
  Geräte-IDs. Engine in `src/shared/reporting/` umgesetzt und testbar (23 Tests in 4 Suiten);
  offen sind echte Telemetrie-Erfassung in den Produkten, Aggregations-Server, Verwaltungs-UI in
  der Konsole (bisher Mockup) und DPIA/Betriebsvereinbarung. Katalog:
  `docs/management/management-reporting-katalog.md`.
- **Benchmark-Harness:** Entwicklerwerkzeug, kein Produkt.

## 3. Regeln je Variante

1. **Claim-Trennung (R7):** „Lokal" heißt bei V1 „auf dem Gerät" und bei V4 „im Tenant".
   Aussagen müssen die Variante nennen.
2. **Eine Quelle für Policy und Regeln:** Alle Varianten nutzen dasselbe signierte
   Bundle-/Policy-Schema; Abweichungen brauchen einen Compiler, keine Parallelpflege.
3. **Eigenes ICP:** Jede Variante hat Zielgruppe, Anti-Persona und Buying Center in einem
   eigenen Dokument. Die Gateway-Zielgruppen gelten nicht automatisch für die Extension.
4. **Eigene Kill-Kriterien:** Jede Variante kann scheitern, ohne die Familie zu gefährden.
5. **Keine Variante definiert die Architektur:** Neue Fähigkeiten werden zuerst auf
   Familien-Ebene (Engine, Vertrag, Guard-Kette) entschieden, dann im Adapter verdrahtet.
6. **Name und Artefakt getrennt:** Jede Variante hat eigenen Build-Output und eigene
   Versions-/Support-Aussage; gemeinsame Versionslinie bleibt sichtbar.
7. **Kein Claim ohne Evidenz:** Für jede Variante gilt die Claim-Matrix; geplante Varianten
   sind „planned", nicht „available".

## 4. Umsetzungsfolgen

- Die Gateway-Dokumente (`ai-gateway-plugin-evaluierung.md`, `gateway-plugin-umsetzungsplan.md`,
  `gateway-zielgruppen-und-anbieter.md`; der Bifrost-Stufenplan liegt nur als interner Entwurf
  außerhalb des Repos vor) sind ab jetzt Varianten-Dokumente (V4). Sie beschreiben nicht die Gesamtstrategie.
- Die Claim-Matrix führt Claims künftig getrennt nach Variante; V1-Claims bleiben
  device-local, V4-Claims tenant-local.
- Neue Varianten brauchen einen ADR, ein Zielgruppen-Dokument, Kill-Kriterien und einen
  Claim-Matrix-Abschnitt, bevor Produktionscode entsteht.
- README und ARCHITECTURE nennen zuerst die Produktfamilie und dann die Leitvariante
  Extension; Gateway bleibt intern als geplante Variante dokumentiert.
- Die Koexistenz-Empfehlung (V1 + V4) bleibt Standard-Deployment, weil kein Kanal alle
  Leak-Pfade abdeckt.

## 5. Was das nicht bedeutet

- Keine Aufwertung des Gateway-Plans: G0 (per Eigentümerdeklaration erfüllt, ADR 0019) bleibt hart.
- Kein „PGE ist ein Gateway-Plugin" in Außendarstellung, Verkauf oder Architektur.
- Kein „device-local" für V4 und kein „tenant-local" für V1.

## 6. Zu verifizieren / offen

- Endgültige Variantennamen für Außendarstellung.
- Reihenfolge von GA/Public Beta je Variante.
- Ob V3 NER nutzt (Detektionskanäle-Doku).
- Ob das Gateway als eigene Marke oder als Deployment-Modus von PGE vertrieben wird.
- Variantennummer, Zielgruppen-Dokument und Claim-Matrix-Abschnitt für den KI Blocker
  (ADR 0017 verlangt sie für neue Varianten); das Konzept verweist auf ADR 0025 (offen, geführt in `docs/management/development-plans-open-limits.md` §6).
