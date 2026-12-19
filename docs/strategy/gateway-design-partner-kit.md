<!-- doc-face: internal -->

# Gateway-Design-Partner-Kit (V4, Spur 2)

Stand: 2026-12-10. Ziel: zwei schriftliche Pilot-Commitments, das ist Gate G0.
Das ist Vertriebs- und Pilotvorbereitung, keine Produkt-Release-Zusage.

**Einordnung in die Produktfamilie:** Das Gateway ist Variante V4 der
Privacy-Guardrail-Produktfamilie (ADR 0017), nicht das Produkt selbst. Zur
Familie gehören außerdem die Browser-Erweiterung (V1, Leitvariante), Company
Secrets als querschnittliche Enterprise-Funktion, der MCP-Server (V2) und die
VS-Code-Extension (V3). Das neueste Produkt ist der **KI Blocker** (intern: AI
Site Shield): Er soll KI-Verzeichnisse und KI-Wrapper blockieren oder warnen.
Stand: **P0/P1-Fundament, noch kein Pilot, kein GA**; die Durchsetzung im Browser, die
Hinweisseite, der Sync und der Registry-Dienst fehlen noch. Er ist nicht
Gegenstand des Gateway-Piloten.

## 1. Zielprofil

Muss:

- EU/DACH-Unternehmen, grob 500+ Mitarbeitende.
- Betreibt (oder hat einen finanzierten Plan für) ein selbst gehostetes LLM-Gateway, LiteLLM zuerst.
- Routet LLM-Traffic, der PII oder regulierte Daten enthält.
- Hat erreichbare Security- und Datenschutz-Verantwortliche.
- Benennt einen technischen Owner für den Pilot.

Nice-to-have: Betriebsrat, Agent-/Tool-Call-Traffic, deutschsprachige Daten.

Disqualifizieren: kein Gateway, cloud-only ohne Self-Hosting, kein Datenschutz-Kontakt.

## 2. Pilot-Angebot

- 6–8 Wochen, kostenlos, in Woche 1 keine Produktionsdaten.
- Kunde stellt bereit: die LiteLLM-Instanz, eine Testumgebung, Test-Traffic und
  Kontakte (Plattform, Security, DPO).
- PGE stellt bereit: Adapter-Konfiguration, Erkennungsregeln, den Messreport
  und ein wöchentliches Review.
- Ergebnis: ein gemeinsamer Messreport und eine Go/No-Go-Entscheidung.

## 3. Erfolgskriterien pro Pilot

- Mindestens 95 % der vereinbarten PII-Entities im Pilot-Korpus erkannt.
- False-Positive-Rate unter 5 % nach Kalibrierung.
- p95 zusätzliche Guardrail-Latenz bei oder unter 300 ms für 1 KiB.
- Keine PII in Logs; Content-Logging aus.
- DPO und Betriebsrat stimmen der Testphase zu.

## 4. Was als G0-Commitment zählt

Ein schriftliches Commitment (E-Mail reicht), das nennt:

- die Organisation und die Umgebung,
- den Pilotzeitraum,
- die verantwortliche Person,
- die Erfolgskriterien,
- die Bereitschaft, Test-Traffic bereitzustellen.

Ein LOI ohne Ressourcen zählt nicht.

## 5. Dokumenten-Checkliste

- [ ] Einseitiger Pilot-Brief.
- [ ] Antworten auf den Security-Fragebogen (self-hosted, kein Cloud-Egress, metadata-only Audit).
- [ ] DPIA-Skizze und Datenflussdiagramm.
- [ ] AVV-Entwurf: Der Kunde betreibt, PGE unterstützt (Entscheidung D3).
- [ ] NDA.
- [ ] Testplan und Korpus-Leitlinien (keine echten personenbezogenen Daten).

## 6. Outreach-Sequenz

1. Warmes Intro über bestehende Extension-Kontakte.
2. 30-Minuten-Call: Gateway, Traffic, PII, Ziele.
3. Pilot-Brief und Fragebogen senden.
4. Technischer Workshop: Konfiguration und Korpus.
5. Schriftliches Commitment.

## 7. Kandidatenliste

5–10 Organisationen halten mit: Name, Gateway, Traffic-Volumen, PII-Use-Case,
Kontakt, Status, nächster Aktion, Datum. Hier werden keine Namen aufgezeichnet.

## 8. Zeitplan

- Woche 1: Dokumente.
- Woche 2–3: Gespräche.
- Woche 4–6: technische Klärung.
- Woche 6–8: Commitments.

## 9. Risiken

- Nur ein Partner: G0 ist nicht erfüllt.
- Security blockt ohne Zertifizierung: mit Open Source und Self-Hosting antworten.
- Betriebsrat: früh briefen.
- Der Partner will einen Managed Service: Entscheidung D3 gilt.

## 10. Outreach-Paket

Zusammengeführt aus `gateway-design-partner-outreach.md` (Stand 2026-12-10). Ziel: aus 10 qualifizierten Kontakten innerhalb von 4–6 Wochen **2 schriftliche Pilot-Commitments** (= G0). Es gibt keinen Produktionscode vor G0; Pilot ist Spike-Betrieb in der Umgebung des Partners.

