<!-- doc-face: internal -->
# Executive Summary Privacy Guardrail Enterprise

## In Kürze

Privacy Guardrail Enterprise ist ein Schutzprogramm für Firmen. Es passt auf, wenn Mitarbeitende KI benutzen – im Browser, beim Programmieren, über eine zentrale Gateway-Zentrale oder beim Besuch von KI-Seiten. Es erkennt persönliche Daten und Firmengeheimnisse, ersetzt sie durch harmlose Platzhalter und versteckt sie so vor der KI. Die Firma kann eigene Regeln vorgeben und bekommt Berichte, die nur Zahlen enthalten – niemals die Inhalte. Alles läuft auf dem eigenen Computer. Die Produkte heißen: Browser-Erweiterung, MCP Server, VS Code Extension, AI Gateway Plugin und KI Blocker.

## Was ist Privacy Guardrail?

Privacy Guardrail ist ein Schutzprogramm für den Computer. Es passt auf, wenn jemand einen Text in eine KI wie ChatGPT einfügt. Es schaut vorher nach: Stehen dort persönliche Daten drin? Zum Beispiel ein Name, eine Adresse, eine Telefonnummer oder eine Kunden-Nummer?

Wenn ja, ersetzt es diese Werte durch harmlose Platzhalter wie `[PERSON_1]`. Die KI sieht dann nur den Platzhalter. Den echten Namen sieht sie nie.

Man kann es sich wie einen Sicherheitsmann am Eingang vorstellen: Er schaut in jede Tasche, bevor jemand in den KI-Raum geht, und tauscht alles Geheime gegen einen neutralen Umschlag aus.

## Wer hat Privacy Guardrail geschrieben?

Die ursprüngliche Chrome-Erweiterung wurde am **DFKI** (Deutsches Forschungszentrum für Künstliche Intelligenz) entwickelt – in der Abteilung „Data Science and its Applications“, mit Projektleitung von Prof. Dr. Sebastian Vollmer. Das steht im Impressum des Projekts.

## Warum ist es Open Source?

Open Source heißt: Der Programmcode liegt offen da. Jeder darf ihn lesen, prüfen, ändern und weitergeben.

Warum das gut ist:

- **Jeder kann nachschauen.** Wer wissen will, ob das Programm wirklich nichts ins Internet schickt, kann selbst im Code nachlesen, statt es nur zu glauben.
- **Andere können daraus lernen und es verbessern.** Forscher, Firmen und Entwickler dürfen eigene Ideen darauf aufbauen.
- **Firmen müssen nicht fragen.** Die Grundversion darf jeder kostenlos benutzen.

Der gemeinsame Kern ist offen. Die Zusatzteile für große Firmen – zum Beispiel Firmen-Regeln, Verwaltung und Prüfberichte – werden als Enterprise-Schicht separat angeboten.

## Die ursprüngliche Chrome-Erweiterung

**Was sie macht:** Man schreibt eine Nachricht in den KI-Chat und fügt sie ein. Bevor die Nachricht abgeschickt wird, prüft die Erweiterung den Text – direkt auf dem eigenen Computer.

- Sie findet persönliche Daten.
- Sie zeigt sie in einem kleinen Fenster an.
- Nach Bestätigung ersetzt sie sie durch Platzhalter.
- Wenn die KI antwortet, tauscht die Erweiterung die Platzhalter wieder in die echten Werte zurück.

**Beispiel:** „Schreibe eine Mail an Frau Müller unter 0171 1234567.“ Die KI bekommt: „Schreibe eine Mail an `[PERSON_1]` unter `[PHONE_1]`.“

**Der Vorteil:** Man kann KI benutzen, ohne echte Namen, Adressen oder Kundennummern an sie weiterzugeben. Die echten Daten bleiben dort, wo sie hingehören: auf dem eigenen Rechner.

## Privacy Guardrail Enterprise

Privacy Guardrail Enterprise ist dieselbe Idee für eine ganze Firma. Die Grundversion schützt Texte im Browser. Die Enterprise-Version bringt zusätzlich:

