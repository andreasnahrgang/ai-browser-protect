<!-- doc-face: internal -->
# ADR 0014 — MCP-Server-Kanal startet (Stream A, G0 per Eigentümerentscheid)

- Status: Angenommen, 2026-12-10
- Kanal: MCP-Server (lokaler stdio-Server für CLI-Agenten)

## Kontext

`docs/strategy/mcp-server-vs-plugin-evaluierung.md` und
`docs/strategy/mcp-server-konzept-report.md` (v2) empfehlen den MCP-Server als
nächsten Kanal (Stream A). Der Masterplan (S9) verlangt vor Kanal-Code zwei
Pilot-Commits (G0), um Kanalwahl und Nachfrage zu prüfen.

## Entscheidung

1. **G0 gilt per Eigentümerentscheidung vom 2026-12-10 als erfüllt.** Der
   Eigentümer hält zwei Pilot-Commits vor (Nachweis beim Eigentümer,
   vertraulich, verbleibt auf der Entwicklungsmaschine). Die Entscheidung
   über die Messlatte liegt beim Eigentümer.
2. **Kanal: MCP-Server (A1).** Umsetzung als Node-stdio-Server auf dem
   existierenden WASM-Stack (Optimierung O1, Konzept-Report §5): erste Demo
   frühestens in Woche 5, ohne auf die Rust-CLI zu warten.
3. **Reihenfolge:** Phase 0 (S0.2a Engine-Vertrag) und A1 beginnen sofort;
   S0.2b (`pgscan`-Rust-CLI) bleibt vor A2 (Hooks brauchen eine schnell
   startende Binary). Der NER-Provider läuft in A1 aus
   (`ner_provider: 'off'`, Regex-Stufe der Engine); NER on-demand ist ein
   Folgeschritt.
4. **Kill-Regel:** 8 Wochen nach GA2 ohne zahlenden Pilot endet der Stream
   bei A2; das Fundament (Engine-Vertrag, Contract-Tests, Guards) bleibt
   erhalten. *(Aufgehoben per [ADR 0016](0016-eigentuemerentscheidungen-2026-12-10.md), 2026-12-10: Kundenzusagen liegen vor; die GA2-Nachweislogik bleibt unberührt.)*

## Konsequenzen

- `mcp-server/src` unterliegt ab Tag 1 dem Privacy-Boundary-Guard
  (`scripts/check-privacy-boundary.js`): kein Netz-Egress; der Server lädt
  die WASM-Bytes direkt von der Platte, ohne fetch.
- Der metadata-only-Output-Test („kein Originalwert in irgendeinem
  Response-Feld") ist GA1-Kernbeweis; der Claim „blockt" (M3) wird erst ab
  GA2 (Hooks) verwendet — der Server ist Assistenz, kein Gate.
- Alternativen (B: IDE-Plugin, G: Gateway) bleiben zurückgestellt.
- Offene Punkte vor den Gates: Codex-Sandbox × Hook-Spawn (vor GA2),
  Naming/Legal `pgscan` (vor GA4), AVV/EU-Hosting (vor A3), DPIA-Entwurf vor
  G1-Produktivsetzung.

## Verweise

- `docs/strategy/mcp-server-konzept-report.md` (§5 Aufwand/O1, §6
  Bauanleitung, §9 Empfehlung)
- `docs/strategy/mcp-server-vs-plugin-evaluierung.md` (Teil 3, Stream A)
- `schemas/engine.contract.md` (Engine-Vertrag, Phase 0 / S0.2a)
- `mcp-server/README.md` (Betrieb, Klebe-Texte)
