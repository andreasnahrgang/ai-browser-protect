<!-- doc-face: internal -->
<!-- Intern: nicht Teil der kuratierten öffentlichen Repo-Veröffentlichung. -->
# Management-Reporting-Katalog: anonymisierte Produktmetriken

| Feld | Wert |
|---|---|
| Stand | 17. Dezember 2026 |
| Status | Verbindlich (Katalog V1.0) |
| Geltungsbereich | Privacy Guardrail Enterprise Produktfamilie: Browser-Extension, MCP Server, VS Code Extension, AI Gateway Plugin, KI Blocker |
| Zielgruppe | Geschäftsführung, Datenschutzbeauftragte, Produktmanagement, Engineering |
| Charakter | Definition der Metriken, Anonymitätsregeln und Dashboard-Oberfläche; Umsetzungsstand in Abschnitt 8. |
| Verwandte Dokumente | [Audit-Log](../security/audit-log.md), [Privacy Boundary](../release/privacy-boundary.md), [Erkannte Kategorien und Grenzen](../user/detected-categories-and-limitations.md) |

## 1. Zweck

Dieser Katalog legt verbindlich fest, welche Produktmetriken die Privacy Guardrail
Enterprise Produktfamilie für Management-Reports bereitstellen darf, wie jede Metrik
berechnet wird und wie die Anzeige gegen Re-Identifikation geschützt wird. Er gilt für
alle Varianten und für jedes Reporting-Interface. Wer eine Metrik hinzufügt, ändert oder
anzeigt, muss die hier definierten Regeln einhalten.

Leitgedanke: Reports enthalten ausschließlich Aggregat-Zähler. Personen, Geräte,
Inhalte und Konfigurationen einzelner Nutzer oder Unternehmen sind nicht rekonstruierbar.

## 2. Produktfamilie

| Bezeichnung | Verwendung in diesem Dokument |
|---|---|
| Browser-Extension | V1, Leitvariante |
| MCP Server | V2 |
| VS Code Extension | V3 |
| AI Gateway Plugin | V4 |
| KI Blocker | eigene Variante, ohne V-Kürzel in diesem Dokument |

Wo eine Metrik „alle Varianten“ nennt, wird je Variante getrennt ausgewiesen und
zusätzlich als Familie gesamt. Eine Variante ohne Merkmal zeigt `0` oder entfällt
begründet; sie wird nie durch Werte einer anderen Variante ersetzt.

## 3. Begriffe

| Begriff | Bedeutung |
|---|---|
| Metrik | Eine der zehn Kennzahlen in Abschnitt 5, identifiziert durch ihre ID |
| Dimension | Feste Ausprägung, nach der aggregiert wird (Variante, Kategorie, Schweregrad, Tier, Stufe, Pack, Zeitfenster) |
| Zelle | Aggregat für eine konkrete Kombination von Dimensionswerten in einem Zeitfenster |
| Bucket | Zeitliche oder numerische Gruppierung, in die Rohzähler vor der Aggregation fallen |
| Kohorte | Gruppe von Neuinstallationen eines Kalendertags oder einer Kalenderwoche |
| Aggregat | Summe oder Quote über mindestens k Beiträge nach Rauschen |
| Rohbeitrag | Einzelner Zähler einer Installation oder Sitzung; verlässt das Gerät nie im Klartext |
| k | Mindestzahl von Installationen bzw. Beiträgen hinter einer angezeigten Zelle; Default 20, nie unter 5 |
| ε (Epsilon) | Anteil des Differential-Privacy-Budgets, den eine Metrik je Anzeige verbraucht |
| Komplementär-Suppression | Zusätzliche Unterdrückung weiterer Zellen, damit eine verdeckte Zelle nicht aus Summen oder Differenzen rekonstruiert werden kann |
| Differenzierungsangriff | Rekonstruktion einer kleinen Zelle durch Subtraktion zweier größerer Anzeigen |
| Privacy-Klasse | P1/P2/P3; siehe Abschnitt 4.7 |
| Anzeigezyklus | Kalendertag, für den das Dashboard Abfragen beantwortet |
| Stand-Datum | Datum des letzten Aggregationslaufs, dem eine Anzeige zugrunde liegt |

