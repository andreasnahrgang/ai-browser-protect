<!-- doc-face: internal -->

# ADR 0017 — Produktfamilie: Das AI-Gateway-Plugin ist eine Variante, nicht das Produkt

- **Status:** Accepted — 2026-12-10 (Eigentümerentscheidung)
- **Kontext:** Gateway-Strategie, Produktportfolio
- **Bezug:** [Produktvarianten](../strategy/produktvarianten.md) · [Gateway-Evaluierung](../strategy/gateway-plugin-umsetzungsplan.md) · [Gateway-Umsetzungsplan](../strategy/gateway-plugin-umsetzungsplan.md) · [Gateway-Zielgruppen und Anbieter](../strategy/gateway-zielgruppen-und-anbieter.md) · [Claim-Matrix](../status/claim-matrix.md) · ADR 0009 (Lizenz)

## Kontext

Die Gateway-Analyse (Bifrost-Bericht, Gateway-Evaluierung, Umsetzungsplan und Zielgruppen-Dokument)
hat das Gateway zuletzt als eigenständigen Produktkanal beschrieben. Der Eigentümer hat am
2026-12-10 klargestellt: Das Produkt soll nicht ausschließlich als AI-Gateway-Plugin verfügbar
sein; das Gateway-Plugin ist eine Produktvariante. Ohne diese Festlegung bestünde die Gefahr,
dass interne Dokumente, Claims und Architekturentscheidungen die Extension als Altlast und das
Gateway als das eigentliche Produkt behandeln.

## Entscheidung

1. Privacy Guardrail Enterprise ist eine **Produktfamilie** mit gemeinsamem Erkennungskern
   (WASM-Engine, Engine-Vertrag, Guard-Kette, Policy-Schema, Entity-Typen, Audit-Semantik).
2. Die **Browser-Extension bleibt die Leitvariante (V1)**. Das **AI-Gateway-Plugin ist Variante
   V4**; MCP-Server/Claude-Hook (V2) und VS-Code-Extension (V3) sind weitere Varianten.
3. Jede Variante hat **eigene Zielgruppe, Claims, Kill-Kriterien und Distribution**. Claim-
   Trennung nach R7: „device-local" nur für V1, „tenant-local/self-hosted" für V4.
4. **Keine Variante definiert die Architektur.** Familienweite Fähigkeiten werden zuerst in
   Engine/Vertrag/Guard-Kette entschieden und dann im Adapter verdrahtet.
5. **Neue Varianten brauchen einen ADR** plus Zielgruppen-Dokument, Kill-Kriterien und einen
   Claim-Matrix-Abschnitt, bevor Produktionscode entsteht.

## Konsequenzen

- Die Gateway-Strategiedokumente sind ab jetzt Varianten-Dokumente; ihre Aussagen gelten für V4,
  nicht für die Gesamtstrategie.
- Die Claim-Matrix wird nach Varianten getrennt geführt; README und ARCHITECTURE nennen zuerst
  die Produktfamilie und dann die Leitvariante.
- Der Gateway-Umsetzungsplan bleibt inhaltlich gültig; G0 (per Eigentümerdeklaration erfüllt, ADR 0019)
  bleibt eine harte Vorbedingung.
- Koexistenz von V1 und V4 bleibt die Standard-Deployment-Empfehlung, weil kein Kanal alle
  Leak-Pfade abdeckt.

## Alternativen

- **Gateway als alleiniges Produkt:** verworfen – widerspricht dem Eigentümerentscheid und
  würde die bestehende Extension-Kundenbasis und das device-local-Modell aufgeben.
- **Gateway nur als internes Projekt ohne Produktstatus:** verworfen – die Marktanalyse zeigt
  eine eigenständige Betreiber-Persona und eigene Claims; das braucht Variantenstatus.

---

> **Naming note (2026-12-30):** Product formerly Privacy Guardrail Enterprise is now ai browser
> protect; repository is `andreasnahrgang/ai-browser-protect`. Historical decision text is kept
> unchanged.
