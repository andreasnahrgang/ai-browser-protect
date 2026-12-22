<!-- doc-face: evidence -->
# Gate Witness Table — Privacy Guardrail Enterprise (measured 2026-12-22)

Ein Gate gilt nur mit externem Zeugen (LOI/NDA/Konversion/CI-Lauf). Eine
Eigentümerdeklaration ist `SELBSTDEKLARIERT` und kein externer Zeuge.

## Gates

| Gate | Beanspruchter Stand | Zeugentyp | Evidenz-Ref / Datum | Selbstdeklariert? | Verdikt |
|---|---|---|---|---|---|
| G0 (Gateway, V4) | erfüllt | Owner-Deklaration | `docs/adr/0019-eigentuemererklaerung-g0-g1.md:15-18,22-25` (2026-12-12) | **SELBSTDEKLARIERT** | Kein Partnerbeleg im Repo; Nachweise vertraulich beim Eigentümer → externer Zeuge offen |
| G1 (Gateway, V4) | erfüllt | Owner-Deklaration | `docs/adr/0019-eigentuemererklaerung-g0-g1.md:23-25` (2026-12-12) | **SELBSTDEKLARIERT** | Kein Kundenpflicht-Beleg im Repo → externer Zeuge offen |
| G0-B (VS Code, V3) | erfüllt | Owner-Deklaration | `docs/adr/0016-eigentuemerentscheidungen-2026-12-10.md:23` (2026-12-10) | **SELBSTDEKLARIERT** | Nachweis vertraulich beim Eigentümer → externer Zeuge offen |
| GA2 (MCP, V2) | offen | E2E-CI-Lauf (Befehl + Exit + Artefakt) | `docs/status/mcp-server-weiterentwicklung-maintenance.md:59,61-63` | nein | offen; Owner-E2E, Deny-Schwelle und pgscan-Signierung stehen aus |
| GB2 (VS Code, V3) | offen | E2E IDE-Gate + CI-Gate | `docs/plans/vs-code-extension-bauplan.md:72`; `docs/adr/0016-eigentuemerentscheidungen-2026-12-10.md:21` | nein | offen; Editor-E2E fehlt (Owner-Testplan) |
| G2 (Gateway Tier) | offen | Tier-/Kompatibilitätsnachweis | `docs/adr/0019-eigentuemererklaerung-g0-g1.md:26-28` | nein | offen |
| G3 (Gateway Recht) | offen | DPIA/AVV/Betriebsrat | `docs/adr/0019-eigentuemererklaerung-g0-g1.md:26-28` | nein | Release-Kriterium, nicht durch G0/G1 ersetzt |

## Kill-Kriterien und Checkpoints

| Stream | Kill-Kriterium (Quelle) | Kalenderstand | Checkpoint-Vorschlag |
|---|---|---|---|
| MCP (V2) | Kein zahlender Pilot nach GA2+8 Wo → kein A3/A4 (`docs/management/master-weiterentwicklungsplan.md:126`) | **LÜCKE:** Kalender per ADR 0016 aufgehoben (`docs/adr/0016-eigentuemerentscheidungen-2026-12-10.md:19-21`); Gates bleiben | **Empfehlung, Owner-Entscheid offen:** 2027-01-31 (GA2-Datum selbst offen) |
| VS Code (V3) | Kein Pilot nach GB2 oder Microsoft natives Masking (`vscode#304930`) → kein B3 (`docs/management/master-weiterentwicklungsplan.md:127`; `docs/plans/vs-code-extension-bauplan.md:82,117`) | Kalender aufgehoben (`docs/adr/0016-eigentuemerentscheidungen-2026-12-10.md:19`); **#304930-Watch bleibt aktiv** (`:22`; monatlich, `vs-code-extension-bauplan.md:117,126`) | **Empfehlung, Owner-Entscheid offen:** 2027-01-31 für den nächsten #304930-Watch (GB2-Datum offen) |
| Gateway (V4) | K1: kein schriftlicher Pilot-Commit bis Datum X (`docs/strategy/gateway-plugin-umsetzungsplan.md:262`); G0 scheitert → keine neue Variante (`docs/management/master-weiterentwicklungsplan.md:118,122`) | **LÜCKE:** K1 ist undatiert; „Freeze-ohne-Partner“ hängt an G0, das nur selbstdeklariert erfüllt ist | **Empfehlung, Owner-Entscheid offen:** 2027-01-31 (G2/G3-Status prüfen, K1-Datum einsetzen) |
| JetBrains | Keine Konversion nach GC2 → einstellen (`docs/management/master-weiterentwicklungsplan.md:128`) | Startbedingung ≥2 Java-Partner-Commits nicht erfüllt | **Empfehlung, Owner-Entscheid offen:** kein Checkpoint bis Startbedingung |

## Befund

- **G0/G1/G0-B sind Selbstdeklarationen:** als erfüllt geführt (ADR 0019/0016),
  aber ohne externen Zeugen im Repo. Die Dokumente sind ehrlich genug, die
  vertrauliche Ablage zu nennen (`docs/adr/0019-eigentuemererklaerung-g0-g1.md:15-18`);
  die Zeugentabelle markiert sie deshalb als `SELBSTDEKLARIERT`.
- **GA2/GB2/G2/G3 bleiben offen;** sie sind CI-/E2E- bzw. Rechts-Zeugen, keine
  Deklarationen.
- **Alle Kill-Kalender sind Lücken:** die 8-Wochen-Kalender von MCP/VS wurden per
  ADR 0016 aufgehoben (`:19`); der #304930-Watch bleibt aktiv (`:22`), hat aber
  kein festes Checkpoint-Datum; Gateway-K1 ist undatiert. Alle Datumsvorschläge
  sind ausdrücklich nur Empfehlungen — der Owner entscheidet.