## 4. Verbindliche Anonymitätsregeln

### 4.1 Verbotene Daten

In Reports und an jede Reporting-Schnittstelle dürfen folgende Daten nicht gelangen:

- **Keine Geräte- oder Installations-IDs** – weder im Klartext noch abgeleitet (kein Hash, kein Fingerprint, keine IP-Adresse als Ersatz).
- **Keine Inhalte** – keine Prompts, Antworten, Dokumente, Zwischenablageinhalte, Dateiinhalte.
- **Keine Hashes von Inhalten** – kein SHA, HMAC oder sonstiges Digest über Text oder Dateien.
- **Keine Datei- oder Seitennamen** – keine Pfade, Titel, URLs. Einzige Ausnahme: Domains aus dem öffentlichen Manifest der KI-Blocker-Prüfung, und nur in Metrik 7.
- **Keine Freitexte** – keine vom Nutzer, Kunden oder Regelautor stammenden Strings. Erlaubt sind feste Enums, IDs aus signierten Katalogen und Zahlen.
- **Keine personenbezogenen Kontaktdaten** – keine E-Mail-Adressen, Konten, Standorte.

### 4.2 Erlaubte Daten

- Aggregat-Zähler und daraus gebildete Quoten und Prozentwerte.
- Feste Dimensionswerte: Variante, Kategorie, Schweregrad, Risk-Tier, Rollout-Stufe, Pack-ID aus dem signierten Katalog, Manifest-Domain, Fehlerklasse, Zeitfenster.
- Metadaten der Anzeige: k-Wert, ε-Verbrauch, Privacy-Klasse, Stand-Datum, Suppressionsvermerk.

### 4.3 Anzeige-Pipeline

Jede Zelle durchläuft vor Anzeige, Export oder API-Ausgabe genau diese Schritte:

1. **Aggregation** über Secure Aggregation (Abschnitt 4.6) zum Zähler.
2. **Budgetprüfung**: Ist der ε-Anteil der Metrik im Anzeigezyklus verfügbar? Sonst keine Neuberechnung.
3. **Laplace-Rauschen**: `Lap(Δf ÷ ε_m)` auf jede Zelle, mit Sensibilität `Δf` (ein Beitrag ändert eine Zelle höchstens um 1; Quoten werden konservativ behandelt).
4. **k-Suppression**: Anzeige nur, wenn der verrauschte Wert ≥ k ist; sonst erscheint „<k“.
5. **Komplementär-Suppression**: Mindestens eine weitere Zelle je Zeile und Spalte wird unterdrückt, wenn sonst eine Zelle durch Summen oder Differenzen rekonstruierbar wäre.
6. **Rundung**: Zähler auf 10, Prozent auf 1 Prozentpunkt.
7. **Anzeige** mit ε-Verbrauch und Stand-Datum.

Die k-Suppression wird auf dem verrauschten Wert entschieden, nicht auf dem wahren Wert,
damit die Suppressionsentscheidung selbst nichts über kleine Zellen verrät.

### 4.4 Konsistente Suppression über Dimensionen und Zeiträume

- Eine Zelle hat in allen Anzeigen desselben Zyklus dieselbe Suppressionsentscheidung – unabhängig davon, über welche Karte, Dimension oder Filterkombination sie erreicht wird.
- Eine unterdrückte Zelle darf nicht in einer gröberen Auflösung wieder erscheinen (z. B. Kategorie × Woche „<k“, aber Monatssumme sichtbar), solange sie dort nach Rauschen die k-Schwelle nicht erreicht.
- Zeitfenster werden nur als konsistente, dokumentierte Mengen angeboten. Überlappende Fenster, deren Differenz eine Zelle unter k ergäbe, sind unzulässig.
- Summen werden mit demselben Schutz behandelt wie Teilzellen. Ein Gesamtwert, der eine unterdrückte Zelle freilegen würde, wird ebenfalls unterdrückt oder verrauscht.
- Jede Anzeige wird gegen bereits angezeigte Werte derselben Sitzung geprüft (Differenzierungsangriff). Bei Konflikt wird die kleinere Zelle unterdrückt.