- **Company Secrets** – eigene Regeln für Firmengeheimnisse,
- **zentrale Verwaltung** – die Firma gibt Einstellungen vor, statt jede Person einzeln,
- **Prüfberichte** – man kann nachweisen, dass geschützt wurde, ohne Inhalte preiszugeben,
- **alle fünf Produkte** – Browser, MCP Server, VS Code, Gateway und KI Blocker.

Kurz gesagt: derselbe Schutz, aber mit Regeln, Aufsicht und Berichten für eine ganze Organisation.

## Das Herzstück: Company Secrets

Company Secrets heißt „Firmengeheimnisse“. Damit ist das geistige Eigentum einer Firma gemeint: alles, was eine Firma selbst erfunden, entwickelt oder aufgeschrieben hat und was nur ihr gehört.

Beispiele:

- der Code für ein neues Produkt,
- ein Rezept oder ein Bauplan,
- Kundenlisten und Vertragsnummern,
- interne Projektnamen und Ticket-Nummern.

Warum das wichtig ist: Mitarbeitende nutzen KI immer häufiger für ihre Arbeit – und kopieren dabei oft Dinge hinein, die die Firma nicht herausgeben darf. Ein einziges solches Kopieren kann eine wertvolle Idee verraten.

Company Secrets lässt die Firma **eigene Regeln** schreiben. Die Regeln sagen zum Beispiel: „Alles, was wie eine Vertragsnummer aussieht, wird versteckt.“ Diese Regeln werden sicher geprüft und signiert, damit niemand heimlich falsche Regeln einschleusen kann. Die Erweiterung versteckt dann auch firmeneigene Geheimnisse – nicht nur Namen und Adressen.

![So schützt Company Secrets ein Firmengeheimnis](executive-summary-company-secrets-flow.svg)

Kurz gesagt: Company Secrets schützt das, was eine Firma nur sich selbst anvertraut.

## Die Produktvarianten

![Privacy Guardrail Enterprise und seine Produktvarianten](executive-summary-produktfamilie.svg)

### 1. Die Browser-Erweiterung (die Grundversion)

Das ist die ursprüngliche Chrome-Erweiterung – inzwischen auch für Edge. Sie sitzt im Browser und schützt Texte, die man in KI-Chats einfügt.

**Vorteil:** Schutz direkt dort, wo die meisten Menschen KI benutzen – ohne dass sie etwas Neues lernen müssen.

### 2. Der MCP Server

Der MCP Server ist ein kleiner Helfer für Programmier-Werkzeuge, die KI benutzen – zum Beispiel Claude Code, Codex oder Cursor. Er bietet denselben Schutz wie die Browser-Erweiterung, aber für Programme statt für Webseiten. Er kann Texte prüfen, Dateien prüfen, Geheimes unkenntlich machen und Firmen-Regeln durchsetzen.

**Vorteil:** Auch wer mit KI programmiert, muss keine Kundennamen oder geheimen Code an die KI geben.

### 3. Die VS Code Extension

VS Code ist ein Programm, mit dem Entwickler Code schreiben. Die Erweiterung passt dort auf:

- Sie prüft Dateien beim Öffnen und beim Speichern.
- Sie markiert gefundene Geheimnisse direkt im Code.
- Sie bietet eine Ein-Klick-Korrektur an.
- Sie kann das Weitergeben von besonders heiklen Funden an ein KI-Werkzeug verhindern.
- Sie kann vor einem Commit (dem Abspeichern in der gemeinsamen Code-Sammlung) warnen.

**Vorteil:** Der Schutz ist genau an dem Ort, an dem der Code entsteht – nicht erst hinterher.

### 4. Das AI Gateway Plugin

Das Gateway ist eine Zentrale, durch die alle KI-Anfragen einer Firma laufen. Das Plugin prüft dort jeden Text, egal welches KI-Programm ihn schickt.

