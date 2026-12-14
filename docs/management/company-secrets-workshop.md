<!-- doc-face: external -->
# Company Secrets Workshop: 90 bis 120 Minuten

Der Workshop entscheidet, welche Begriffe erkannt werden, welche Baseline gilt
und wie der Kunde die Regeln pflegt. Er ist kein Verkaufsgespräch. Ergebnis ist
ein ausgefülltes [Worksheet](company-secrets-worksheet.md) mit Entscheidungen,
Ownern und einer Testrunde in der Extension.

## Rollen

| Rolle | Teilnehmer | Beitrag |
|---|---|---|
| Management | Kunde, Sponsor | Scope, Prioritäten, Entscheidung |
| Compliance | Kunde, Datenschutz/Recht | Datenklassen, Grenzen, Freigabe |
| IT | Kunde, Administration | Deployment, Signierung, Betrieb |
| Beratung | Partner | Moderation, Regeln, Validierung |
| Fachbereich | Kunde, Regel-Owner | Begriffe, Beispiele, Alltag |

Der Workshop funktioniert auch ohne Management-Teilnahme, dann muss die
Baseline-Entscheidung vorher schriftlich delegiert sein.

## Vorbereitung

- Ein Scope-Dokument mit Sites, Browser und Datenklassen.
- Ein Laptop mit geprüftem Enterprise-Build (`npm run build:ext:enterprise`,
  `dist/` als unpacked extension geladen) und Zugang zu einem Testprofil.
- Das [Worksheet](company-secrets-worksheet.md) als Tabelle, gedruckt oder
  digital.
- Ausschließlich synthetische Beispieldaten. Keine echten Kunden-, Personal-
  oder Geheimdaten in Workshop-Dokumenten, Screenshots oder Test-Pastes.

## Agenda (90 Minuten)

| Zeit | Block | Leitung | Ergebnis |
|---|---|---|---|
| 0–5 | Begrüßung, Ziele, Rollen | Partner | Erwartung geklärt |
| 5–20 | Ist-Aufnahme: Datenklassen, KI-Nutzung, Sites, bestehende DLP | Compliance, IT | Scope bestätigt |
| 20–30 | Produktgrenzen und Baseline-Optionen | Partner | Gemeinsames Verständnis |
| 30–50 | Regel-Inventur: Begriffe, Beispiele, Owner | Fachbereich | Kandidatenliste |
| 50–65 | Priorisierung: Schaden × Häufigkeit | Alle | Rangfolge |
| 65–80 | Testblock in der Extension | IT, Partner | Regeln getestet |
| 80–90 | Entscheidungen, Sign-off, nächste Schritte | Sponsor | Protokoll |

## Agenda (120 Minuten)

Für 120 Minuten die Blöcke ab Minute 65 ersetzen:

| Zeit | Block | Leitung | Ergebnis |
|---|---|---|---|
| 65–85 | Testblock mit Review-Overlay und Dev-Import | IT, Partner | Regeln und Beispiele geprüft |
| 85–100 | Deployment, Rollout-Ringe, Rollback | IT, Partner | Betriebsweg entschieden |
| 100–110 | Feinschliff: Kontextwörter, Allowlist, Severity | Fachbereich | Regeln konsolidiert |
| 110–120 | Sign-off und Übergabe | Sponsor | Checkliste unterschrieben |

## Moderation

- Timeboxen. Themen, die nicht in den Scope gehören, auf einem Parkplatz
  notieren.
- Jede Regel bekommt einen Owner. Eine Regel ohne Owner wird nicht aufgenommen.
- Nach dem Positiv-Beispiel immer das Negativ-Beispiel fragen: „Welcher Text
  sieht ähnlich aus, ist aber harmlos?“
- Zwischen „nice to detect“ und „muss erkannt werden“ unterscheiden. Die
  Priorisierung entscheidet, nicht die lauteste Stimme.
- Entscheidungen protokollieren, nicht Meinungen. Offene Punkte mit
  Verantwortlichem und Datum versehen.
- Keine echten Daten zeigen. Wenn ein Fachbereich echte Daten zeigt, abbrechen
  und auf synthetische Beispiele wechseln.

## Priorisierung: Schaden × Häufigkeit