### 4.5 Retention

- Aggregate werden **13 Monate** aufbewahrt und danach gelöscht; Backups unterliegen derselben Frist.
- **Rohbeiträge werden nicht gespeichert.** Nach der Secure Aggregation bleiben nur Summen; es gibt keine Rohdaten-Tabelle und keinen Rohdaten-Export.
- Einträge des Abfrage-Audits (Abschnitt 6.6) werden ebenfalls 13 Monate aufbewahrt.

### 4.6 Secure Aggregation und Transport

- Beiträge verlassen das Gerät nur maskiert (paarweise Masken oder Einmal-Pads). Der Aggregationsdienst sieht ausschließlich Summen, nie einzelne Beiträge.
- Die Summe wird nur mit einem Quorum an Schlüsselanteilen aufgelöst; ein einzelner Server kann keine Teilmenge entschlüsseln.
- Transport ausschließlich über TLS 1.2+ (bevorzugt 1.3). Es gibt keinen Rückkanal, der Einzelwerte liefert.
- Maskierte Beiträge und Summen enthalten keine IDs, Inhalte oder Hashes (Abschnitt 4.1).

### 4.7 Privacy-Klassen

| Klasse | Bedeutung |
|---|---|
| P1 – Aggregat-Zähler | Summe oder Quote über viele Installationen, ohne seltene Untergruppen |
| P2 – Verteilungs-Aggregat | Aufteilung nach festen Kategorien, Schweregraden, Tiers, Stufen oder Latenzbuckets; jede Zelle einzeln geschützt |
| P3 – Konfigurations-/Sicherheits-Aggregat | Rückschlüsse auf einzelne Regel-Packs, Policies oder Audit-Zustände möglich; gröbere Zeitfenster, k nie unter 20 |

## 5. Metrik-Katalog

### 5.0 Übersicht

| # | ID | Kurzname | Privacy-Klasse | k | ε-Anteil |
|---|---|---|---|---|---|
| 1 | `installations_active` | Aktive Installationen | P1 | 20 | 0,10 |
| 2 | `activation_rate` | Aktivierungsquote | P2 | 20 | 0,10 |
| 3 | `protected_values` | Geschützte Werte | P2 | 20 | 0,12 |
| 4 | `company_rule_effectiveness` | Company-Regel-Wirkung | P3 | 20 | 0,10 |
| 5 | `false_positive_rate` | Falsch-Positiv-Quote | P2 | 20 | 0,10 |
| 6 | `policy_enforcement` | Policy-Durchsetzung | P3 | 20 | 0,08 |
| 7 | `ai_blocker_effect` | KI-Blocker-Wirkung | P2 | 20 | 0,10 |
| 8 | `latency_reliability` | Latenz und Zuverlässigkeit | P2 | 20 | 0,10 |
| 9 | `retention` | Wiederkehr | P1 | 20 | 0,10 |
| 10 | `audit_integrity` | Audit-Integrität | P3 | 20 | 0,10 |

Summe der ε-Anteile: **1,00** je Anzeigezyklus. Wird eine Metrik nicht angezeigt,
verfällt ihr Anteil; Anteile anderer Metriken wachsen nicht nach.

### 5.1 `installations_active`

