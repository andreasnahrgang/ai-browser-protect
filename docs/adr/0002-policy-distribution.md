<!-- doc-face: evidence -->
# Policy-Verteilung: Managed Storage für Einstellungen, signierte Bundles für Regeln, HTTPS optional

- **Status:** Angenommen — 2026-11-26
- **Angenommen mit:** Managed Storage für Einstellungen plus signierte NMH-Bundles für Firmenregeln; HTTPS-Auslieferung bleibt standardmäßig aus und braucht ein explizites Tenant-Flag und eine DPIA. Deployment nutzt den Namespace 3rdparty.extensions.<id>.
- **Datum:** 2026-11-26
- **Feature:** A1, A5, B4, B7
- **Ersetzt:** keines

## Kontext

Enterprise-Administratoren müssen Einstellungen (aktiviert, Sensitivität, Enforcement-Modus, erlaubte
Seiten) und Firmen-Detektionsregeln (Regex-Patterns, Entity-Typen, Ersetzungen) an jede installierte
Extension ohne Nutzerinteraktion pushen können.

Drei Kanäle sind technisch verfügbar:

1. **Chrome Managed Storage** (`chrome.storage.managed`) — read-only Policy, geliefert vom MDM
   (Intune, GPO, Jamf). Gut für Skalare und kleine Objekte. Chrome validiert sie gegen
   `storage.managed_schema`. Nicht für große oder häufig wechselnde Regel-Sets gedacht.
2. **Native Messaging Host (NMH)** — ein lokaler Prozess liest eine Datei aus einem geschützten Verzeichnis
   (`%ProgramData%\PrivacyGuardrail\`) und gibt sie über stdio zurück. Funktioniert offline, unterstützt große
   Payloads und kann Signaturen verifizieren, bevor die Extension die Daten sieht.
3. **Signiertes HTTPS-Bundle** — die Extension holt ein signiertes JSON-Bundle von einem Tenant-Endpoint.

Das Kernversprechen des öffentlichen Produkts ist, dass Nutzerinhalte nie die Maschine verlassen. Ein periodischer HTTPS-
Fetch würde keine Inhalte senden, aber Existenz, Version und Timing der Installation an einen
Server melden.

## Entscheidung (vorgeschlagen)

- **Einstellungen** werden nur über Chrome Managed Storage ausgeliefert. Kein Netzwerk, keine NMH-Abhängigkeit für
  skalare Policy.
- **Firmenregeln** werden standardmäßig als signiertes Bundle über den NMH ausgeliefert. Der NMH validiert
  Signatur, Schema, Größe und Version, bevor er das Bundle zurückgibt.
- **HTTPS-Auslieferung ist optional und standardmäßig aus.** Sie kann pro Tenant für Flotten ohne
  NMH aktiviert werden, muss aber ein separates, explizites Policy-Flag sein und muss sich in der Privacy
  Boundary und der DPIA widerspiegeln.
- Jeder Kanal erzeugt dasselbe validierte `RuleBundle`-Objekt; der Loader interessiert sich nicht dafür, woher es
  kam.

## Abgewogene Optionen

**Nur Managed Storage.** Abgelehnt: Regel-Sets können praktische Policy-Größen überschreiten, und MDM-Policy-
Updates sind grob. Es gibt außerdem keine vom MDM unabhängige Signaturverifikation.

**Nur NMH.** Abgelehnt: erfordert eine native Komponente auf jeder Plattform, was browser-only
Piloten und macOS-/Linux-Rollouts blockiert.

**Nur HTTPS.** Abgelehnt als Default: bricht die Offline- und „Kein Netzwerk“-Garantien, fügt einen Server
hinzu, der betrieben und auditiert werden muss, und macht Air-Gap-Deployments unmöglich.

## Konsequenzen

- Die Extension braucht sowohl `nativeMessaging` als auch ein Managed Schema und muss sauber degradieren, wenn
  eines fehlt.
- Regel-Bundles brauchen eine Version, Signatur, Key-ID, Ablauf und Rollback-Zähler.
- Die Datenschutz-Dokumentation muss den optionalen HTTPS-Kanal explizit beschreiben, inklusive dessen, welche
  Metadaten übertragen werden.
- Air-Gap-Kunden können den NMH-Dateikanal ohne jeden Netzwerkzugriff nutzen.
