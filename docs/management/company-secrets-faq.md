<!-- doc-face: external -->
# Company Secrets: FAQ für Partner, Reseller und Kunden

Kurze Antworten auf die Fragen, die in Workshops und bei der Integration
wiederkehren. Die verlinkten Dokumente enthalten die Details.

## Chrome Web Store

### Braucht Company Secrets neue Chrome-Berechtigungen?

Nein. Ein Company-Secrets-Pack ist eine Datendatei. Die Extension liest Regeln
über den bereits vorhandenen Managed-Storage- oder Native-Messaging-Pfad; ein
Pack fügt keine Chrome-Berechtigung hinzu.

### Ist das Starter-Pack im Consumer-Build aktiv?

Nein. Der Consumer-Install bundelt und aktiviert das Pack nicht. Die Regeln
kommen aus dem Managed Install: Der Native Host liest das installierte Pack
unter `%ProgramData%\PrivacyGuardrail\` und seine Signatur.

### Warum sind False Positives ein Bewertungsthema?

Regeln sind Muster, keine semantische Klassifikation. Ein breites Muster trifft
auch Testdaten, Dokumentation oder harmlose Nummern. Jeder zusätzliche Treffer
kostet Review-Zeit und senkt die Akzeptanz; im Store schlägt sich das in
Bewertungen nieder. Gegenmittel: enge Muster, Kontextwörter, gepflegte
Allowlists und die Rule-Test-Konsole vor dem Rollout.

## Microsoft-Umgebungen

### Wie kommt die Policy über Intune auf die Geräte?

Chrome Managed Storage liegt unter
`HKLM\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\gpjhocajjbfabmaamiabdnnmckfapbkl`.
Das ist **keine ADMX-Policy**. Intune schreibt die Werte über ein Platform
Script oder einen Custom-OMA-URI. Danach in `chrome://policy` neu laden.

Für den Host und die Extension sind zwei Intune-Einträge nötig: der Win32-App-
Eintrag für den Native Messaging Host und die Force-Install-Policy für die
Extension.

### Ist Edge unterstützt?

Offiziell unterstützt ist Chrome Desktop Stable. Edge und andere
Chromium-Browser sind Best Effort; die Enterprise-Policy-Pfade und die
Native-Messaging-Registrierung müssen auf dem Zielsystem geprüft werden.

### Was ist mit Microsoft 365 Copilot?

Copilot ist kein gebündelter Host. Er muss als zusätzlicher Managed Host in die
Policy aufgenommen werden (`customSites`), und der Administrator muss den Origin
einmal in den Options freigeben. Ohne diese Freigabe wird dort nicht geprüft.

## Abgrenzung zu Purview

### Ersetzt Company Secrets Microsoft Purview?

Nein. Purview ist eine DLP- und Compliance-Suite für Microsoft-365- und
Cloud-Daten. Privacy Guardrail prüft Pastes lokal im Browser, bevor sie in einen
KI-Chat gehen. Das sind unterschiedliche Ebenen.

Es gibt in diesem Repository keine Purview-Integration und keinen
Datenaustausch mit Purview. Die Produkte können nebeneinander laufen, ersetzen
sich aber nicht.

### Ist das Produkt mit Purview oder einem Framework zertifiziert?

Nein. Es gibt keine Zertifizierung und keine Konformitätsaussage. Die
[Claim-Matrix](../status/claim-matrix.md) dokumentiert, welche Aussage
durch Code oder Test belegt ist.

## 10 oder 20 Konzepte?

### Was ist der Unterschied zwischen core10 und extended20?

`companySecrets.baseline` wählt den generischen Grundregelsatz:

| Wert | Inhalt | Trade-off |
|---|---|---|
| `none` | Kein generischer Satz | Nur eigene Regeln; kein Basisschutz |
| `core10` | Zehn generische Konzepte (Standard) | Geringe Review-Last, breiter Start |
| `extended20` | 20 Konzepte | Mehr Abdeckung, mehr False Positives |

Die Regelsätze liegen unter `examples/company-secrets/` als
`concepts-core10.rules.json` und `concepts-extended20.rules.json`.

### Wann welcher Satz?

- `core10`: Standard für die meisten Kunden.
- `extended20`: nur wenn die zusätzlichen Konzepte nachweislich vorkommen und
  das Team die zusätzliche Review-Last akzeptiert.
- `none`: nur wenn der Kunde ausschließlich eigene Regeln will und das
  schriftlich entscheidet.
- Eigene Regeln: immer für tenant-spezifische Codes und Geheimnisse; sie werden
  signiert ausgeliefert.

## Datenverarbeitung

### Verlassen Daten den Browser?

Nein, nicht für Erkennung, Ersetzung, Vault oder Audit. Die Extension sendet
keine Prompts, Antworten, erkannten Entitäten, Vault-Daten oder Audit-Events an
DFKI. Alles läuft lokal im Browser.

Der Native Messaging Host kommuniziert lokal über IPC. Der einzige optionale
regelbezogene Netzwerkverkehr ist der HTTPS-Abruf, wenn der Administrator
`companySecrets.rulesUrl` und `rulesSignatureUrl` konfiguriert; dabei sieht der
Endpunkt die anfragende IP und übliche HTTP-Metadaten. Es gibt keine Telemetrie.

### Was wird lokal gespeichert?

- Einstellungen und Policy-Werte im Browser-Speicher,
- Regeln im Cache und im Native Host unter `%ProgramData%\PrivacyGuardrail\`,
- optional der Identity Vault (verschlüsselt),
- ein metadata-only Audit-Log mit konfigurierbarer Aufbewahrung.

Details stehen in [PRIVACY.md](../../PRIVACY.md) und im
[Audit-Log](../security/audit-log.md).

## Was das Produkt nicht kann

- **Kein DLP-Ersatz:** kein Netzwerk-Sensor, kein CASB, kein Proxy, kein
  Ersatz für Purview.
- **Kein Tippen-Schutz:** Tippen, IME und Drag-and-drop werden nicht
  abgefangen; geprüft werden Paste-Ereignisse.
- **Keine Datei-Prüfung:** kein Upload-, Drop-, `.xlsx`-, `.docx`- oder
  PDF-Parsing.
- **Kein Incident-Reporter:** das Audit-Log ist lokal und wird manuell
  exportiert.
- **Keine Zertifizierung und keine Rechtsberatung:** das Produkt unterstützt
  Compliance-Arbeit, bescheinigt sie aber nicht.
- **Keine Vollständigkeitsgarantie:** Erkennung kann Geheimnisse übersehen oder
  falsch klassifizieren; die letzte Prüfung bleibt beim Menschen.
- **Keine Mehversions-Historie:** Rollback nutzt das letzte bekannte gute Bundle
  oder das vorherige Pack.

## Betrieb

### Was tun bei einem kaputten Regel-Rollout?

1. `killSwitch: true` über die Managed Policy setzen.
2. Das vorherige Pack mit `install-pack.ps1` ausrollen.
3. Pack-Karte und Fleet-Status prüfen.
4. Kill Switch nach dem Incident entfernen.

Details: [Kill Switch](../security/kill-switch.md) und
[Pack-Deployment](../release/company-secrets-deployment.md).
