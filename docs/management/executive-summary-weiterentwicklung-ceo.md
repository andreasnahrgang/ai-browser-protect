<!-- doc-face: internal -->
<!-- Intern: nicht Teil der kuratierten öffentlichen Repo-Veröffentlichung. -->
# Executive Summary Weiterentwicklung — für den CEO

| Feld | Wert |
|---|---|
| Stand | 2026-12-10 |
| Basis | `docs/management/master-weiterentwicklungsplan.md` (Masterdokument Weiterentwicklung, v0.6.0) |
| Zweck | Geschäftliche Entscheidungsgrundlage: zukünftige Zielgruppen, Prioritäten, Vorbedingungen |
| Charakter | Empfehlungen, keine Beschlüsse; nach außen nur als „geplant“ kommunizierbar (Claim-Disziplin) |

## 1. Lage in drei Sätzen

Privacy Guardrail Enterprise (v0.6.0, Public Beta) verhindert das versehentliche Einfügen sensibler Daten in KI-Chats — lokal im Browser, ohne Netzübertragung. Kernfunktionen stehen; die nächste Phase ist bewusst **Betrieb & Integration**, nicht neue Erkennung. Bis zur Pilotreife sind es parallel laufend **~6–8 Wochen**; die Taktgeber sind Rechtspaket, Pen-Test und ISO-Vorbereitung — nicht die Technik.

## 2. Empfohlene zukünftige Zielgruppen

| # | Zielgruppe | Was sie kauft (Ausbaustufe) | Warum sie jetzt relevant ist | Status |
|---|---|---|---|---|
| Z1 | **Bestandskern: Enterprise-Nutzer mit Daten-/Controlling-Alltag** | Strukturierte Inhalte: Stufe A Excel (2–3 Wo), Stufe B Word (2–4 Wo) | Zell-/Blockgrenzen = präzisere Erkennung = weniger Fehlalarme = täglich sichtbarer Wert; erste Priorität | geplant, Welle 1 |
| Z2 | **Regulierte Unternehmen: Banken, Behörden, KRITIS** | SIEM-mTLS (4–6 PW), Vorfallprozess, ISO-Vorbereitung | Höchste Zahlungsbereitschaft, aber härteste Eintrittskarten: SIEM-Anbindung und Pen-Test sind Voraussetzung für diese Pilots | geplant, Welle 2 |
| Z3 | **Konzerne mit bestehender DLP/SIEM-Landschaft (Microsoft-first: Purview/Sentinel)** | Anbindungen: Policy-Mapper, Identitätsadapter, SIEM-Konnektoren (INT-1/3/4/6) | „Konzerne kaufen Anschlüsse, keine Bausätze“ — aber Aufwand hoch; nur bei Pilot-/Ausschreibungsdruck reaktivieren | geparkt |
| Z4 | **Öffentliche Hand + internationale Kunden (Horizont 2027)** | UI DE/EN, WCAG 2.2 AA, ISO 27001 → 42001 | In ~½ der Ausschreibungen ist ein undokumentiertes ISMS Ausschlusskriterium; Barriere-Arbeit zahlt sich erst später aus | geplant (Rahmen) |
| Z5 | **Entwicklungs- und Platform-Teams (neue Kanäle: MCP-Server, IDE-Plugins, AI-Gateways)** | Beratung/Integration statt Endgeräte-DLP | Wachsender Markt; aber: **kein Code vor 2 schriftlichen Pilot-Commits (G0)**, 8-Wochen-Kill-Kriterien, ein Stream gleichzeitig | konditional |
| Z6 | **Vertriebspartnerschiene: ISPs (2. Gang-to-Market)** | White-Label/mandantenfähige Verteilung über ISP-Portale | Vervielfacht Reichweite ohne eigenes Sales-Team; Voraussetzungen (Mandantenfähigkeit, Lizenzmodell) sind Grundentscheidungen | geparkt, No-Regret-Arbeiten laufen |

## 3. Empfehlungen an den CEO

- **R1 — Sequenz festhalten:** Wert im Bestandskern zuerst (Z1, Wellen 1–2), parallel Betriebsdienste für regulierte Pilots (Z2). Neukanäle (Z5) und Partnerschiene (Z6) nur gegen schriftliche Verbindlichkeit.
- **R2 — Pilotkunde aus Z2 als nächsten Meilenstein benennen:** Er validiert, welche Ausbaustufen tatsächlich bezahlt werden — Evidenz statt Annahme; seine Rückmeldung priorisiert die Wellen 4–5.
- **R3 — Kommerz-Vorbedingungen gleichrangig mit Technik behandeln:** Rechtspaket (AVV, DSMS, EU-AI-Act-Einstufung, Exportprüfung; DPIA-Entwurf wartet auf Behörden-/DSB-Freigabe), Preismodell (ohne Preismodell kein Angebot), externer Pen-Test + Security-Whitepaper (Standard-Eintrittskarte), ISO-27001-Vorbereitung. **Ohne AVV kein Enterprise-Abschluss.**
- **R4 — Lizenzmodell M1 vor jedem Partnervertrag entscheiden:** Grundsatzentscheidung (signierte Lizenzstufe im Regelwerk / Build-Variante / rein vertraglich) ist No-Regret und blockt sonst die ISP-Schiene.
- **R5 — Schutz vor Zerstreuung:** Alles Unveröffentlichte nur als „geplant“; bewusste Nicht-Ziele (unten) nicht durch Einzelanfragen aufweichen lassen — Abweichungen sind Eigentümer-Entscheidungen.

## 4. Was wir bewusst NICHT tun (Rückgrat der Fokusstrategie)

- Datei-Interceptor/„Dokumenten-Gateway“ (Stufe C-2): Produkt-Pivot, nur nach ausdrücklichem Eigentümer-Votum.
- LLM-basierte Klassifikation im aktuellen Zeitraum (Datenschutz-Aufklärung DPO #23 offen).
- Full-DLP-Eigenbau/Netzwerksensor; Ergänzung zu Netzwerk-DLP/CASB, kein Ersatz.
- ISP-Bausteine (Provisioning, Abrechnung, Zertifizierung) vor verbindlicher Anfrage.
- macOS/Linux vor Trigger (>~20 Apple-Geräte im Gespräch, Audit-Vorgabe, erster Linux-Kunde).

## 5. Aufwand und Rhythmus (Orientierung, ±30 %)

- Wellenmodell: W1 Stufe A → W2 SIEM-mTLS + Stufe B → W3 Konsole → W4/W5 Ausbau. Typing 10–14 PW, Konsole 10–16 PW.
- ISO-Zertifizierung = Organisations-Zertifizierung (ISMS), nicht Produkt-Zertifikat: 27001 ~12 Monate (53–90 PM), 42001 danach ~9 Monate (38–62 PM).
- Gesamtkonzert des 24-Monats-Plans (206–330 PM, ~5–8 FTE Engineering + 2–4 GRC) existiert als Referenz — als Blaupause, **nicht** als zu genehmigendes Budget; der wertvollste Hebel bleibt ein zahlender Pilotkunde, der die Reihenfolge der Ausbaustufen vorgibt.

## 6. Neue Kanäle (Stand 2026-12-10)

Der lokale MCP-Server (Kanal A1) läuft; die VS-Code-Erweiterung (Kanal B, Phasen B0–B2) ist umgesetzt — die Editor-E2E-Validierung steht noch aus. Für beide Kanäle liegen Pilot-Commitments vor (Evidenz vertraulich beim Eigentümer); die Kill-Kalender beider Streams sind per ADR 0016 aufgehoben. Die Empfehlungen dieses Papiers bleiben Empfehlungen.
