<!-- doc-face: evidence -->
# Least Privilege des Native Host

Der Native-Messaging-Host liest Firmenregeln und wrappt optional den Vault-
Schlüssel mit dem OS-Keystore. Er ist kein Windows-Dienst: Chrome, Edge oder
Chromium startet ihn pro Browser-Profil, unter dem Token des angemeldeten Nutzers und mit
mittlerer Integrität. Der Host fordert nie Elevation an und öffnet Netzwerkverbindungen ausschließlich für die opt-in SIEM-Weiterleitung (mTLS oder Bearer, ADR 0021).

Diese Seite beschreibt, was der Installer tut, damit das so bleibt, und was
explizit außerhalb des Geltungsbereichs liegt.

## ACL des Installationsverzeichnisses

`install.ps1` benötigt Elevation nur für den Installationsschritt. Es entfernt die ACL-
Vererbung auf `%ProgramData%\PrivacyGuardrail` und setzt explizite,
sprachunabhängige SIDs:

| Principal | Zugriff auf das Verzeichnis |
|---|---|
| `Administrators` (`S-1-5-32-544`) | Vollzugriff |
| `SYSTEM` (`S-1-5-18`) | Vollzugriff |
| `Users` (`S-1-5-32-545`) | Lesen und Ausführen, auf Dateien vererbt |

Das Ergebnis: Jeder Nutzer kann den Host starten, aber nur Administratoren oder SYSTEM können
das Executable, das Manifest oder die Regeln ersetzen. Ein lokaler Nutzer kann kein
manipuliertes Binary oder keine Regeldatei in das Verzeichnis legen.

Das Manifest wird mit der echten Extension-ID erzeugt, sodass eine andere Extension
sich nicht verbinden kann, selbst wenn sie den Host-Namen errät. Der Executable-Pfad ist
absolut und im Manifest gequotet; es gibt keinen ungequoteten Pfad zum Hijacken.

## Optionales Rules-Service-Konto

Einige Deployments veröffentlichen Regeln aus Automatisierung statt aus Intune. Für
diese gewährt `-RulesServiceAccount` einer dedizierten Identität das Minimum, das zum
Veröffentlichen nötig ist:

```powershell
./install.ps1 -ExtensionId <id> `
  -RulesServiceAccount "CONTOSO\svc-pg-rules"