| Feld | Inhalt |
|---|---|
| **Definition** | Zahl der Installationen je Variante, die im Zeitfenster mindestens eine aktive Sitzung hatten; daraus WAU, MAU und Stickiness. |
| **Formel** | `WAU_v = Anz{Installationen von v mit ≥ 1 aktiver Sitzung in 7 Tagen}`; `MAU_v = Anz{… in 30 Tagen}`; `Stickiness_v = WAU_v ÷ MAU_v`. Gezählt wird am Quellgerät mit flüchtigen Zählern; übertragen wird nur die Summe. |
| **Produktbezug** | Alle fünf Varianten, je Variante und als Familie gesamt. |
| **Datenquelle** | Secure-Aggregation-Eingang der Varianten-Adapter (Extension, MCP Server, VS Code Extension, Gateway-Plugin, KI Blocker); keine Einzelzeilen. |
| **Einheit** | Anzahl; Stickiness in Prozent. |
| **Bucket-Größe** | Basis Tag; Anzeige als 7- und 30-Tage-Fenster je Variante. |
| **Privacy-Klasse** | P1 |
| **k-Schwelle** | 20 |
| **ε-Anteil** | 0,10 |
| **Wird NICHT erfasst** | Keine Installations- oder Geräte-IDs (auch nicht abgeleitet), keine IP-Adressen, keine Einzelinstallation, keine Sitzungsdauer je Installation, keine Betriebssystem- oder Browser-Aufschlüsselung unterhalb von k. |

### 5.2 `activation_rate`

| Feld | Inhalt |
|---|---|
| **Definition** | Anteil der Neuinstallationen einer Kohorte, die innerhalb von 7 Tagen eine erste Schutzaktion auslösen. Schutzaktion ist die erste Ersetzung, Blockierung oder Warnung, je nach Variante. |
| **Formel** | `activation_rate_v = Anz{Neuinstallationen mit erster Schutzaktion ≤ 7 Tage} ÷ Anz{Neuinstallationen der Kohorte}`. |
| **Produktbezug** | Alle fünf Varianten, je Variante ausgewiesen. |
| **Datenquelle** | Kohorten-Aggregate aus dem Secure-Aggregation-Eingang; Ereignisklasse „erste Schutzaktion“ als fester Enum. |
| **Einheit** | Prozent. |
| **Bucket-Größe** | Kohorte je Kalendertag, Anzeige als 7-Tage-Fenster; Kohorte × Variante. |
| **Privacy-Klasse** | P2 |
| **k-Schwelle** | 20 (Nenner und Zähler) |
| **ε-Anteil** | 0,10 |
| **Wird NICHT erfasst** | Keine Nutzerpfade, keine Inhalte oder Kategorien der ersten Schutzaktion unterhalb von k, keine Einzelkohorte unter k, keine Zuordnung zu einer Person. |

### 5.3 `protected_values`

| Feld | Inhalt |
|---|---|
| **Definition** | Anzahl gefundener und ersetzter Werte nach Kategorie. Es werden ausschließlich Zähler erfasst, nie Inhalte. |
| **Formel** | `geschuetzt[c] = gefunden[c] + ersetzt[c]` je Kategorie `c` aus dem festen Katalog; `gefunden[c]` und `ersetzt[c]` werden getrennt ausgewiesen. |
| **Produktbezug** | Alle fünf Varianten mit Erkennung; Ersetzung nur bei Varianten mit Ersetzungspfad. |
| **Datenquelle** | Metadata-only Detektionsereignisse (Kategorie-Zähler), wie im Audit-Log als `categories` vorgesehen. |
| **Einheit** | Anzahl. |
| **Bucket-Größe** | Kategorie × Tag; Anzeige je Woche. |
| **Privacy-Klasse** | P2 |
| **k-Schwelle** | 20 je Kategoriezelle |
| **ε-Anteil** | 0,12 |
| **Wird NICHT erfasst** | Keine gefundenen Werte, keine Platzhalter, keine Textausschnitte, keine Hashes, keine Datei- oder Seitennamen, keine Kategorien außerhalb des festen Katalogs, keine Kombination Kategorie × Domain. |

### 5.4 `company_rule_effectiveness`

