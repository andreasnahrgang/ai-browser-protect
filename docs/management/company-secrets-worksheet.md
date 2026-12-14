<!-- doc-face: external -->
# Company Secrets: Regel-Worksheet

Das Worksheet ist das Arbeitsdokument für Workshop und Regel-Erstellung. Jede
Zeile beschreibt ein Konzept. Ausgefüllte Zeilen werden zu Regeln im Tenant-Pack;
das Pack wird validiert, signiert und über den Native Host oder die Managed
Policy ausgeliefert.

Nur synthetische Beispiele eintragen. Keine echten Geheimnisse, Kundennamen oder
personenbezogenen Daten in dieses Dokument kopieren.

## Vorlage

| ID | Begriff DE | Synonyme EN | Wertmuster | Kontextwörter | Allowlist | Severity | Positiv-Beispiel | Negativ-Beispiel | Owner | Aktiv |
|---|---|---|---|---|---|---|---|---|---|---|
| CS-01 |  |  |  |  |  |  |  |  |  |  |
| CS-02 |  |  |  |  |  |  |  |  |  |  |
| CS-03 |  |  |  |  |  |  |  |  |  |  |

## Ausgefüllte Beispiele

| ID | Begriff DE | Synonyme EN | Wertmuster | Kontextwörter | Allowlist | Severity | Positiv-Beispiel | Negativ-Beispiel | Owner | Aktiv |
|---|---|---|---|---|---|---|---|---|---|---|
| CS-01 | Projektcode | project code, PRJ | `\bPRJ-[A-Z]{2,6}-\d{4}\b` | Projekt, Projektcode, PRJ | `PRJ-TEST-0000` | high | Das Projekt PRJ-ALPHA-2026 startet im Mai. | PRJ-ALPHA ist kein gültiger Code. | Fachbereich Entwicklung | ja |
| CS-02 | Kundenkonto | customer account, CUST | `\bCUST-\d{6,9}\b` | Kunde, Konto, Customer, CUST | `CUST-000000` | high | Konto CUST-882134 wurde gesperrt. | Die Bestellung 882134 ist verspätet. | Vertrieb | ja |

## Spalten

| Spalte | Inhalt |
|---|---|
| ID | Eindeutig im Worksheet, z. B. `CS-01`; daraus wird die spätere Regel-ID abgeleitet. |
| Begriff DE | Kurzer deutscher Name, z. B. „Projektcode“. |
| Synonyme EN | Englische und alternative Schreibweisen für Suche und Doku. |
| Wertmuster | RE2-kompatibler regulärer Ausdruck. |
| Kontextwörter | Wörter, die in der Nähe stehen müssen, falls das Muster allein zu breit ist. |
| Allowlist | Exakte Texte, die trotz Muster nicht gemeldet werden. |
| Severity | `high`, `medium` oder `low`. |
| Positiv-Beispiel | Synthetischer Text, der matchen muss. |
| Negativ-Beispiel | Synthetischer Text, der nicht matchen darf. |
| Owner | Fachbereich oder Person, die die Regel pflegt. |
| Aktiv | `ja` oder `nein`. |

## Grenzen des Pack-Vertrags

- 1.000 Regeln pro Pack, 512 Zeichen pro Muster, 4 MiB pro Pack-Datei.
- `priority` liegt zwischen 100 und 200; Regel-IDs sind innerhalb des Packs
  eindeutig.
- Entity-Typen: `PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`, `CUSTOM_SECRET`.
- `replacementTemplate` ist Pflicht.
- Kontextwörter: 1 bis 32 Wörter à 1 bis 64 Zeichen, Fenster 1 bis 2.000
  Zeichen, Groß-/Kleinschreibung egal.
- Allowlist: bis zu 100 exakte Einträge à 1 bis 256 Zeichen.
- Wer `context` oder `allowlist` nutzt, setzt `minExtensionVersion` auf 0.6.0
  oder höher, sonst lehnt das Gate das Pack ab.
- `severity` steuert die Review-Sperre, nicht das Matching.

## Gute und schlechte Muster

| Bewertung | Muster | Grund |
|---|---|---|
| Gut | `\bPRJ-[A-Z]{2,6}-\d{4}\b` | Spezifischer Präfix, begrenzte Quantoren, Wortgrenzen |
| Gut | `\bCUST-\d{6,9}\b` | Klarer Präfix, begrenzte Länge |
| Schlecht | `[A-Z]+-\d+` | Zu breit; trifft jede Menge Prosa und Testdaten |
| Schlecht | `.*PRJ.*` | Greedy und ohne Grenze; trifft ganze Zeilen |
| Schlecht | `(?<=PRJ-)\d{4}` | Lookbehind wird von RE2 nicht unterstützt |
| Schlecht | `(?=geheim)` | Lookahead wird von RE2 nicht unterstützt |
| Schlecht | `PRJ-\w+` | Unbegrenzt; zieht Satzzeichen und Folgetext mit |
| Schlecht | `code` | Zu allgemein, ohne Kontext und ohne Negativ-Beispiel |

Weitere Regeln:

- Immer ein Negativ-Beispiel angeben. Ein Muster ohne Gegenprobe ist nicht
  fertig.
- Kontextwörter nur einsetzen, wenn das Muster allein zu viele Treffer liefert.
  Sie ersetzen kein gutes Muster.
- Allowlist-Einträge sind exakt und begründet. Sie sind kein Ersatz für ein
  engeres Muster.
- `high` nur für Daten, deren Offenlegung wirklich schwer wiegt; jede
  `high`-Regel erhöht die Review-Last und ist im Overlay gesperrt.
- Ein Konzept pro Regel. Zwei Konzepte in einem Muster erschweren Owner,
  Allowlist und Diagnose.
- Nach jeder Änderung: `npm run check:company-packs` und einen Dry Run gegen
  den Korpus ausführen; danach das Pack neu signieren.
