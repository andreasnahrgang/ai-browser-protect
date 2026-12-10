<!-- doc-face: internal -->
# ADR 0016 — Eigentümerentscheidungen 2026-12-10: Kill-Kalender aufgehoben, G0-B erfüllt, Fork-Snippets zurückgestellt

- Status: Angenommen, 2026-12-10
- Bezug: [ADR 0014](0014-mcp-server-stream.md) (Kill-Regel GA2+8 Wo) · [ADR 0015](0015-stream-b-aktivierung-architektur.md) (Kill-Kalender beider Streams; G0-B als offener Punkt) · Bauplan [docs/plans/vs-code-extension-bauplan.md](../plans/vs-code-extension-bauplan.md) (§3 B2, §7 offene Punkte)

## Kontext

Nach dem A1-Abschlussbericht und der B0/B1-Lieferung hat der Eigentümer am 2026-12-10 drei Entscheidungen getroffen. Wortlaut (Anweisung, Entwicklungsmaschine):

> „Die Selbstverpflichtung ist hiermit aufgehoben. Ich habe entsprechende Zusagen von Kunden."
> „Die Vorabedingung ist erfüllt. Beginne umgehend mit der Umsetzung von Stream B."
> „Eine spezielle Cursor-Devins-Snippets-Entwicklung ist per heute nicht notwendig, da dazu Kunden und Verkaufspartner fehlen. Dokumentiere diesen Umstand und die Entwicklung der Snippets ausdrücklich und ausführlich oder entwickle die Snippets, wenn der Aufwand weniger als eine Woche beträgt."

Zusätzlich bereitet der Eigentümer eine detaillierte Testanleitung für sich und für Reseller/Geschäftspartner vor und bindet diese in das E2E-Testing (GB1-Nachweis) ein.

## Entscheidungen

1. **Kill-Kalender beider Streams aufgehoben.** Die Regel „8 Wochen nach GA2/GB2 ohne zahlenden Pilot endet der Investitions-Stream" (ADR 0014 Nr. 4; ADR 0015 Nr. 1) wird per Eigentümerentscheid aufgehoben; Begründung: entsprechende Kundenzusagen liegen vor. Folgen:
   - Kein automatischer Investitionsstopp mehr zu festen Terminen; beide Streams laufen bis zu einer expliziten Eigentümerentscheidung weiter.
   - **Die Gates bleiben unberührt:** GA2, GB1 und GB2 verlangen weiterhin E2E-Evidenz (Befehl + Exit-Status + Artefakt), bevor kanalbezogene Claims (M3 „blockt", „PreToolUse-Deny") freigegeben werden. Aufgehoben ist die Terminlogik, nicht die Nachweislogik.
   - Der #304930-Watch (Microsoft natives Masking, Bauplan §5.1/§7.6) bleibt als Risikoregel aktiv; er war nicht Teil der Aufhebung.
2. **G0-B gilt als erfüllt.** Die kanalspezifische Vorbedingung (zwei Pilot-Commits mit VS-Code/Copilot-Alltag) wird per Eigentümerdeklaration vom 2026-12-10 als erfüllt erklärt (Nachweis beim Eigentümer, vertraulich, analog ADR 0014 Nr. 1). **B2 (Gates) beginnt umgehend.**
3. **Fork-Snippets (Cursor/Devin): Entwicklung zurückgestellt, Umstand dokumentiert.** Eine spezielle Snippet-Entwicklung ist per heute nicht notwendig; es fehlen dafür Kunden und Verkaufspartner. Der Umstand, die Aufwandsschätzung und der Wiederaufnahme-Trigger werden ausführlich in [docs/status/vs-plugin-weiterentwicklung-maintenance.md](../status/vs-plugin-weiterentwicklung-maintenance.md) (Abschnitt Fork-Markt) dokumentiert; die generischen Snippets bleiben mit Ungetestet-Hinweis im Extension-README. Der Fork-Spike bleibt Baustein B3.2.

## Konsequenzen

- B2 startet sofort: B2.1 Copilot-preToolUse-Gate (`pgscan`, dokumentierte Hook-Datei + Consent-Installer, Fail-open-Logging), B2.2 Pre-Commit/CI-Templates, B2.3 Paste-Spike (`DocumentPasteEditProvider`). Die E2E-Validierung im laufenden Editor läuft parallel über die Eigentümer-Testanleitung inkl. Resellern/Geschäftspartnern.
- Publish-Vorbereitung wird unmittelbar umgesetzt: `repository`-Feld im Extension-Manifest, LICENSE im Extension-Root. Publisher-Konto und Naming bleiben Eigentümer-Aktionen (Schritte im Maintenance-Dokument).
- Diese ADR aktualisiert die Kill-Regel-Passagen in ADR 0014 und 0015 (dort jeweils vermerkt). Der Masterplan (§8) wird bei seiner nächsten Überarbeitung angeglichen.

## Verweise

- [ADR 0014](0014-mcp-server-stream.md) · [ADR 0015](0015-stream-b-aktivierung-architektur.md)
- Bauplan §3 (B2-Gates), §4 (Claim-Matrix), §7 (offene Punkte)
- [docs/status/vs-plugin-weiterentwicklung-maintenance.md](../status/vs-plugin-weiterentwicklung-maintenance.md)
