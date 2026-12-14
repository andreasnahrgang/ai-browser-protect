<!-- doc-face: evidence -->
# Konversations-Scope wird aus Evidenz abgeleitet, nicht aus URLs

## Kontext

Jede unterstützte Chat-Seite erzeugt beim ersten Senden eine Konversation und schreibt die URL an
Ort und Stelle um. Ersetzungs-Tokens, die während des Verfassens aufgezeichnet werden, werden unter der URL abgelegt, die gerade verlassen wird,
also muss etwas entscheiden, ob sie mit der Konversation wandern.

Diese Entscheidung wurde früher durch Abgleich der Konversations-Route jedes Vendors getroffen. Sie verrottete zweimal in
zwei Releases — zuletzt, als der Web-Mobile-Build von ChatGPT Konversationen unter `/uc/<id>` routete,
während der Adapter auf `/c/` prüfte. Jeder Fehler dieser Art ist still: kein Fehler, kein fehlschlagender
Test, kein Log. Die Extension hört einfach auf, die Ersetzungen des Nutzers mitten in der Konversation aufzulösen, und
ein Fix erreicht Nutzer erst nach der Dauer eines Chrome-Web-Store-Reviews.

Zwei Fakten rahmten das Problem neu:

- **Der Identity Vault macht jedes Token bereits eindeutig.** Seine Zähler sind global und
  monoton, daher benennt `[PERSON_7]` pro Profil für immer eine Identität. Konversationsaufzeichnungen waren
  nicht nötig, um Identitäten zu unterscheiden.
- **Die eigentliche Aufgabe des Scopes ist Toleranz.** Das Platzhalter-Matching ist bewusst locker, damit ein Modell,
  das `person 7` statt `[PERSON_7]` zurückgibt, trotzdem auflöst — was auch bedeutet, dass `location 1`
  in gewöhnlicher Prosa gegen ein unbegrenztes Kandidaten-Set auflösen würde. Das Eingrenzen der Kandidaten ist
  der Zweck des Scopes, und das ist sein einziger Zweck.

## Entscheidung

Der Konversations-Scope wird nicht mehr zur Navigationszeit entschieden.

1. Ein Ersetzungs-Token wird unter einer URL abgelegt, wenn es **im Transcript dieser Seite gerendert beobachtet wird**,
   und dorthin von egal wo dieser Tab es zuletzt abgelegt hat verschoben. Das Ablegen ist kontinuierlich
   und idempotent; es gibt keinen Klassifizierer und kein Routenwissen irgendwo in der Extension.
2. Ein **unverändertes, vault-bekanntes Token löst ganz ohne Scope auf**. Nur verstümmelte Tokens brauchen
   die Konversationsaufzeichnung.
3. Eine Konversationsaufzeichnung hält **nur Tokens**. Originale liegen im Identity Vault, daher leitet eine gegen
   die falsche Konversation abgelegte Aufzeichnung den Scope fehl, legt aber nichts offen.

Site-Adapter werden durchgehend von Gates zu Hinweisen degradiert: Sie wählen zwischen Kandidaten, entscheiden
aber nie, ob die Extension handelt. Ein verrotteter Selektor kostet Präzision, nicht Schutz.

## Abgewogene Optionen

**Routen weiter matchen, bestätigende Signale ergänzen** (z. B. ChatGPTs `section[data-conversation-id]`).
Abgelehnt: mehr Vendor-Kuriositäten, und jedes zusätzliche Signal ist ein weiteres Ding, das still verrottet.

**Bei Ambiguität fail-closed**, das zu ersetzende Verhalten: wenn Kontinuität nicht bewiesen werden kann,
die Mappings verwerfen, statt zu riskieren, sie in der falschen Konversation aufzulösen. Abgelehnt, sobald der
Vault Tokens global eindeutig machte — das Risiko, gegen das es Versicherung war, existiert nur für
synthetische Ersetzungen und für Profile mit abgeschaltetem Cross-Session-Memory, während die Prämie
bei jeder Navigation von jedem Nutzer gezahlt wurde.

**Remote-aktualisierbare Selektoren**, periodisch geholt, damit Vendor-Brüche ohne
Store-Release behoben werden können. Abgelehnt: Der Fall dieser Extension ruht darauf, dass nichts die Maschine verlässt. Ein periodischer
Fetch würde Existenz, Version und Timing jeder Installation melden und Geschwindigkeit für ein Ereignis kaufen, das
der Rest dieses Designs bereits selten und überlebbar macht.

**Nutzer-editierbare Selektoren** in den Advanced Settings — der Same-Day-Fix ohne den Netzwerkaufruf.
Verschoben, nicht abgelehnt; eine erneute Prüfung wert, falls Vendor-Brüche wiederkehren.

## Konsequenzen

- Das schlechteste Ergebnis einer Vendor-Änderung fällt von *gar keinem Reveal* auf *verstümmelte Tokens
  lösen nicht auf*. Vollständiger Bruch wird über URL-Handling nicht mehr erreichbar.
- Konversationsaufzeichnungen tragen keine Klartext-Personendaten mehr. Wo diese Werte aufbewahrt werden, ist
  jetzt eine einzige Frage zum Vault, an einer Stelle in der Datenschutzrichtlinie beantwortbar.
- Vor dieser Änderung geschriebene Aufzeichnungen behalten ihre `token -> original`-Form und lösen weiter auf. Es
  läuft keine Migration, und nichts wird gelöscht.
- Adapter-Verrottung wird für uns unsichtbar und für Nutzer harmlos, da die Fallbacks still
  gelingen. Eine stille Degraded-Mode-Zeile im Popup ist das einzige Feld-Signal, und echte DOM-
  Snapshot-Fixtures pro Seite sind der erwartete Weg, damit ein Release Verrottung vor dem Ausliefern erkennt.
- Ablegen schreibt häufiger als eine einzelne Migration, begrenzt dadurch, dass es nur läuft, wenn sich das
  Token-Set des Transcripts ändert.
