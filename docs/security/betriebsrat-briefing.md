<!-- doc-face: evidence -->
<!-- Intern: Begleitblatt für Betriebsräte und Arbeitnehmervertretungen bei der Einführung. -->
# Betriebsrat-Briefing: Privacy Guardrail

| Feld | Wert |
|---|---|
| Stand | 22. Dezember 2026, Version 0.7.0 (package.json) |
| Zweck | Kurzinformation für Betriebsräte und Personalvertretungen vor der Einführung |
| Beantwortet | Mitbestimmungsrelevante Fragen nach § 87 Abs. 1 Nr. 6 BetrVG |
| Sprache der Einführung | Der Rollout ist eine Betriebsvereinbarung zwischen Arbeitgeber und Betriebsrat |

## Was das Werkzeug tut

Privacy Guardrail ist eine Browser-Erweiterung. Sie prüft Text, den eine
Beschäftigte in einen KI-Chat einfügen will, auf personenbezogene Daten und
Firmenmuster, zeigt die Funde an und ersetzt sie auf Bestätigung durch
Platzhalter. Der Zweck ist Schutz: Daten von Kundinnen, Patientinnen und
Beschäftigten sollen nicht unabsichtlich bei einem KI-Dienst landen.

## Was es ausdrücklich nicht tut

- Es zeichnet keine Chat-Inhalte auf. Das Prüfprotokoll speichert nur
  Metadaten: Ereignisart, Anzahl der Funde, Zeitstempel und pseudonyme
  Kennungen. Weder der eingefügte Text noch erkannte echte Werte werden
  gespeichert. Die Inhaltsfreiheit ist durch automatisierte Tests erzwungen.
- Es ist kein Leistungs- oder Verhaltenstracking. Es gibt keine Auswertung
  darüber, wer wie viel arbeitet. Es gibt keine Produktivitätskennzahlen.
- Es überträgt nichts an den Hersteller. Es gibt kein Hersteller-Backend, keine
  Telemetrie, kein automatisches Senden von Daten an uns.
- Es schützt nicht lückenlos. Vollständig geprüft und aktiv sind das Einfügen
  (Paste, text/plain) und Text-Drag&Drop; das Eintippen von Text wird nur über
  die optionale Typing-Review abgedeckt (Standard: aus; ADR 0020). Nicht
  abgedeckt sind Datei-/Bild-Drag&Drop (ein solcher Drop wird gewarnt, nicht geprüft).
  Strukturierte Tabellen sind im Paste- und
  Drop-Pfad aktiv, kein Feature-Flag
  (auditiert 2026-12-28: `paste-interceptor.ts:238-253,288-339`; `check-structured-tables`
  exit 0; 33 Fixtures; siehe `docs/status/capability-matrix.md`).

## Mitbestimmungsrelevante Punkte, offen benannt

| Punkt | Sachlage | Vorschlag für die Betriebsvereinbarung |
|---|---|---|
| Prüfprotokoll | Ein lokales Protokoll erfasst, dass eine Prüfung stattfand, mit Zeit und Ergebnisart. Es ist eine technische Einrichtung zur Überwachung, sobald es ausgewertet wird | Protokoll bleibt lokal; Auswertung nur anonymisiert und aggregiert; keine personenbezogene Zurechnung ohne Anlass (Verdachtsfall) |
| Standard-Rückhaltedauer | 90 Tage, 10.000 Einträge, per Firmenrichtlinie änderbar und sperrend | Kürzere Frist vereinbaren, zum Beispiel 14 bis 30 Tage, wenn kein Audit sie benötigt |
| SIEM-Weiterleitung | Nur bei bewusster Aktivierung durch die Verwaltung; sendet dieselben Metadaten an ein zentrales System des Arbeitgebers | Aktivierung nur mit Zustimmung des Betriebsrats; Aufbewahrung dort begrenzen; Zugriffe protokollieren |
| Sperrmodi | Der Arbeitgeber kann das Einfügen unveränderter Originaltexte verweigern (Fail-Closed) | Für die Einführung den beratenden Modus empfehlen; schärfere Modi erst nach Erfahrung |
| Fleet-Status | Ein gekürzter Gerätestatus (Version, Abgleichzeit) kann vom Verwaltungsprogramm gelesen werden | Keine Erweiterung des Inhalts über die dokumentierten Felder hinaus |

## Warum das Werkzeug auch im Interesse der Beschäftigten ist

Es schützt Beschäftigte davor, unabsichtlich zum Verursacher eines
Datenschutzvorfalls zu werden. Wer eine Platzhalterfassung nutzt, hat im
Streitfall ein Protokoll, das die Schutzhandlung belegt, ohne dass je ein
echter Datensatz gespeichert wurde. Der beratende Modus lässt die
Beschäftigte die Entscheidung über jeden Fund.

## Nachweise für die Betriebsvereinbarung

- Inhaltsfreiheit des Protokolls: `docs/security/audit-log.md`
- Datenschutzbeschreibung: `PRIVACY.md`
- Folgenabschätzung: `docs/security/dpia-draft.md`
- Review-Paket für die Datenschutzbeauftragten: `docs/security/dpo-review-package.md`