```

- Lesen und Ausführen auf dem Installationsverzeichnis (Durchqueren und Lesen von Manifest und
  Executable).
- Ändern nur auf `company-secrets.json` und `company-secrets.json.sig`.
- Kein Schreibzugriff auf das Executable, das Manifest oder das Verzeichnis selbst, sodass
  das Konto kein neues Binary platzieren oder das Manifest ersetzen kann.

Das Konto wird zu einer SID aufgelöst, bevor eine Datei berührt wird. Breite Principals
werden abgelehnt: `Everyone`, `Interactive`, `Authenticated Users`, `Users`,
`Guests`, `Administrators` und `SYSTEM`. Ein unbekanntes Konto lässt die
Installation ebenfalls fehlschlagen. `LOCAL SERVICE` und `NETWORK SERVICE` werden akzeptiert, weil sie
auf jeder Windows-Installation existieren und für Integrationstests nützlich sind.

Ohne `-RulesServiceAccount` können nur Administratoren und SYSTEM Regeln schreiben,
was der richtige Default für Intune-verwaltete Deployments ist (Intune läuft als
SYSTEM). Der Installer zeichnet das gewählte Konto in
`HKLM:\SOFTWARE\Policies\PrivacyGuardrail\RulesServiceAccount` für das Auditing auf.

## Was das Konto nicht kann

Ein Regel-Publisher kann die Erkennungsergebnisse für den Tenant ändern. Das ist der
Sinn der Rolle, und deshalb sind die Regeln signiert: ein Produktions-Build mit
eingebettetem Ed25519-Public-Key lehnt unsignierte oder manipulierte Regeln-Dateien ab, selbst wenn
der Datei-Write gelingt. ACL und Signatur sind unabhängige Kontrollen.

## SIEM-Weiterleitung: Netzwerk und Custody

Netzwerk-Egress gibt es nur für die opt-in SIEM-Weiterleitung (ADR 0021), und nur
host-seitig: Die Extension öffnet für Audit-Daten nie eine Verbindung, sie übergibt
metadata-only Batches über den lokalen Native-Messaging-Kanal. Der Host sendet
ausschließlich ausgehend per HTTPS an den per Policy aktivierten Kunden-Endpoint;
er lauscht auf keinem Port. Ist die Weiterleitung aus oder schlägt TLS fehl, bleibt
das lokale Audit unberührt und die Events bleiben gespoolt.

Zertifikat, Private Key, CA-Bundle und der host-lokale Endpoint/Token liegen unter
`%ProgramData%\PrivacyGuardrail` und erben **nicht** die `Users: RX`-Regel aus dem
Installationsverzeichnis. `install.ps1` entfernt die Vererbung und setzt:

| Pfad | ACL | Inhalt |
|---|---|---|
| `pki\` | `Administrators`/`SYSTEM` Vollzugriff, kein `Users`-Eintrag | Client-Zertifikat (`client.crt`), Private Key (`client.key`), gepinnte CA (`ca.pem`) |
| `siem-host.json` | `Administrators`/`SYSTEM`, Lesegrant für die Host-Identität nötig (E2) | Endpoint, Bearer-Token, relative Pfade nach `pki\` |

- Die Extension sieht weder Token noch Pfade noch Key-Material. `GET_SIEM_STATUS`
  liefert nur Metadaten, `VALIDATE_SIEM_CONFIG` nur Fehlerklassen.
- Der Host läuft unter dem Nutzer-Token. Die Datei-ACL schützt gegen andere lokale
  Nutzer, nicht gegen den Aufrufer selbst; HSM/TPM oder der Windows Certificate
  Store sind ein eigenes Paket (E1).
- Ein abgelaufenes Zertifikat ist ein terminaler Fehler mit gespoolten Events, kein
  stiller Bearer-Fallback. Ab 30 Tagen Restlaufzeit erscheint eine Rotationswarnung;
  Cert und Key werden bei laufendem Host ersetzt.
- Pilot-Ablauf, Abnahmekriterien und Rollback: [SIEM-Pilot](siem-pilot.md); die
  Begründung steht in ADR 0021.

## Verifikation

`test-install.ps1` läuft auf `windows-latest` im Company-Secrets-Workflow als
Administrator. Es installiert mit `NT AUTHORITY\LOCAL SERVICE` und prüft dann mit
`Get-Acl`, dass:

- Users keinen Schreibzugriff auf das Installationsverzeichnis oder das Executable haben.
- Das Service-Konto Lesen/Ausführen auf dem Verzeichnis und dort keine Schreibrechte
  hat.
- Das Service-Konto Änderungsrechte auf der Regeln-Datei hat.
- `pki\` und `siem-host.json` keinen `Users`-Eintrag haben und eine Neuinstallation
  eine vorhandene SIEM-Konfiguration nicht überschreibt.
- Eine zweite Installation mit demselben Konto idempotent ist.
- `-RulesServiceAccount "Users"` abgelehnt wird.
- Uninstall das Verzeichnis und die Registry-Einträge entfernt.

## Außerhalb des Geltungsbereichs

- Ein kompromittiertes Browser-Profil führt den Host mit den Rechten des Nutzers aus. Der Host
  versucht nicht, sich gegen seinen eigenen Aufrufer zu verteidigen.
- Der Host läuft nicht als Dienst, daher gibt es kein Service-Konto für den
  Host-Prozess selbst. Eines zu erstellen würde Privilegien hinzufügen, nicht entfernen.
- ProgramData ist maschinenweit. Per-User-Regeldateien werden nicht unterstützt.