| Schaden | Häufigkeit | Priorität | Severity | Vorgehen |
|---|---|---|---|---|
| hoch | hoch | P1 | `high` | sofort, enges Muster, Allowlist |
| hoch | niedrig | P2 | `high` | Kontextwörter, Review-Beispiel |
| niedrig | hoch | P3 | `medium` | beobachten, Review-Last messen |
| niedrig | niedrig | P4 | `low` | nicht aufnehmen |

`high` wird im Review-Overlay vorausgewählt und kann nicht abgewählt werden;
`medium` wird nur gelockt, wenn die Policy `companySecrets.enforceSeverity` auf
`medium` setzt. „Original einfügen“ bleibt der ausdrückliche Ausweg.

## Entscheidung: core10, extended20 oder eigener Satz

| Option | Wann | Kosten |
|---|---|---|
| `core10` (Standard) | Generische Identifier reichen; schneller Start | Geringe Review-Last, wenige kundenspezifische Treffer |
| `extended20` | Mindestens drei zusätzliche Konzepte kommen regelmäßig vor | Mehr Treffer und mehr False Positives |
| `none` | Kunde will ausschließlich eigene Regeln | Kein generischer Schutz; Entscheidung dokumentieren |
| Eigene Regeln | Tenant-spezifische Codes, Geheimnisse oder Kontext nötig | Pflege, Owner, Signierung |

Entscheidungsregeln:

- Ohne besondere Begründung `core10`.
- `extended20` nur, wenn die zusätzlichen Begriffe im Korpus oder in
  synthetischen Beispielen nachweislich auftreten und das Team die zusätzliche
  Review-Last akzeptiert.
- `none` nur mit vollständigem eigenen Regelsatz und schriftlicher Entscheidung.
- Eigene Regeln sind unabhängig von der Baseline; sie werden signiert
  ausgeliefert.

Die Konzeptsätze liegen unter `examples/company-secrets/` als
`concepts-core10.rules.json` und `concepts-extended20.rules.json`, der
synthetische Korpus als `corpus.json`.

## Testblock

1. **Build laden.** Enterprise-Build starten (`npm run build:ext:enterprise`)
   und `dist/` als unpacked extension im Testprofil laden.
2. **Dev-Import.** Options-Seite → „Company Secrets (Dev)“ → JSON importieren.
   Ein Pack (`{ "schemaVersion": 2, "rules": [ … ] }`) oder ein Regel-Array
   einfügen, „JSON übernehmen“, dann „Regeln anwenden“. Die Regeln gelten nur
   in diesem Profil und sind unsigniert; nur für Tests verwenden.
3. **Rule Test.** Options-Seite → Rule Test: synthetischen Text einfügen und
   prüfen, ob Typ, Platzhalter, Regel-ID und Match stimmen. Der Test schreibt
   kein Audit-Event und lädt nichts hoch.
4. **Review-Overlay.** Auf einer unterstützten Seite (ChatGPT, Claude, Gemini)
   synthetischen Text einfügen. Im Overlay prüfen: Treffer, Severity-Sperre,
   Ersetzen oder Behalten. Ein `high`-Treffer muss gesperrt sein.
5. **Aufräumen.** „Zurücksetzen“ in der Dev-Karte wählen, damit keine
   Testregeln im Profil bleiben.

Ein ungültiges Muster lehnt den gesamten Satz ab; die zuletzt aktiven Regeln
bleiben bestehen. Das ist erwartetes Verhalten, kein Bug.

## Sign-off-Checkliste

- [ ] Scope, Sites und Browser bestätigt
- [ ] Datenklassen und Grenzen kommuniziert
- [ ] Begriffe priorisiert, Owner pro Regel benannt
- [ ] Baseline-Entscheidung dokumentiert
- [ ] Positiv- und Negativ-Beispiele pro Regel vorhanden
- [ ] Kontextwörter und Allowlist begründet
- [ ] Testblock bestanden (Dev-Import, Rule Test, Overlay)
- [ ] Deployment-Weg und Rollout-Ringe entschieden
- [ ] Signaturschlüssel und Trust Root verantwortet
- [ ] Rollback und Kill-Switch-Drill geplant
- [ ] Nächster Review-Termin
