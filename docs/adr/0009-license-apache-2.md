<!-- doc-face: evidence -->
# Lizenzierung: Apache-2.0 für das Repository, kommerzielle Bedingungen für die Enterprise-Schicht

- **Status:** Angenommen — 2026-11-26
- **Angenommen mit:** Das Repository unter Apache-2.0 halten; der öffentliche Kern bleibt Open Source, und
  die kommerzielle Enterprise-Schicht kann unter separaten Bedingungen angeboten werden.
- **Datum:** 2026-11-26
- **Feature:** I6, M1, M2
- **Ersetzt:** [0008](0008-licensing.md)

## Kontext

ADR 0008 schlug einen MIT-lizenzierten öffentlichen Kern mit kommerzieller Enterprise-Schicht vor. Das Repository
lieferte schon immer eine Apache-License-2.0-`LICENSE` und `NOTICE` aus, und die Release-Dokumentation
setzt bereits Apache-2.0-Weitergabepflichten voraus. Eine Umlizenzierung auf MIT würde die Zustimmung
jedes Rechteinhabers erfordern und die ausdrückliche Patentgewährung entfernen, die Apache-2.0 bietet.
Eine MIT-Aussage im ADR zu behalten, während Apache-2.0 ausgeliefert wird, ist ein Widerspruch, der keinen
Kunden und keinen bezahlten Pilot erreichen darf.

## Entscheidung

- Das Repository ist unter der **Apache License, Version 2.0** lizenziert. `LICENSE` ist die Quelle der
  Wahrheit; `package.json` und die öffentliche Dokumentation nennen `Apache-2.0`.
- Der **öffentliche Kern** — Erkennung, Anonymisierung, Overlay, Site-Adapter, Policy-Plumbing, Vault
  und lokales Audit — bleibt Open Source unter Apache-2.0.
- Die **kommerzielle Enterprise-Schicht** — kundenspezifische Integrationen, Managed-Service-Wrapper,
  Support und alle separat gelieferten Enterprise-only-Module — kann unter separaten
  kommerziellen Bedingungen angeboten werden. Sie muss hinter einer klaren Build-Grenze liegen, damit das öffentliche Artefakt
  Apache-2.0 bleibt.
- Bestehender Apache-2.0-Code wird nicht rückwirkend umlizenziert.
- Apache-2.0-Pflichten bleiben in Kraft: `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md` und
  generierte Third-Party-Lizenz-Sidecars in Release-Artefakten behalten; Attribution bewahren; modifizierte
  Third-Party-Dateien markieren.

## Abgewogene Optionen

**Den Kern auf MIT umlizenzieren.** Abgelehnt: unnötige Rechtsarbeit, erfordert alle Rechteinhaber
und gibt die Patentgewährung auf. Apache-2.0 ist bereits enterprise-freundlich.

**AGPL für die Enterprise-Schicht.** Abgelehnt: viele Enterprises lehnen AGPL ab und es kompliziert
das Einbetten.

**Komplett Closed Source.** Abgelehnt: entfernt öffentliches Vertrauen und Community-Position.

## Konsequenzen

- ADR 0008 ist ersetzt; seine MIT-Aussagen sind historisch.
- Eine Lizenz-Boundary-Map ist weiterhin für die Enterprise-Schicht nötig.
- Recht muss weiterhin EULA, DPA, SLA, Support-Bedingungen und Exportkontroll-Klassifizierung für
  den bezahlten Vertrieb entwerfen.
- Beitragende brauchen eine CLA oder DCO, bevor Enterprise-only-Code landet.
- Die Release-Checkliste muss Apache-2.0-Attribution und `NOTICE`-Pflichten behalten.
