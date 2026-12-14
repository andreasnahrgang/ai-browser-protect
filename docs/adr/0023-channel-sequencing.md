<!-- doc-face: internal -->

# ADR 0023 — Kanal-Sequenzierung: ein aktiver Neukanal, quartalsweiser Gate-Review

- **Status:** Angenommen — 2026-12-14
- **Kontext:** Produktfamilie, Kanalplanung, Gate-Governance
- **Bezug:** [ADR 0016](0016-eigentuemerentscheidungen-2026-12-10.md) · [ADR 0017](0017-produktfamilie-gateway-variante.md) · [ADR 0019](0019-eigentuemererklaerung-g0-g1.md) · Masterplan §8/§9 (docs/management/master-weiterentwicklungsplan.md) · [Release-Pläne V2–V4](../strategy/release-plans-mcp-vscode-gateway.md) · [V3-Bauplan](../plans/vs-code-extension-bauplan.md) · [Gateway-Umsetzungsplan](../strategy/gateway-plugin-umsetzungsplan.md) · [MCP-Maintenance](../status/mcp-server-weiterentwicklung-maintenance.md)
- **Ersetzt:** keines. Konkretisiert die Ein-Stream-Regel aus Masterplan §8 und ergänzt ADR 0016 um die Ersatz-Kadenz für den aufgehobenen Kill-Kalender.

## Kontext

Die Produktfamilie hat einen gemeinsamen Erkennungskern und mehrere Kanäle: V1 Browser-Extension
(Leitvariante), V2 MCP-Server, V3 VS-Code-Extension, V4 AI-Gateway-Plugin; JetBrains nur auf Bedarf
(docs/adr/0017-produktfamilie-gateway-variante.md:20-24; docs/strategy/produktvarianten.md:30-35).

Der Masterplan verlangt für neue Kanäle die Ein-Stream-Regel: „nur ein Adapter/Kanal gleichzeitig
aktiv“ (docs/management/master-weiterentwicklungsplan.md:118). Dieselbe Regel verbietet ausdrücklich
keine parallelen In-Product-Stränge S1–S4 (ebd.:40; S1 §4 ab Zeile 42, S2 §5 ab Zeile 79, S3 §6 ab
Zeile 100, S4 §7 ab Zeile 104). Was „aktiv“ heißt, ist dort nicht definiert.

Der Kill-Kalender ist per ADR 0016 aufgehoben; die Gates bleiben unberührt
(docs/adr/0016-eigentuemerentscheidungen-2026-12-10.md:19-22). G0 und G1 gelten per
Eigentümerdeklaration als erfüllt (docs/adr/0019-eigentuemererklaerung-g0-g1.md:22-24). Ohne
Definition von „aktiv“ und ohne Ersatz-Kadenz ist die Regel aber nicht entscheidbar: ADR 0015 hatte
Stream B parallel zu A1 aktiviert (docs/adr/0015-stream-b-aktivierung-architektur.md:9), und der
Masterplan nennt für V4 einen „8-Wochen-Rhythmus“ (docs/management/master-weiterentwicklungsplan.md:125).
Es fehlt die Regel, welcher Kanal den einen Neukanal-Slot hält und was passiert, wenn ein Gate im
Review nicht erreicht wird.

## Entscheidung

### 1. Definition „aktiver Kanal“

Ein Kanal ist **aktiv**, wenn alle vier Kriterien erfüllt sind:

1. **Slot:** Er ist der einzige Kanal, dem neue Produktfunktionen oder deren Nachweis zufließen
   (nicht nur Wartung). Maximal ein Neukanal gleichzeitig (docs/management/master-weiterentwicklungsplan.md:118).
2. **Nächstes Gate:** Ein nächstes Gate ist benannt, steht im Gate-Register (Abschnitt 4) und hat ein
   messbares Exit-Kriterium. Gate-Behauptungen brauchen Befehl + Exit-Status + Artefakt
   (R2-Regel, docs/status/mcp-server-weiterentwicklung-maintenance.md:92).
3. **Evidenz:** Ein Statusdokument führt den Stand evidenzbasiert; Planvokabular ist kein Ist-Zustand
   (ADR 0013, docs/adr/0013-doc-face-declaration.md:35-47).
4. **Benennung:** Kanal-Owner und nächster Review-Termin sind benannt.

**Nicht als Aktivierung zählen:**

- Wartung: Security-, Dependency-, CI- und Doku-Korrekturen an jedem Kanal.
- Begrenzte Spikes: zeitboxiert, ohne Produktionscode, Ergebnis dokumentiert (z. B. der V4-Spike,
  docs/strategy/produktvarianten.md:35).
- Die In-Product-Stränge S1–S4: sie laufen parallel und verbrauchen den Neukanal-Slot nicht
  (docs/management/master-weiterentwicklungsplan.md:40).

### 2. Reihenfolge der Kanäle

- **V2 ist heute der aktive Kanal.** A1 läuft (docs/management/master-weiterentwicklungsplan.md:127),
  und die Kanalentscheidung ist ADR 0014 (docs/adr/0014-mcp-server-stream.md:20-22).