| Feld | Inhalt |
|---|---|
| **Definition** | Treffer je Company-Secrets-Regel-Pack, Anteil der Packs ohne Fehler und Anzahl übersprungener Regeln. |
| **Formel** | `treffer(pack) = Σ treffer(regel) für alle regel ∈ pack`; `packs_ohne_fehler = 1 − Anz{Packs mit ≥ 1 Fehler} ÷ Anz{aktive Packs}`; `uebersprungen = Anz{Regeln mit Status „übersprungen“}`. |
| **Produktbezug** | Varianten mit Company-Secrets-Regeln: Browser-Extension, MCP Server, VS Code Extension, AI Gateway Plugin. |
| **Datenquelle** | Metadata-only Sync- und Detektionsereignisse; Pack- und Regel-IDs ausschließlich aus dem signierten Katalog. |
| **Einheit** | Anzahl Treffer; Prozent; Anzahl übersprungene Regeln. |
| **Bucket-Größe** | Pack × Woche. |
| **Privacy-Klasse** | P3 |
| **k-Schwelle** | 20 je Pack-Zelle |
| **ε-Anteil** | 0,10 |
| **Wird NICHT erfasst** | Keine Regel-Patterns, keine Regelnamen oder Beschreibungen, keine Trefferinhalte, keine Kunden- oder Paketnamen außer der signierten Pack-ID, keine Regel-Pack-Inhalte. |

### 5.5 `false_positive_rate`

| Feld | Inhalt |
|---|---|
| **Definition** | Anteil verworfener oder korrigierter Vorschläge an allen Vorschlägen, aufgeschlüsselt nach Schweregrad. |
| **Formel** | `fp_rate[s] = (verworfen[s] + korrigiert[s]) ÷ vorschlaege[s]` je Schweregrad `s`. |
| **Produktbezug** | Alle Varianten mit Vorschlags- oder Warnpfad. |
| **Datenquelle** | Metadata-only Override- und Feedback-Ereignisse mit festen Enum-Klassen; keine Freitexte. |
| **Einheit** | Prozent; Zähler. |
| **Bucket-Größe** | Schweregrad × Woche; Kategorie nur als zusätzliche Dimension, wenn die Zelle ≥ k bleibt. |
| **Privacy-Klasse** | P2 |
| **k-Schwelle** | 20 |
| **ε-Anteil** | 0,10 |
| **Wird NICHT erfasst** | Keine Vorschlagsinhalte, kein Originaltext, kein Platzhaltertext, keine Korrekturtexte, keine Kategorie unterhalb von k. |

### 5.6 `policy_enforcement`

| Feld | Inhalt |
|---|---|
| **Definition** | Anteil der aktiven Installationen mit aktiver Managed Policy, Nutzung des Kill-Switch und Anzahl gesperrter Einstellungen. |
| **Formel** | `policy_anteil = Anz{Installationen mit aktiver Managed Policy} ÷ Anz{aktive Installationen}`; `kill_switch = Anz{Kill-Switch-Aktivierungen}`; `gesperrt = Anz{gesperrte Einstellungen}`. |
| **Produktbezug** | Alle fünf Varianten; je Variante nur, soweit Managed Policy dort wirkt. |
| **Datenquelle** | Policy-Metadaten (Policy-Version, Status, gesperrte Felder als Zähler) und aggregierte lokale Ereignisse; keine Werte. |
| **Einheit** | Prozent; Anzahl. |
| **Bucket-Größe** | Woche × Policy-Status (aktiv/inaktiv). |
| **Privacy-Klasse** | P3 |
| **k-Schwelle** | 20 |
| **ε-Anteil** | 0,08 |
| **Wird NICHT erfasst** | Keine Policy-Werte, keine Einstellungswerte, keine Mandanten- oder Kundennamen, keine Freitexte, keine Einzelkonfiguration, keine Kill-Switch-Zeitpunkte je Installation. |

### 5.7 `ai_blocker_effect`

