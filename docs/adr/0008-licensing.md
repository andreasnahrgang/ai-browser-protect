<!-- doc-face: evidence -->
# Lizenzierung: öffentlichen Kern offen halten, Enterprise-Schicht unter kommerzieller Lizenz verkaufen

> **Ersetzt durch [ADR 0009](0009-license-apache-2.md).** Das Repository bleibt unter
> Apache-2.0. Diese Aufzeichnung wird aus historischen Gründen behalten; ihre MIT-Aussagen sind nicht die aktuelle Lizenz.

- **Status:** Ersetzt durch [ADR 0009](0009-license-apache-2.md) — 2026-11-26
- **Angenommen mit:** MIT-Kern plus kommerzielle Enterprise-Schicht; ersetzt, weil das Repository Apache-2.0 ausliefert.
- **Datum:** 2026-11-26
- **Feature:** I6, M1, M2
- **Ersetzt:** keines

## Kontext

Das Repository steht unter MIT-Lizenz. Enterprise-Kunden verlangen üblicherweise eine EULA, Support-Bedingungen, einen
DPA, Sicherheitszusagen und Klarheit darüber, was Open Source und was kommerziell ist.

MIT erlaubt jedem, den Code zu forken und weiterzuvertreiben, auch einem Wettbewerber. Es begründet auch keine
Gewährleistungs- oder Supportpflicht.

## Entscheidung (vorgeschlagen)

- Den **öffentlichen Kern** unter MIT behalten: Erkennung, Anonymisierung, Overlay, Site-Adapter.
- Die **Enterprise-Schicht** (Managed Policy, Firmenregeln, NMH, Audit/SIEM, Admin-Tooling) unter
  eine kommerzielle Enterprise-Lizenz mit EULA, Support-Tiers und DPA stellen.
- Ein klares Boundary-Dokument veröffentlichen, das listet, welche Dateien und Features MIT und welche
  kommerziell sind.
- Bestehenden MIT-Code nicht rückwirkend umlizenzieren; neuer Enterprise-only-Code startet unter den
  kommerziellen Bedingungen.

## Abgewogene Optionen

**Alles bei MIT lassen und nur Support verkaufen.** Machbar und am einfachsten, schwächt aber die Preissetzungsmacht
und lässt Wettbewerber die Enterprise-Features weiterverkaufen.

**Copyleft (AGPL) für die Enterprise-Schicht.** Vorerst abgelehnt: viele Enterprises lehnen AGPL ab, und es
kompliziert das Einbetten in Kundenumgebungen.

**Komplett Closed Source.** Abgelehnt: zerstört das öffentliche Vertrauen und die Community-Position, auf die das
Projekt aktuell baut.

## Konsequenzen

- Das Repository braucht eine Lizenz-Boundary-Map und Lizenz-Header pro Verzeichnis.
- Recht muss EULA, DPA, SLA und Exportkontroll-Klassifizierung entwerfen.
- Der Build muss ein öffentliches Artefakt ohne Enterprise-only-Code erzeugen können.
- Beitragende brauchen eine CLA oder DCO, bevor Enterprise-Code landet.