- **V3 erst nach dem V2-Gate.** Das V2-Gate ist GA2 (Gate-Nachweis; GA1 ist die Pilot-Vorstufe,
  docs/status/mcp-server-weiterentwicklung-maintenance.md:27-63). Der am 2026-12-10 abgeschlossene
  B0–B2-Bestand (docs/plans/vs-code-extension-bauplan.md:10) wird nicht zurückgerollt; B3 und jede
  weitere Kanal-Aktivierung warten auf den Slot.
- **V4 nach V3 bzw. nach eigenen Gates.** G0/G1 sind erfüllt (ADR 0019), G2 (Tier) und G3 (Recht)
  sind offen (docs/strategy/gateway-plugin-umsetzungsplan.md:75-79). V4 kann den Slot vor V3
  erhalten, wenn G2/G3 zuerst entscheidungsreif sind und der Eigentümer die Reihenfolge ändert.
- **JetBrains ist kettenlos:** kein Teil der Reihenfolge V2→V3→V4; Start nur mit schriftlicher
  Nachfrage, d. h. mindestens zwei schriftlichen Java-lastigen Design-Partner-Commits
  (docs/management/master-weiterentwicklungsplan.md:124).
- **Reihenfolge-Änderungen** brauchen einen ausdrücklichen Eigentümerbeschluss und eine Änderung
  dieser ADR, nicht nur einer Planungsdatei.

### 3. Ersatz-Kadenz: quartalsweiser Gate-Review

Statt fester Kill-Termine (ADR 0016) gilt mindestens einmal pro Kalenderquartal ein Gate-Review mit
Eigentümer und Kanal-Owner. Ergebnis je Kanal: **weiter**, **pausieren** oder **einstellen**.

- **Gate erreicht:** Der Owner entscheidet, ob der Kanal weiterläuft (z. B. A3/A4 konditional,
  docs/management/master-weiterentwicklungsplan.md:108) oder den Slot freigibt.
- **Gate nicht erreicht:** Der Kanal wird **pausiert, nicht eingestellt**. Pause heißt: keine neuen
  Produktfunktionen, Wartung und Security laufen weiter, der Slot kann durch den Eigentümer neu
  vergeben werden. Eine Reaktivierung entscheidet das nächste Review.
- **Einstellen** (Stop) ist nur zulässig, wenn mindestens eines zutrifft:
  1. G0 ist nicht erfüllt bzw. keine schriftliche Nachfrage liegt vor
     („G0 scheitert → keine neue Variante“, docs/management/master-weiterentwicklungsplan.md:118).
  2. Ein externer Kill-Trigger greift, z. B. Microsoft nimmt natives Masking für V3 an
     (docs/plans/vs-code-extension-bauplan.md:82).
  3. Ein Rechts-Gate ist dauerhaft blockiert (G3/K6, docs/strategy/gateway-plugin-umsetzungsplan.md:267).
  4. Zwei aufeinanderfolgende Reviews zeigen keinen messbaren Fortschritt zum nächsten Gate.
  5. Der Eigentümer entscheidet es ausdrücklich (docs/adr/0016-eigentuemerentscheidungen-2026-12-10.md:19-20;
     docs/status/mcp-server-weiterentwicklung-maintenance.md:78).

Beim Einstellen bleibt das Fundament erhalten: Engine-Vertrag, Contract-Tests und Guards
(docs/adr/0014-mcp-server-stream.md:28-30).

### 4. Gate-Register (Stand 2026-12-14)

Das Register ist eine Statusübersicht, keine Neudefinition. Die Gate-Definitionen bleiben in den
Kanaldokumenten.

| Gate | Bedeutung | Status | Definition |
|---|---|---|---|
| G0 | Nachfrage-Gate Gateway (Pilot-Commits) | **erfüllt** per Eigentümerdeklaration | docs/strategy/gateway-plugin-umsetzungsplan.md:68-70; ADR 0019:22 |
| G1 | Semantik-Gate De-Anonymisierung (D2) | **erfüllt** per Eigentümerdeklaration | docs/strategy/gateway-plugin-umsetzungsplan.md:72-73; ADR 0019:23-24 |
| GA1 | MCP-Pilotbetrieb (metadata-only-Kernbeweis, Felddaten) | **offen** | docs/status/mcp-server-weiterentwicklung-maintenance.md:27-48 |
| GA2 | MCP-Gate-Nachweis (Hooks E2E, Deny belegt) | **offen** | docs/status/mcp-server-weiterentwicklung-maintenance.md:61-63 |
| GB1 | V3-Reviewer-Gate (Budget, Quick-Fix, Guards, E2E-Smoke) | **offen** | docs/plans/vs-code-extension-bauplan.md:62 |
| GB2 | V3-Gate-Nachweis (IDE-Gate und CI-Gate, Bypass-Doku) | **offen** | docs/plans/vs-code-extension-bauplan.md:72 |
| G2 | Tier-Gate Gateway (LiteLLM/Bifrost OSS vs. Enterprise) | **offen** | docs/strategy/gateway-plugin-umsetzungsplan.md:75-76 |
| G3 | Rechts-Gate (DPIA, AVV, Betriebsrat, Logging/Reveal) | **offen**, Release-Kriterium | docs/strategy/gateway-plugin-umsetzungsplan.md:78-79; ADR 0019:26-28 |
| I0 | Azure-Go für Stream I (Shop-Partner) | **offen** | docs/management/master-weiterentwicklungsplan.md:125 |