| Feld | Inhalt |
|---|---|
| **Definition** | Blockierte und warnende Aufrufe nach Risk-Tier und Rollout-Stufe. Domains sind ausschließlich aus dem öffentlichen Manifest zulässig. |
| **Formel** | `blockquote[t,s] = blockiert[t,s] ÷ (blockiert[t,s] + gewarnt[t,s] + durchgelassen[t,s])` je Risk-Tier `t` und Rollout-Stufe `s`; zusätzlich die rohen Zähler. |
| **Produktbezug** | KI Blocker, Browser-Extension (KI-Chat-Schutz), AI Gateway Plugin, MCP Server. |
| **Datenquelle** | Metadata-only Entscheidungsereignisse (Tier, Stufe, Entscheidung); Domain aus der öffentlichen Manifest-Hostliste. |
| **Einheit** | Anzahl; Prozent. |
| **Bucket-Größe** | Risk-Tier × Rollout-Stufe × Woche; Domain × Monat. |
| **Privacy-Klasse** | P2 |
| **k-Schwelle** | 20 |
| **ε-Anteil** | 0,10 |
| **Wird NICHT erfasst** | Keine URLs oder Pfade, keine Seitentitel, keine Prompt- oder Antwortinhalte, keine Domains außerhalb des öffentlichen Manifests, keine Modell- oder Anbieternamen außerhalb des Manifests, keine Einzelentscheidung. |

### 5.8 `latency_reliability`

| Feld | Inhalt |
|---|---|
| **Definition** | p95-Erkennungslatenz in Buckets, crash-freie Sitzungen, Native-Host-Fehler und Sync-Erfolg. |
| **Formel** | `p95 = 95. Perzentil der Detektionslatenz je Bucket`; `crash_frei = 1 − Anz{abgestürzte Sitzungen} ÷ Anz{Sitzungen}`; `host_fehler[klasse] = Σ Fehler je fester Fehlerklasse`; `sync_erfolg = Anz{erfolgreiche Regel-Syncs} ÷ Anz{Sync-Versuche}`. |
| **Produktbezug** | Alle fünf Varianten; Native Host nur in Varianten mit Host-Anbindung. |
| **Datenquelle** | Aggregierte Laufzeitzähler; Fehlerklassen als fester Enum; Latenz als Histogramm, nicht als Einzelwert. |
| **Einheit** | Millisekunden (Bucket); Prozent; Anzahl. |
| **Bucket-Größe** | Latenz: `< 100 ms`, `100–200 ms`, `200–300 ms`, `300–500 ms`, `500–1000 ms`, `> 1000 ms`; Zeitraum Woche. |
| **Privacy-Klasse** | P2 |
| **k-Schwelle** | 20 je Bucket und Woche; p95 nur, wenn die Gesamtzahl im Zeitraum ≥ k ist. |
| **ε-Anteil** | 0,10 |
| **Wird NICHT erfasst** | Keine Stacktraces, keine Fehlertexte, keine Host- oder Gerätenamen, keine Einzel-Latenzwerte, keine Fehlerklasse unterhalb von k. |

### 5.9 `retention`

| Feld | Inhalt |
|---|---|
| **Definition** | 7-, 30- und 90-Tage-Wiederkehr als Kohorten-Summen. |
| **Formel** | `retention_d(C) = Anz{Installationen aus Kohorte C, aktiv an Tag d} ÷ Anz{C}` für `d ∈ {7, 30, 90}`; Anzeige nur als Summe über die Kohorte. |
| **Produktbezug** | Alle fünf Varianten; Familie gesamt und je Variante, wenn ≥ k. |
| **Datenquelle** | Dieselben flüchtigen Aktivitätszähler wie `installations_active`. |
| **Einheit** | Prozent. |
| **Bucket-Größe** | Kohorte (Kalenderwoche) × Rückkehrtag (7/30/90). |
| **Privacy-Klasse** | P1 |
| **k-Schwelle** | 20 (Kohortengröße) |
| **ε-Anteil** | 0,10 |
| **Wird NICHT erfasst** | Keine Aktivitätshistorie je Installation, keine Sitzungs-IDs, keine individuellen Rückkehrzeitpunkte, keine Kohorte unter k. |

### 5.10 `audit_integrity`