### Kandidatenquellen (in dieser Reihenfolge)

1. Bestehende Extension-Kunden mit eigenem LLM-Gateway – warme Intros, höchste Trefferquote, weil Vertrauen und DPO-Kontext schon existieren.
2. DACH-Plattformteams mit self-hosted LiteLLM (GitHub-Issues, Meetups, Kundenreferenzen von LiteLLM-Integratoren).
3. Security-/AI-Governance-Netzwerke (BSI-Umfeld, Datenschutz-Foren, Hochschul-Rechenzentren).
4. Partner-Integratoren, die LLM-Gateways für regulierte Kunden betreiben.

### Qualification (in 2 Minuten entscheidbar)

- [ ] EU/DACH, ≥ 500 Mitarbeitende oder regulierter Mittelstand
- [ ] betreibt oder plant ein self-hosted Gateway (LiteLLM bevorzugt)
- [ ] verarbeitet PII/regulierte Daten in LLM- oder Agenten-Traffic
- [ ] hat Security-Verantwortliche + DPO/Betriebsrat eingebunden
- [ ] kann innerhalb von 8 Wochen eine Testumgebung bereitstellen
- [ ] benennt eine Ansprechperson mit Entscheidungsbefugnis für den Pilot

### E-Mail-Vorlagen

**Warm intro (DE, 6 Sätze)**

> Betreff: Kurzer Austausch zu PII-Schutz vor eurem LLM-Gateway?
>
> Hallo <Name>, wir sprechen uns über <gemeinsamer Kontakt/Kontext>. Wir bauen
> Privacy Guardrail als Detektions- und Policy-Schicht für Unternehmen, die
> ihre LLM-Aufrufe über ein eigenes Gateway routen – aktuell prüfen wir das
> mit LiteLLM. Bevor wir irgendetwas bauen: würdet ihr 30 Minuten über euren
> aktuellen PII-Schutz vor dem Gateway sprechen? Ich schicke euch gern vorab
> den Pilot-Brief.

**Follow-up (nach 5 Tagen, DE)**

> Hallo <Name>, kurzes Update: wir haben den LiteLLM-Weg in einer
> Testumgebung verifiziert – PII wird vor dem Upstream-Call maskiert,
> Streaming und Tool-Calls eingeschlossen. Ich würde euch das in 20 Minuten
> zeigen und eure Umgebung dagegen einordnen. Passt <Termin>?

**Pilot-Einladung (nach dem Call, DE)**

> Danke für das Gespräch. Zusammenfassung: Testumgebung <Umgebung>,
> Zeitraum <6–8 Wochen>, keine Produktionsdaten in Woche 1, Erfolgskriterien
> <Detektion, Fehlalarme, p95, Logs, DPO/Betriebsrat>. Wenn ihr einverstanden
> seid, schicke ich den Pilot-Brief und das Security-Questionnaire zur
> Unterzeichnung.

### Call-Agenda (30 Minuten)

1. 5 min: aktuellen Gateway-Stack und PII-Fluss skizzieren lassen.
2. 5 min: wo schmerzt es heute (Logs, DPO-Auflagen, Tool-Calls, Agents)?
3. 10 min: unseren Ansatz zeigen – Detektionsdienst im Tenant, Policy aus signierten Regeln, kein Cloud-Egress, Fail-closed-Verhalten.
4. 5 min: was ein Pilot kostet (Aufwand des Partners) und was er bringt.
5. 5 min: nächster Schritt und Ansprechpersonen festhalten.

### Discovery-Fragen

- Welche Gateways und Modelle laufen, wer betreibt sie?
- Welche Daten dürfen das Tenant-Netz verlassen – und welche nie?
- Wie sieht der heutige PII-Schutz aus (Presidio, Regex, nichts)?
- Was passiert bei Guardrail-Ausfall: blockieren oder durchlassen?
- Welche Nachweise braucht der DPO (DPIA, AVV, Logging, Löschkonzept)?
- Ist Streaming/Tool-Call-Nutzung im Scope der ersten Welle?
- Wer unterschreibt einen Pilot und wer kann ihn stoppen?

### Tracker (kopieren und pflegen)

| Kandidat | Kontakt | Gateway | Stage | Nächster Schritt | Owner | Notizen |
|---|---|---|---|---|---|---|
| | | | Lead / Call / Brief / Commitment | | | |

Stages: `Lead` → `Call` → `Pilot-Brief` → `Commitment` (G0 erfüllt).

### Was wir im Outreach nicht versprechen

- keine Zertifizierung oder Compliance-Garantie
- keinen Managed Service vor G3
- keine Client-De-Anonymisierung (Vault erst bei G1)
- keine Gateway-Kompatibilität ohne versionierte Test-Matrix
- keine Produktdaten in der ersten Pilotwoche
- keine Verfügbarkeits-, Termin- oder Wirkungszusagen zum KI Blocker vor GA
