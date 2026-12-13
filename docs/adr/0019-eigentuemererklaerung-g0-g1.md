<!-- doc-face: internal -->

# ADR 0019 — Eigentümerdeklaration: G0- und G1-Commitments liegen vor

- **Status:** Accepted (2026-12-12, Eigentümerdeklaration)
- **Bezug:** [ADR 0014](0014-mcp-server-stream.md) · [ADR 0016](0016-eigentuemerentscheidungen-2026-12-10.md) · [ADR 0017](0017-produktfamilie-gateway-variante.md) · [ADR 0018](0018-platform-integration-gateway-variante.md) · [Gateway-Umsetzungsplan](../strategy/gateway-plugin-umsetzungsplan.md)

## Kontext

Die Gateway-Variante (V4) war an zwei Nachfrage-Gates gebunden:

- **G0:** mindestens zwei schriftliche Pilot-Commits von Gateway-Betreibern.
- **G1:** mindestens zwei schriftliche Kundenpflichten für Client-De-Anonymisierung (Entscheidung D2 des Plans).

Verschiedene Dokumente führen diese Gates als offen. Der Eigentümer hat am 2026-12-12 erklärt,
dass sämtliche geforderten schriftlichen Pilot- und Kunden-Commitments vorliegen. Wie bei den
Eigentümerentscheidungen in ADR 0014 und ADR 0016 werden die Nachweise vertraulich beim
Eigentümer geführt und nicht in das Repository aufgenommen.

## Entscheidung

1. **G0 gilt per Eigentümerdeklaration vom 2026-12-12 als erfüllt.**
2. **G1 gilt per derselben Deklaration als erfüllt.** Entscheidung D2 wechselt von „Nein" auf
   „Ja": Der Stream H (Server-Vault, Round-Trip, Streaming-Restorer, MCP-Hooks, Policy-Compiler,
   Audit-Emitter) darf begonnen werden, sobald der technische Block priorisiert ist.
3. Die Gates G2 (Tier) und G3 (Recht) bleiben eigenständige Arbeitspakete. G3 (DPIA, AVV,
   Betriebsrat, Logging-/Reveal-Policy) bleibt ein Release-Kriterium und wird durch diese
   Deklaration nicht ersetzt.
4. Dokumente, die G0/G1 als offen beschreiben, werden auf diese Deklaration verwiesen. Es werden
   keine Partnerbelege, Namen oder Commit-Inhalte erfunden.

## Konsequenzen

- Der LiteLLM-Adapter (P3) und der reversiblen Stream H (P4) steht nichts mehr im Weg als die
  technische Reihenfolge; Prio bleibt LiteLLM-Adapter → Vault/Round-Trip.
- Die Aussage „keine Partner-Commitments vorhanden" darf nicht mehr verwendet werden; korrekt ist
  „Commitments per Eigentümerdeklaration vorhanden, Nachweise vertraulich beim Eigentümer".
- Die Claim-Regeln bleiben: tenant-local statt device-local, keine Kompatibilitäts- oder
  Zertifizierungsbehauptung ohne Evidenz.

## Alternativen

- **Weiter warten, bis Nachweise im Repository liegen:** verworfen, weil die Nachweise vertraulich
  sind und das Repository öffentlich ist.
- **Gates ohne Deklaration ignorieren:** verworfen, weil dann nicht nachvollziehbar wäre, warum die
  Entwicklung über die Gates hinausgeht.