| Feld | Inhalt |
|---|---|
| **Definition** | Anzahl Audit-Einträge, Verifikationsfehler (Ziel 0), Exporte und Alter des letzten Checkpoints. |
| **Formel** | `eintraege = Σ Append-Ereignisse`; `verifikationsfehler = Σ fehlgeschlagener Verifikationen` (Ziel 0); `exporte = Σ JSON-Exporte`; `checkpoint_alter = Tage seit dem letzten gültigen HMAC-Checkpoint`. |
| **Produktbezug** | Varianten mit Audit-Log: Browser-Extension und Native Messaging Host; weitere Varianten, soweit sie das Audit-Log nutzen. |
| **Datenquelle** | Metadata-only Audit-Metadaten und Checkpoint-Metadaten; keine Event-Payloads. |
| **Einheit** | Anzahl; Tage. |
| **Bucket-Größe** | Tag; Anzeige je Woche. |
| **Privacy-Klasse** | P3 |
| **k-Schwelle** | 20 |
| **ε-Anteil** | 0,10 |
| **Wird NICHT erfasst** | Keine Event-Inhalte, keine Actor- oder Device-IDs (auch nicht gehasht), keine HMAC-Schlüssel, keine Head-Hashes, keine Zeitstempel einzelner Einträge, keine Exportinhalte. |

## 6. Management-Dashboard (Interface)

### 6.1 Karten

Das Dashboard besteht aus **genau zehn festen Karten**, einer je Metrik aus Abschnitt 5,
in der Reihenfolge der IDs. Es gibt keine frei konfigurierbaren Karten, keine
benutzerdefinierten Metriken und keine Karte ohne Katalog-ID. Jede Karte zeigt:

- Titel und Metrik-ID,
- Wert in der definierten Einheit,
- Bucket bzw. Zeitfenster,
- Privacy-Klasse und k-Wert,
- ε-Verbrauch dieser Anzeige,
- Stand-Datum,
- Suppressionsvermerk, falls Zellen fehlen.

### 6.2 Filter

- Filter sind nur für die im Katalog genannten Dimensionen zulässig (Variante, Kategorie, Schweregrad, Risk-Tier, Rollout-Stufe, Pack-ID, Policy-Status, Manifest-Domain, Kohorte, Zeitfenster).
- Ein Filterwert wird **nur oberhalb der k-Schwelle** angeboten: Liegt die Zelle nach Rauschen unter k, erscheint der Wert nicht als Filteroption. Alternativ darf er in „Sonstige“ zusammengefasst werden, wenn diese Gruppe ≥ k ist.
- Keine Freitextsuche, keine beliebigen Zeiträume, keine Filter auf Datei- oder Seitennamen, keine Filter auf Domains außerhalb des öffentlichen Manifests.

### 6.3 Unterdrückte Zellen und Export

- Unterdrückte Zellen erscheinen ausschließlich als **„<k“**, ohne Tooltip, ohne exakten Wert und ohne Suffix.
- **Kein Drill-down**: Karten verlinken nicht auf Ereignislisten, Rohdaten oder feinere Auflösungen.
- **Kein Export kleiner Zellen**: Ein Export ist nur zulässig, wenn jede enthaltene Zelle den Schutz der Anzeige durchläuft; unterdrückte Zellen bleiben auch im Export „<k“. Der Export enthält Metrik-ID, Filterwerte als Enums, ε-Verbrauch und Stand-Datum.
- Es gibt keine API und keinen Bericht, der diese Regeln umgeht.

### 6.4 ε-Verbrauch und Stand-Datum

- Jede Karte zeigt den verbrauchten ε-Anteil; die Kopfzeile zeigt die Summe und das verbleibende Budget des Anzeigezyklus.
- Jede Karte zeigt das Stand-Datum der zugrunde liegenden Aggregation. Ist das Budget erschöpft, wird der letzte Stand als zwischengespeicherte Anzeige mit dem Hinweis „Budget erschöpft“ wiederholt und nicht neu berechnet.
- Wiederholte Abfragen mit identischen Filtern werden aus demselben Ergebnis bedient und verbrauchen kein zusätzliches Budget.

### 6.5 Rollen und Rechte

