<!-- doc-face: internal -->
# Privacy Guardrail Enterprise mit Dokumenten-Scan-Funktionalität — Evaluierung

> Archiv-Snapshot (Stand 2026-12-07). Aktuelle Wahrheit: `docs/status/capability-matrix.md`; Aussagen in diesem Dokument sind historisch.

| Feld | Wert |
|---|---|
| Datum | 2026-12-07 |
| Basis | Privacy Guardrail 0.6.0 (Tag `v0.6.0` auf `49ee8f2`, main `3c13d32` nach #254) |
| Status | Evaluierung und Gesamturteil; keine Umsetzung begonnen |
| Rolle | Principal Reviewer |
| Beziehungen | Technische Detailbasis: `docs/archive/dateien-weiterentwicklung.md` · Belegstand: `docs/status/claim-matrix.md` |
| Geltung für Marketing | `docs/status/marketing-claim-matrix.md` |

## 1. Executive Summary

1. **Privacy Guardrail 0.6.0 ist ein reifer, breit getesteter Paste-Interceptor mit
   Enterprise-Governance — und kein Dokumenten-Scanner.** Beide Hälften dieses
   Satzes sind für jede interne und externe Kommunikation gleich wichtig. Das
   Produkt interceptet Paste-Events in Chat-Inputs; es parst, reviewt und
   redigiert keine Dateien.
2. **„Dokumenten-Scan" beschreibt zwei verschiedene Produkte.** Pfad 1
   (struktur-bewusster Paste-Schutz: Stufe A Excel, Stufe B Word) erweitert das
   bestehende Produkt ohne Änderung des Privacy-Modells. Pfad 2
   (Datei-Pre-Scan/Datei-Interceptor: Stufe C) ist ein bewusster Pivot mit
   anderem Interception-Punkt, anderer UI-Form und erweiterter
   Privacy-Garantie.
3. **Bewertung als Principal Reviewer:** Stufe A sofort (höchster
   Enterprise-Wert, niedrigstes Risiko, 2–3 Wochen). Stufe B danach als
   Inkrement (2–4 Wochen). Stufe C-1 nur bei Tenant-Nachfrage (4–6 Wochen).
   Stufe C-2 nur als eigenständige Produktentscheidung (2–3 Monate, eigenes
   Privacy-Modell).
4. **Das Label „KI-gestützt" trägt das Produkt nur mit klarer Definition.** Die
   Erkennung ist eine lokale, deterministische Pipeline aus RE2-Mustern und
   NER-Komponenten im Rust-WASM-Matcher — kein LLM, keine Cloud-Verarbeitung.
   Wer „AI Document Scan" kommuniziert, ohne diese Definition zu liefern,
   erzeugt einen Claim, den das Produkt nicht einlöst (Details in Abschnitt 6
   und in der Marketing-Claim-Matrix).

## 2. Ist-Stand 0.6.0 — was belegt ist

Kondensiert aus `docs/status/claim-matrix.md` (dort steht die verbindliche
Belegzuordnung; hier nur die für die Evaluierung relevanten Reihen):

| Fähigkeit | Status | Kern-Beleg |
|---|---|---|
| Lokale PII-/Firmendaten-Erkennung (RE2 + NER, Rust-WASM) | OK | `crate/src/regex_recognizers.rs`, Jest-Suite |
| Review-Overlay mit Human-in-the-Loop | OK | `src/ui/overlay/`, `overlay-model.ts` |
| Company Secrets: signierte Regel-Packs (Ed25519, `PG-SIG-1`) | OK | `native-messaging-host/packs/packs.go`, `rule-signing.md` |
| Kontext-Eingrenzung + Allowlists pro Regel | OK | Rust/Go/Extension durchgängig, Pack-Gate 0.6.0 |
| Severity-Enforcement (high nicht abwählbar) | OK | `overlay-model.ts`, ADR 0010 Punkt 13 |
| Enforcement-Modi assistive/warn/block, per-Site-Policy | OK | `enforcement-modes.md` |
| Fail-closed Paste-Gate | OK (nur Paste/Drop/IME-Pfad) | `bypass-resistance.md` |
| Tamper-evident Audit-Log (nur Metadaten, Hash-Kette) | OK | `audit-log.md`, `audit-verify.js` |
| SIEM-Weiterleitung (opt-in, metadaten-only, NMH) | OK (Enterprise-Build) | `siem/`, ADR 0007 Stage 2a |
| Managed Policy, Policy-Locks, Kill-Switch | OK | `managed-policy.ts`, `kill-switch.md` |
| Fleet-Inventory für MDM (redigiertes `status.json`) | OK | `fleet-inventory.md` |
| Intune-Deployment zweigleisig (.intunewin + Forcelist) | OK | `company-secrets-deployment.md` (#254) |
| Regel-Lifecycle mit Vier-Augen-Prinzip | OK | `rule-lifecycle.md` |
| Kein Netzwerk-Egress für Erkennung/Audit | OK | `check-privacy-boundary.js` |
| Tippen/DOM-Interception | MISSING | ADR 0003, nicht implementiert |
| Compliance-Zertifizierung (ISO, EU AI Act, BSI) | MISSING | keine existiert |
| 1521/1521 Jest-Tests, Coverage-Gates, SAST/DAST | OK | CI-Evidenz zum Release |

Ehrliche Vorbehalte, die jede Evaluierung nennen muss: Chromium-only
(Chrome/Edge), Linux+Windows in CI und macOS manuell; Public-Beta-Status;
Pilot-Smoke auf echten Accounts und kuratierter Public-Push stehen noch aus
(Anwender-Lane); DPO-Review läuft unter #23.

## 3. Die zentrale Abgrenzung: Paste-Interceptor vs. Dokumenten-Scanner

Das README sagt es selbst: „It is not a replacement for a network DLP, CASB, or
proxy." Die Architektur ist auf ein **Paste-Event im Chat-Input** gebaut. Für
„Dokumenten-Scan" gibt es genau zwei ehrliche Pfade:

1. **Kopieren-und-Einfügen aus Word/Excel/PDF** — das OS liefert
   `text/plain` (und oft `text/html`). Das ist der bestehende Flow: Er
   funktioniert heute, aber mit **Strukturverlust** (Zell- und
   Absatzgrenzen verschwinden; Regeln können fälschlich über Grenzen hinweg
   matchen).
2. **Datei-Upload der .docx/.xlsx/.pdf** — ein völlig anderer
   Interception-Punkt (`input[type=file]`, Drag-and-Drop-Upload), der binäre
   Formate parsen und redigiert wiederherstellen müsste. Das ist ein
   **Produkt-Pivot zum Dokumenten-DLP** — anderes Produkt, anderes
   Privacy-Modell, eigene ADR.

Jede Kommunikation, die Pfad 1 als „Dokumenten-Scan" verkauft, ist
Überzeichnung. Jede Roadmap, die Pfad 2 als „Erweiterung" tarnt, ist
Scope-Creep.

## 4. Evaluierung der Ausbaustufen

Bewertungskriterien: Enterprise-Wert (wie oft trifft es den echten
Nutzungsfall), technisches Risiko, Auswirkung auf das Privacy-Modell,
Claim-Kompatibilität (kann die Doku ehrlich bleiben), Aufwand.

| Stufe | Format / Pfad | Enterprise-Wert | Tech-Risiko | Privacy-Modell | Claim-Kompatibel? | Aufwand | Urteil |
|---|---|---|---|---|---|---|---|
| A | Excel/TSV aus Clipboard, zellweise | **hoch** — Tabellen sind der häufigste Enterprise-Paste | niedrig — bestehender Paste-Flow, keine neue Berechtigung | unverändert | ja — „zellweise Tabellen-Erkennung beim Einfügen" | 2–3 Wochen | **jetzt** |
| B | Word/HTML aus Clipboard, blockweise | mittel — Word-Text wird meist schon erkannt; Struktur- und Verstecktes-Inhalte-Gewinn | mittel — HTML-Qualität variiert nach Word-Version | unverändert | ja — „struktur-bewusster Paste-Review" | 2–4 Wochen | als Inkrement nach A |
| C-1 | PDF-Datei, Pre-Scan als separate Aktion | niedrig-heute — Nutzer laden PDFs, sie pasten sie nicht | mittel — pdf.js-Bundle/CSP, unzuverlässige Textextraktion | **erweitert**: geparstes Dokument liegt im Speicher | nur mit klaren Grenzen („Warnung ohne Redaktion") | 4–6 Wochen | nur bei Tenant-Nachfrage |
| C-2 | Datei-Interceptor für Uploads | hoch — aber anderes Produkt | hoch — CSP, Bundle, Redaktion binärer Formate | **neu**: Dokumenten-Gateway | nur als separates Produkt | 2–3 Monate | bewusster Pivot, eigene ADR, nicht als Erweiterung |

Feldbewertung im Detail (vollständige technische Begründungen je Stufe stehen
in `dateien-weiterentwicklung.md` und werden hier nicht wiederholt):

- **Stufe A** gewinnt, weil die Zelle die natürlichste Detektionseinheit ist:
  Eine `CUST-\d{5,12}`-Regel pro Zelle ist präziser als im Fließtext, das
  Redaktionsergebnis erhält die Tabellenstruktur, und der Rust-WASM-Matcher
  läuft mit derselben Engine, denselben Caps und demselben Zeitbudget. Der
  häufigste Einwand („Excel pasten nur wenige") ist empirisch falsch:
  Enterprise-Nutzer pasten öfter Tabellen in LLMs als Word- oder
  PDF-Inhalte.
- **Stufe B** hat den underrated-Nutzen, **versteckte Word-Inhalte**
  (Kommentare, Textfelder, Kopfzeilen-Fragmente), die im Paste-HTML
  mitreisen, sichtbar zu machen — das ist ein Datenschutz-Gewinn, den
  `text/plain`-Verarbeitung heute nicht bietet.
- **Stufe C-1** ist ein ehrlicher Pre-Scan mit Warncharakter — aber sie muss
  kommunizieren, was sie **nicht** tut: die PDF selbst redigieren. Der
  Hauptwert läge im Nachweis von Kantinen-PDFs mit Firmendaten vor dem
  Upload; ohne Tenant-Nachfrage ist das ein Feature ohne Käufer.
- **Stufe C-2** ist der einzige Pfad, der „Dokumenten-Scanner" im vollen
  Sinne rechtfertigen würde — und genau deshalb kein Inkrement: eigenes
  Berechtigungs-Review (breite Host-Permissions für Upload-Interception),
  eigene Store-Listing-Änderung, eigene Privacy-Garantie.

## 5. Was „Dokumenten-Scan" ehrlich bedeutet — Kommunikationsfähigkeit nach Stufe

| Wenn ausgeliefert | Ehrliche Formulierung | Unehrliche Formulierung (verboten) |
|---|---|---|
| Heute (0.6.0) | „Erkannt wird der eingefügte Text — auch aus Word, Excel, PDF-Kopien — als Text" | „Dokumenten-Scan" / „schützt vor Dokument-Leaks" |
| Nach Stufe A | „Zellweise Firmendaten-Erkennung beim Einfügen von Tabellen" | „Excel-Schutz" / „Dokumenten-Scanner" |
| Nach Stufe B | „Struktur-bewusster Review von Word-Inhalten, inklusive versteckter Fragmente" | „Word-DLP" |
| Nach Stufe C-1 | „PDF-Pre-Scan: Warnt vor Firmendaten im PDF-Text vor dem Upload; keine Redaktion der Datei" | „PDF-Schutz" / „redigiert Dokumente" |
| Nach Stufe C-2 (Pivot) | „Dokumenten-Gateway mit Redaktion vor dem Upload" — eigenes Produkt | — |

## 6. Der „KI"-Begriff — ehrliche Einordnung

Die Erkennungspipeline ist **lokal, deterministisch und auditerbar**:
RE2-Muster mit Caps und 50-ms-Zeitbudget, NER-Komponenten, Kontext- und
Allowlist-Eingrenzung, Semantic-Gate für Regelbeispiele. Das ist
Sicherheits-Engineering, kein Sprachmodell.

- **Gut kommunizierbar:** „Erkennung läuft lokal im Browser — musterbasiert
  plus NER, ohne Cloud." Technik benennen schlägt Label.
- **Verwerfbar:** „KI-basierte Dokumenten-Analyse" als Umschreibung der
  bestehenden Regex-Pipeline. Das ist AI-Washing und bricht bei der ersten
  technischen Nachfrage zusammen.
- **Falls LLM-basierte Klassifikation gewünscht wird:** Sie darf nur
  on-device laufen — sonst zerstört sie den Kern-Claim „kein Egress". Das
  ist ein eigenes, großes Vorhaben (Modellgröße im WASM-Bundle, Latenz,
  Erklärbarkeit) und in diesem Evaluierungszeitraum **nicht geplant**;
  die rechtliche Einordnung wäre mit dem DPO zu klären (offen, #23).

## 7. Wettbewerbs- und Positionierungseinordnung

| Dimension | Netzwerk-DLP / CASB (z. B. Purview, Netskope) | Enterprise-LLM-Gateway | **Privacy Guardrail** |
|---|---|---|---|
| Interception-Punkt | Netzwerkverkehr | API-/Proxy-Ebene | Browser-Paste, Endgerät |
| Sieht Inhaltsdaten | ja (im Verkehr) | ja (im Prompt) | **nur lokal im Overlay; Audit nur Metadaten** |
| Human-in-the-Loop vor Versand | nein (richtet danach) | teilweise | **ja — Overlay vor dem Einfügen** |
| Firmendaten-Governance | umfangreich, aber generisch | prompt-bezogen | **signierte Regel-Packs, Vier-Augen, Severity-Lock** |
| Deployment-Aufwand | hoch (Infrastruktur) | mittel (Netzänderung) | **niedrig (Extension + Intune)** |
| Bekannte Lücken | Endgerät-Ausnahmen, VPN | Umgehung via Privatgerät | Tippen/DOM nicht abgedeckt; Chromium-only; kein Zertifikat |

**Die Nische ist real:** Kein Wettbewerber kombiniert „Erkennung verlässt das
Gerät nicht" mit „Mensch entscheidet vor dem Versand" und „MDM-rolloutbar in
einem Nachmittag". Die Nische ist aber auch eng — sie endet dort, wo Kunden
CASB-Abdeckung, Zertifikate oder Typing-Schutz einkaufen wollen. Wer beides
will, kauft beide; das Produkt sollte das in der Kommunikation zulassen
(„ergänzt Netzwerk-DLP, ersetzt es nicht") statt es zu bestreiten.

## 8. Gesamturteil (Principal Reviewer)

**Reifegrad 0.6.0:** Das Produkt hält, was die interne Claim-Matrix belegt —
mit disziplinierten, testbaren Grenzen. Es ist die solide Basis für einen
bezahlten Enterprise-Piloten, nicht für ein Massenmarketing-„DLP".

**Dokumenten-Scan-Fähigkeit:** heute `text/plain`-Pfad (Strukturverlust);
nach Stufe A+B ein struktur-bewusster Paste-Schutz, der die häufigsten
Enterprise-Flows (Tabellen, Word) präzise abdeckt; PDF nur als klar
gekennzeichneter Pre-Scan; Datei-Interceptor nur als separates Produkt.

**Bedingungen für den Weg dorthin (bindend):**

1. ADR 0012 „Structured paste detection" **vor** jedem Code — trennt
   Zell-/Absatz-Ansatz vom Datei-Parser-Ansatz und dokumentiert die
   Privacy-Garantie je Pfad getrennt.
2. Eine Stufe, ein Feature-PR, ein Release — keine Mischung.
3. Claim-Matrix-Regeln gelten auch für die neuen Fähigkeiten: neue Zeile mit
   Beleg, bevor irgendetwas kommuniziert wird.
4. Stufe C-2 wird nie als „Erweiterung" begonnen; sie braucht ein
   Eigentümer-Votum als Produktentscheidung.
5. Schritt-für-Schritt-Plan mit Gefahren je Schritt:
   `ai-dokumenten-scan-entwicklungsplan.md`.

## 9. Nicht geprüft / offene Punkte

- pdf.js-CSP- und Bundle-Spike (nur bei C-1-Entscheidung nötig)
- Word-HTML-Varianten über Versionen (bräuchte echte Testdateien bzw.
  synthetischen Korpus-Generator)
- Ob LLM-Chats Excel-Tabellen als strukturierte Eingabe sinnvoll annehmen
  (Redaktion muss das Ausgabeformat erhalten)
- Pilot-Smoke auf echten Accounts, kuratierter Public-Push, DPO-Entscheid
  (#23) — Anwender-Lane, nicht Gegenstand dieser Evaluierung

---

> **Naming note (2026-12-30):** Product formerly Privacy Guardrail Enterprise is now ai browser
> protect; repository is `andreasnahrgang/ai-browser-protect`. Archive text is kept unchanged.