Die Erfüllung von G0/G1 beruht ausschließlich auf der Eigentümerdeklaration; Nachweise liegen
vertraulich beim Eigentümer (ADR 0019:15-18). Dieses ADR erklärt kein Gate für erfüllt.

### 5. In-Product-Stränge

S1 (strukturierte Inhalte), S2 (Eintippen/Drag&Drop), S3 (SIEM-mTLS) und S4 (grafische Konsole)
laufen parallel zum aktiven Neukanal (docs/management/master-weiterentwicklungsplan.md:40). Sie
sind keine Kanäle im Sinne dieser ADR und brauchen keinen Neukanal-Slot.

## Alternativen

- **Weiter wie bisher (parallele Aktivierung nach ADR 0015):** verworfen. Dann wäre „aktiv“
  beliebig und die Ein-Stream-Regel hätte keine Grenze.
- **Feste Kill-Termine beibehalten:** verworfen per ADR 0016 (Kundenzusagen liegen vor).
- **Ein Kanal dauerhaft (V2) ohne Sequenz:** verworfen. V3/V4 hätten dann keinen definierten
  Startpunkt.
- **Strikte Reihenfolge ohne Eigentümer-Ausnahme:** verworfen. Der Eigentümer muss umordnen können
  (Präzedenz ADR 0015); die Ausnahme läuft dann über eine ADR-Änderung, nicht über ein Plandokument.

## Konsequenzen

- Masterplan §8 und die Kanaldokumente werden an dieses ADR angeglichen. Als neueres Dokument geht
  es nach der Konfliktregel vor (docs/management/master-weiterentwicklungsplan.md:18).
- V2 bleibt aktiv. Planung, Spikes und Dokumentation für V3/V4 sind erlaubt; eine Kanal-Aktivierung
  ist es nicht.
- Der quartalsweise Review ersetzt die Terminlogik, nicht die Nachweislogik der Gates (ADR 0016:21).
- Das Gate-Register ist die eine Statusansicht; die Kanaldokumente bleiben die Definitionsquelle.

## Risiken

- **Scheinaktivität:** Doku und Spikes könnten als Fortschritt zählen, ohne dass ein Gate näher
  kommt. Gegenmaßnahme: Fortschritt wird nur am nächsten Gate-Evidenzstück gemessen (Befehl + Exit
  + Artefakt).
- **Aushöhlung durch Ausnahmen:** informelle Umordnungen würden die Regel erodieren. Gegenmaßnahme:
  Umordnung nur per ADR-Änderung.
- **Register-Drift:** Gates ändern sich in Kanaldokumenten. Gegenmaßnahme: Abgleich im
  Quartalsreview, Statuszeile mit Quelle.
- **Endlose Pause:** Gegenmaßnahme: Stop-Kriterium 4 (zwei Reviews ohne Fortschritt).
- **Rechtsrisiko V4:** Eine Aktivierung ist kein Release; G3 bleibt Release-Kriterium
  (ADR 0019:26-28).

## Offene Punkte

1. **Angleichung:** Masterplan §8 sowie die Anmerkungen in ADR 0015/0016 müssen auf dieses ADR
   verweisen (in dieser Änderung bewusst nicht geändert).
2. **V2-Gate:** Der Eigentümer bestätigt, dass GA2 (nicht GA1) den Slot freigibt.
3. **Eigentümer-Go vom 2026-12-11:** Ist die Entscheidung „alle drei Produkte umsetzen“
   (docs/strategy/release-plans-mcp-vscode-gateway.md:105-112) eine Umordnung im Sinne dieser ADR
   oder nur eine Portfolio-Zusage? Die Auslegung entscheidet, ob V3/V4 weiterhin warten.
4. **Register-Pflege:** Wer das Register fortschreibt und ob es dauerhaft in dieser ADR oder in
   einem Statusdokument liegt.
5. **JetBrains:** Nachfrage-Nachweis und Kanal-Owner sind noch nicht benannt.

## Was diese ADR nicht entscheidet

- Technische Kanalspezifikationen: diese stehen im S9-Plan bzw. in den V2–V4-Abschnitten
  (Masterplan §8; docs/strategy/release-plans-mcp-vscode-gateway.md,
  docs/plans/vs-code-extension-bauplan.md, docs/strategy/gateway-plugin-umsetzungsplan.md,
  docs/status/mcp-server-weiterentwicklung-maintenance.md).
- Gate-Definitionen und Exit-Kriterien der Kanäle.
- Claims, Lizenz-, Preis- und Zertifizierungsfragen.
- Ob ein Kanal produktreif ist: Aktivierung heißt Arbeit am nächsten Gate, nicht Release.