| Rolle | Darf | Darf nicht |
|---|---|---|
| Management-Viewer | Alle zehn Karten lesen; Aggregate exportieren, sofern alle Zellen den Schutz durchlaufen | Rohdaten sehen; Schwellen oder Budgets ändern |
| Datenschutzbeauftragte/r (DPO) | Lesen; Suppressions- und ε-Details einsehen; neue Metriken, Schwellen und ε-Anteile freigeben; Abfrage-Audit lesen | Rohdaten sehen; Anzeigen ohne Freigabe ändern |
| Reporting-Administrator | Datenquellen und Schwellen innerhalb der freigegebenen Grenzen konfigurieren | Metriken unter den freigegebenen k-Wert senken; Rohdaten einsehen; Audit-Einträge ändern oder löschen |
| Auditor | Abfrage-Audit und Karten lesen | Einstellungen ändern |

Keine Rolle hat Zugriff auf Rohbeiträge, Einzelwerte oder unverrauschte Zähler.

### 6.6 Abfrage-Audit

Jede Dashboard-Abfrage wird protokolliert mit: Zeitstempel, Rollen-ID, Metrik-ID,
Filterwerten (Enum-Werte), k-Wert, ε-Verbrauch, Anzahl angezeigter und unterdrückter
Zellen sowie Kennung der Abfrage. Das Audit enthält keine Metrikergebnisse und keine
Inhalte. Es ist append-only, manipulationserkennbar (Hash-Kette) und 13 Monate
aufbewahrt. Löschen oder Ändern ist auch für Administratoren nicht möglich; lesbar ist
es für Auditor und DPO.

## 7. Verbindlichkeit und Änderung

- Diese zehn Metriken und ihre IDs sind verbindlich. Neue Metriken benötigen eine Katalog-ID, eine Privacy-Klasse, k, einen ε-Anteil und eine explizite „Wird NICHT erfasst“-Liste sowie die Freigabe durch die/den Datenschutzbeauftragte/n.
- Die ε-Anteile aller angezeigten Metriken dürfen je Anzeigezyklus zusammen 1,00 nicht überschreiten.
- k darf je Metrik erhöht, aber **nie unter 5** gesetzt werden; der Default ist 20. Eine Absenkung unter 20 erfordert eine dokumentierte Datenschutz-Folgenabschätzung und die Freigabe durch die/den Datenschutzbeauftragte/n.
- Änderungen werden versioniert; ältere Fassungen bleiben 13 Monate nachvollziehbar.

## 8. Umsetzungsstand

Stand: 17. Dezember 2026.

Die Reporting-Engine ist umgesetzt und testbar. `src/shared/reporting/` enthält:

| Datei | Inhalt |
|---|---|
| `metric-catalog.ts` | 10 Metriken: `installations_active`, `activation_rate`, `protected_values`, `company_rule_effectiveness`, `false_positive_rate`, `policy_enforcement`, `ai_blocker_effect`, `latency_reliability`, `retention`, `audit_integrity` – über `browser`, `mcp`, `vscode`, `gateway` und `ai-blocker` |
| `privacy.ts` | Laplace-Rauschen, Bucketing, k-Suppression, ε-Komposition |
| `suppression.ts` | Komplementäre Suppression, Carry-Forward über Perioden |
| `secure-aggregation.ts` | Additive Secret Shares |
| `management-report.ts` | `buildManagementReport`, `renderManagementReport` |

Das Schema liegt unter `schemas/management-report.schema.json`.

- **k:** Default 20, harte Untergrenze 5.
- **ε:** 0,1 je Metrik; das Budget wird je Metrik einmal pro Report verbraucht.
- **Retention:** 13 Monate; keine Rohbeiträge.
- **Tests:** 23 Tests in 4 Suiten (privacy 6, management-report 8, suppression 4,
  secure-aggregation 5); Gesamtsuite 2283 Tests grün; `tsc` clean.
- **Interface:** Mockup `docs/management/management-reporting-dashboard.html` mit festen
  Karten, Filtern nur oberhalb k, „<k“-Anzeige, kein Drill-down unter k, kein Export
  kleiner Zellen sowie sichtbarem ε-Budget und Stand-Datum.

**Noch offen:** echte Telemetrie-Erfassung in den Produkten, Aggregations-Server,
Verwaltungs-UI in der Konsole (bisher Mockup), DPIA/Betriebsvereinbarung.
