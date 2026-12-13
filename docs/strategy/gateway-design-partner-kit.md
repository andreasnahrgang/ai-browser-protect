<!-- doc-face: internal -->

# Gateway design-partner kit (V4, Spur 2)

Status: 2026-12-10. Goal: two written pilot commitments, which is gate G0.
This is sales and pilot preparation, not a product release commitment.

## 1. Target profile

Must:

- EU/DACH company, roughly 500+ employees.
- Runs (or has a funded plan to run) a self-hosted LLM gateway, LiteLLM first.
- Routes LLM traffic that contains PII or regulated data.
- Has reachable security and data-protection owners.
- Names one technical owner for the pilot.

Nice to have: works council, agent/tool-call traffic, German-language data.

Disqualify: no gateway, cloud-only without self-hosting, no data-protection contact.

## 2. Pilot offer

- 6-8 weeks, free of charge, no production data in week 1.
- Customer provides: the LiteLLM instance, a test environment, test traffic, and
  contacts (platform, security, DPO).
- PGE provides: adapter configuration, detection rules, the measurement report,
  and a weekly review.
- Output: a joint measurement report and a go/no-go decision.

## 3. Success criteria per pilot

- At least 95% of the agreed PII entities detected on the pilot corpus.
- False-positive rate below 5% after calibration.
- p95 added guardrail latency at or below 300 ms for 1 KiB.
- No PII in logs; content logging off.
- DPO and works council sign off on the test phase.

## 4. What counts as a G0 commitment

A written commitment (email is enough) that names:

- the organisation and the environment,
- the pilot period,
- the responsible person,
- the success criteria,
- the willingness to provide test traffic.

An LOI without resources does not count.

## 5. Document checklist

- [ ] One-page pilot brief.
- [ ] Security questionnaire answers (self-hosted, no cloud egress, metadata-only audit).
- [ ] DPIA outline and data-flow diagram.
- [ ] DPA draft: the customer operates, PGE supports (decision D3).
- [ ] NDA.
- [ ] Test plan and corpus guidelines (no real personal data).

## 6. Outreach sequence

1. Warm intro through existing extension contacts.
2. 30-minute call: gateway, traffic, PII, goals.
3. Send the pilot brief and the questionnaire.
4. Technical workshop: configuration and corpus.
5. Written commitment.

## 7. Candidate list

Keep 5-10 organisations with: name, gateway, traffic volume, PII use case,
contact, status, next action, date. No names are recorded here.

## 8. Timeline

- Week 1: documents.
- Week 2-3: conversations.
- Week 4-6: technical clarification.
- Week 6-8: commitments.

## 9. Risks

- Only one partner: G0 is not met.
- Security blocks without certification: answer with open source and self-hosting.
- Works council: brief early.
- The partner wants a managed service: decision D3 applies.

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