**Vorteil:** Eine einzige Schutzstelle für viele KI-Werkzeuge – statt jedes einzelne Programm absichern zu müssen.

### 5. KI Blocker

Der KI Blocker passt auf, wenn jemand eine KI-Webseite oder einen KI-Wrapper besucht. Ein Wrapper ist eine Seite, die eine KI verpackt und unter eigenem Namen anbietet. Der KI Blocker kann solche Seiten **blockieren** oder nur **warnen**. Er arbeitet mit einer gepflegten Liste von KI-Seiten, die regelmäßig erneuert wird. Firmen können selbst bestimmen, was erlaubt ist und was nicht.

**Vorteil:** Geheime Firmendaten landen gar nicht erst auf einer fremden KI-Seite – auch nicht, wenn dort niemand an das Einfügen von Text gedacht hat.

## Wer kann das nutzen – und warum?

Jede Firma, die mit KI arbeitet und dabei persönliche Daten oder eigene Geheimnisse schützen muss. Zum Beispiel:

- **KRITIS-Unternehmen:** Sie betreiben wichtige Anlagen, von denen viele Menschen abhängen – Strom, Wasser, Verkehr oder Gesundheit. Ein Datenabfluss kann hier den Betrieb gefährden.
- **Energieversorger:** Sie haben Pläne von Netzen und Kraftwerken und viele sensible Kundendaten.
- **Öffentliche Verwaltung:** Behörden bearbeiten Anträge mit persönlichen Daten – die dürfen nicht in einer fremden KI landen.
- **Banken und Versicherungen:** Sie haben viele Kundendaten und strenge Regeln.
- **Krankenhäuser und Arztpraxen:** Patientendaten dürfen niemals bei einer fremden KI landen.
- **Anwaltskanzleien:** Mandantengeheimnisse sind besonders schützenswert.
- **Personalabteilungen:** Bewerberdaten und Verträge sind heikel.
- **Fabriken und Entwicklungsabteilungen:** Baupläne, Rezepte und neuer Code sind geistiges Eigentum.
- **Softwarefirmen:** Ihr Code ist ihr wertvollster Besitz.
- **Forschungsinstitute und Hochschulen:** Sie forschen mit vertraulichen Daten.
- **Jede Firma mit Geheimnissen:** Wer eine Idee hat, möchte nicht, dass sie durch eine KI-Zwischenablage verloren geht.

**Der gemeinsame Vorteil:** Mitarbeitende dürfen KI benutzen – schneller und ohne Angst vor einem versehentlichen Datenabfluss. Die Firma behält ihre Daten und ihr Wissen bei sich.

## Warum Offline wichtig ist

Die Erweiterung erkennt persönliche Daten **auf dem eigenen Computer**. Die Texte werden nicht an einen Server der Erweiterung geschickt. Es gibt kein Firmen-Backend, das mitliest. Auch der Prüfbericht bleibt lokal und enthält nur Angaben darüber, *dass* etwas geprüft wurde – nicht, *was* in den Texten stand.

Das ist der große Unterschied zu vielen anderen Programmen: Die Daten gehen nicht von A nach B, wo jemand sie sammeln könnte.

Deshalb gibt es auch keine Datenschutz-Probleme mit **Gewerkschaften oder Betriebsräten**: Es fließt kein Mitarbeitertext zu einem Dritten, den man erst genehmigen oder kontrollieren müsste. Und bei einer **Überprüfung** kann jeder den offenen Code lesen und selbst nachsehen, dass nichts heimlich weitergegeben wird. Es gibt nichts zu verstecken – und das ist der Punkt.

## Zusammengefasst

- Privacy Guardrail schützt Texte, bevor sie eine KI erreichen.
- Company Secrets schützt zusätzlich das geistige Eigentum einer Firma.
- Es gibt fünf Wege: Browser, MCP Server, VS Code, Gateway und KI Blocker.
- Alles läuft lokal – die Daten bleiben auf dem eigenen Rechner.
- Open Source heißt: Jeder kann nachprüfen, dass es wirklich so ist.
