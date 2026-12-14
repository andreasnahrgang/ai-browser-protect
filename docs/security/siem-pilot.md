<!-- doc-face: evidence -->
# SIEM-Pilot: mTLS-Weiterleitung für Banken und Behörden

| Feld | Wert |
|---|---|
| Status | Pilot-Runbook, abgestimmt auf ADR 0021 (angenommen, CTO-Freigabe W8); keine Zertifizierungs- oder Compliance-Aussage |
| Datum | 2026-12-14 |
| Bezug | ADR 0021 (angenommen 2026-12-14, CTO-Freigabe W8), [ADR 0007](../adr/0007-audit-telemetry.md), [Least Privilege](least-privilege.md), [Audit-Log](audit-log.md), [DPIA-Entwurf](dpia-draft.md) |
| Geltungsbereich | Enterprise-Build, Native Messaging Host (Windows), opt-in, metadata-only Audit-Events |

Dieses Runbook führt einen Piloten der host-seitigen SIEM-Weiterleitung mit
Client-Zertifikat durch. Es beschreibt Rollen, Voraussetzungen, Ablauf, Abnahmekriterien,
Rollback, Evidenz und offene Punkte. Der Pilot ersetzt weder den DPIA-Nachtrag des
Tenants noch eine Rechtsprüfung; er sammelt Evidenz für beides.

## 1. Rollen

| Rolle | Wer | Verantwortung | Entscheidet |
|---|---|---|---|
| Kunde | Kunden-IT/Platform-Team | Kunden-PKI, SIEM-Endpoint, SIEM-seitige Client-Cert-Prüfung, Tenant-DPIA-Nachtrag | Endpoint, Retention, CA-Vertrauen (E7) |
| DPO | Kunde, ggf. mit DFKI-Review | Prüft Events, Spool, statusbezogene Metadaten und die Grenzen aus §7 | Freigabe des Piloten im Tenant |
| Betrieb | Administrator der Pilotmaschinen | Installer, ACLs, Lese-Identität (E2), Rotation (E5), Kill-Switch, Rollback | Ausrollen und Stoppen des Piloten |
| Entwicklung | DFKI Engineering | Host, Tests, Fehlerklassen, Status-/Validierungsverhalten; kein Zugriff auf Kunden-Schlüssel | Technische Abnahme der Kriterien aus §4 |

Der Pilot ist nur vollständig, wenn alle vier Rollen ihre Zeile in §8 (Evidenz)
abgezeichnet haben.

## 2. Voraussetzungen (Abhakliste)

### Kunden-PKI

- [ ] Kunden-CA (Trust Anchor) als PEM vorhanden; die CA ist dem Betrieb namentlich
      bekannt und für den Piloten freigegeben.
- [ ] SIEM-Endpoint hat ein TLS-Serverzertifikat, dessen SAN zum Endpoint-Host passt.
- [ ] Client-Zertifikat für den Host mit EKU `clientAuth`, zugehöriger Private Key und
      CA-Bundle als PEM liegen vor.
- [ ] Der SIEM-Endpoint verlangt Client-Zertifikate dieser CA und lehnt unbekannte
      Clients ab (im SIEM-Log nachweisbar).
- [ ] Ausstellungs- und Widerrufsverfahren sind benannt; für die Rotation werden altes
      und neues Zertifikat überlappend gültig gehalten (E5).
- [ ] Der Private Key verlässt die Kunden-PKI nicht in Richtung Browser, Extension,
      `chrome.storage`, Status-API oder Support-Ticket.

### Host-lokale Konfiguration

- [ ] Host installiert (`install.ps1` oder MSI) mit `%ProgramData%\PrivacyGuardrail`,
      `pki\` und `siem-host.json`. Der Installer legt beides nur an, wenn es fehlt, und
      überschreibt eine vorhandene SIEM-Konfiguration nicht.
- [ ] `siem-host.json` enthält Endpoint und TLS-Pfade; `authToken` bleibt im
      mTLS-Pilot leer. Relative Pfade werden gegen das Verzeichnis der Datei aufgelöst:

```json
{
  "endpoint": "https://siem.example.customer/ingest",
  "certFile": "pki\\client.crt",
  "keyFile": "pki\\client.key",
  "caFile": "pki\\ca.pem"
}
```

- [ ] `endpoint` ist absolut und `https`; `authMode` steht **nicht** in dieser Datei,
      sondern kommt aus der Managed Policy (`bearer` oder `mtls`). Unbekannte Felder
      lehnt der Host ab.
- [ ] Zertifikat, Key und CA liegen unter `pki\` mit Modus `0600` (Windows: ACL statt
      Modus, siehe nächster Block).

### ACL und Lese-Identität (E2)

- [ ] `pki\` und `siem-host.json` haben eine ACL aus Administrators/SYSTEM ohne
      `Users`- und ohne `Everyone`-Eintrag; keine Vererbung aus `%ProgramData%`.
- [ ] Der Host läuft unter dem Nutzer-Token. Die Identität, die Cert/Key/CA und die
      Config lesen darf, ist die offene Entscheidung E2: im Pilot eine dedizierte,
      dokumentierte Identität oder Gruppe, nie `Users`, nie `Everyone`.
- [ ] Prüfung dokumentiert: `icacls "%ProgramData%\PrivacyGuardrail\pki"` und
      `icacls "%ProgramData%\PrivacyGuardrail\siem-host.json"` zeigen keinen
      `Users`-Eintrag; ein Start als Testnutzer ohne Grant schlägt mit `cert_missing`
      fehl, ein Start als Pilotnutzer liest die Dateien.
- [ ] Der Installer hat ein altes maschinenweites `siem-spool.jsonl` unter dem
      Installationsverzeichnis per ACL geschlossen und gemeldet.

### Spool-Pfad pro Nutzer

- [ ] Der Spool liegt pro Nutzer im nicht-roamenden Cache-Verzeichnis
      (`%LOCALAPPDATA%\PrivacyGuardrail\siem\spool.jsonl`), daneben die Zustandsdateien
      für den nächsten Versuch und den Drop-Zähler.
- [ ] Das Verzeichnis trägt eine ACL aus Besitzer, SYSTEM und Administratoren ohne
      `Users`-Eintrag; auf POSIX gilt `0700` für das Verzeichnis, `0600` für die Datei.
- [ ] Der Spool ist auf 10.000 Einträge begrenzt; Drops werden persistent gezählt.
- [ ] Die Erwartung ist dokumentiert: Der Spool ist **nicht verschlüsselt** (§7).

### SIEM-Endpoint mit mTLS

- [ ] Endpoint-URL, Tenant und Retention sind schriftlich benannt; der Endpoint
      akzeptiert nur Events des Piloten-Tenants.
- [ ] Der Endpoint antwortet auf einen Batch mit HTTP 2xx und quittiert den Eingang im
      SIEM-Log mit Client-Zertifikats-CN und Event-Zählung.
- [ ] `Retry-After` wird vom Endpoint gesetzt, wenn er drosselt (HTTP 429).
- [ ] Ein Fehlerfall ist geplant und reversibel: Endpoint stoppen oder eine falsche CA
      pinnen lässt sich innerhalb von Minuten zurücknehmen.

### Extension und Policy

- [ ] Enterprise-Build mit Managed Policy; der öffentliche Store-Build enthält keine
      SIEM-Weiterleitung.
- [ ] `siem.enabled = true` und `siem.authMode = "mtls"` per Managed Policy. Über die
      Leitung gehen nur diese beiden Felder.
- [ ] Kill-Switch ist bekannt und getestet: Deaktivieren stoppt jeden Versand,
      lokales Auditieren bleibt aktiv.

## 3. Ablauf (12 Schritte)

Schritte 5, 6 und 9 löst die Statuskarte der Extension oder ein Testharness aus. Alle
Antworten kommen redigiert ins Pilot-Protokoll (§8).

| # | Schritt | Prüfung / Erwartung | Nachweis |
|---|---|---|---|
| 1 | Host installieren; `%ProgramData%\PrivacyGuardrail`, `pki\` und `%LOCALAPPDATA%\PrivacyGuardrail\siem\` prüfen | Alle Pfade existieren; ACL ohne `Users`; Spool-Datei vorhanden oder noch leer | `icacls`-Ausgabe, Verzeichnislisting |
| 2 | Client-Cert, Key und CA nach `pki\`, `siem-host.json` schreiben | Dateien lesbar für den Host, nicht für `Users`; `endpoint` absolut und `https`; unbekannte Felder werden abgelehnt | `icacls`, `VALIDATE_SIEM_CONFIG` |
| 3 | Lesegrant für die Pilot-Identität setzen (E2) | Host liest Cert/Key/CA und Config; ein fremder Testnutzer nicht | `icacls`, Gegenprobe mit Testnutzer |
| 4 | Managed Policy `siem.enabled=true`, `siem.authMode="mtls"` ausrollen | Extension zeigt Weiterleitung aktiv; Wire-Block enthält nur `enabled`/`authMode` | Policy-Export, Extension-Statuskarte |
| 5 | `GET_SIEM_STATUS` anfordern | `authMode=mtls`, `certPresent=true`, `certSubject`/`certNotAfter` plausibel, `certDaysLeft>30`, `rotationWarning=false`, `endpointHost` korrekt, sonst kein Feld | redigierter Status-JSON |
| 6 | `VALIDATE_SIEM_CONFIG` anfordern | `valid=true`; `errors` leer; `warnings` höchstens `["cert_expiring"]`; nur bekannte Klassen | redigierter Validierungs-JSON |
| 7 | Test-Event erzeugen, das `AUDIT_BATCH` auslöst | Extension erhält Ack; Event wird gespoolt und gesendet; kein Prompt-Text im Batch | Audit-Export, Host-Logzeile mit Dauer |
| 8 | Empfang im SIEM prüfen | Event dem Client-Cert-CN zugeordnet, metadata-only Schema, keine Prompts/Originalwerte | SIEM-Screenshot/-Export |
| 9 | Status erneut lesen | `spoolEntries=0`, `lastErrorKind` leer, `nextRetry` leer; Spool-Datei leer | Status-JSON, `wc -l` auf der Spool-Datei |
| 10 | Rotationsprobe: Cert/Key mit ~20 Tagen Restlaufzeit einsetzen (kein Host-Neustart) | `rotationWarning=true`, Warnung `cert_expiring`, `certDaysLeft<30`; Versand funktioniert weiter | Status-/Validierungs-JSON |
| 11 | Fehlerprobe: Endpoint stoppen oder falsche CA pinnen | Events bleiben gespoolt, `lastErrorKind` ist `connect`/`dns` bzw. `ca_unknown`, kein Bearer-Fallback, `nextRetry` gesetzt | Status-JSON vor/nach |
| 12 | Fehlerprobe beheben | Nach Backoff drainiert der Spool ohne manuellen Eingriff; `spoolEntries=0` | Status-JSON, SIEM-Empfang |

## 4. Abnahmekriterien

| Kriterium | Messung | Schwelle |
|---|---|---|
| Status ohne Secrets | `GET_SIEM_STATUS` gegen die Feldliste aus ADR 0021 §8 prüfen; Antworttext auf `pki\`, `siem-host.json`, `BEGIN`, `authToken` und den Token-Wert durchsuchen | Nur die Felder `enabled`, `authMode`, `endpointHost`, `certPresent`, `certSubject`, `certNotAfter`, `certDaysLeft`, `rotationWarning`, `lastErrorKind`, `spoolEntries`, `spoolDropped`, `nextRetry`; 0 Treffer für Pfade, Token, Key- und Cert-Körper |
| Validierung liefert Klassen, keine Secrets | `VALIDATE_SIEM_CONFIG` im Gut- und im Fehlerfall | Gut: `valid=true`, `errors=[]`. Fehler: `valid=false`, jede Klasse aus `config_invalid`, `cert_missing`, `cert_expired`, `tls_handshake`, `ca_unknown`; keine anderen Klassen, keine Dateipfade |
| Rotation unter 30 Tagen warnt | Cert mit ~20 Tagen Restlaufzeit einsetzen, Status und Validierung lesen | `certDaysLeft<30`, `rotationWarning=true`, `warnings=["cert_expiring"]`, `errors=[]`, Versand erfolgreich (`spoolEntries=0`) |
| Abgelaufenes Zertifikat ist terminal | Cert auf ein Datum in der Vergangenheit setzen | `lastErrorKind=cert_expired`, `rotationWarning=true`, `spoolEntries` bleibt > 0, kein Bearer-Fallback |
| Spool leer nach bestätigtem Send | Status und Spool-Datei nach dem Ack lesen | `spoolEntries=0` und 0 Zeilen in `spool.jsonl`; `spoolDropped` im Pilot 0 |
| Keine Token in Logs | Host-Log, Windows-Event-Log und SIEM-Aufzeichnung nach dem `authToken`-Wert und dem Schlüsselnamen durchsuchen (Token vorher in einem Bearer-Testfall gesetzt) | 0 Treffer; nur Fehlerklassen und Dauern |
| Fehler bleiben Fehler | Endpoint stoppen, warten, Status lesen | `lastErrorKind` ∈ {`dns`, `connect`, `http_429`, `http_5xx`, `tls_handshake`, `ca_unknown`}, `nextRetry` gesetzt, Events gespoolt, kein Klartext-Fallback |
| Lokales Audit unberührt | Audit-Log vor/nach jeder Fehlerprobe und nach `siem.enabled=false` vergleichen | Neue Events vorhanden, Kette verifizierbar, Verifikation ohne `anchor-mismatch` |
| ACL reproduziert | `test-install.ps1`-ACL-Prüfung auf der Pilotmaschine | Kein `Users`-Eintrag auf `pki\`, `siem-host.json`, Spool-Verzeichnis |

## 5. Rollback

1. Managed Policy `siem.enabled=false` ausrollen. Das stoppt jeden Versand sofort;
   lokales Audit läuft weiter, gespoolte Events bleiben lokal.
2. Bei einer fehlerhaften Rotation das vorherige Cert/Key-Paar innerhalb der
   Überlappung zurückkopieren; der Host lädt Cert und Key pro Batch, ein Neustart ist
   nicht nötig.
3. Bei Abbruch des Piloten `siem-host.json` und `pki\` entfernen oder den Host
   deinstallieren. Vorher prüfen, ob gespoolte Events noch als Nachweis gebraucht
   werden; der Spool wird durch die Deinstallation nicht als SIEM-Nachweis exportiert.
4. Den Tenant-DPIA-Nachtrag als beendet markieren und die Retention der bereits im SIEM
   liegenden Events mit dem Kunden klären.
5. Ein Wechsel auf Bearer ist eine bewusste Policy-Änderung mit eigener Freigabe, kein
   automatischer Fallback.

## 6. Offene Entscheidungen im Pilot

| ID | Frage | Verantwortlich | Fällig vor |
|---|---|---|---|
| E2 | Welche Identität/Gruppe erhält den Lesegrant auf `pki\` und `siem-host.json`; genaues Pfad-Layout und Dateinamen unter `pki\`; dürfen Umgebungsvariablen Pfade überschreiben? | Betrieb (Kunde), dokumentiert pro Tenant | Schritt 3 |
| E5 | Rotationsmodell: Überlappungsfenster, wer die Rotation anstößt, wie Widerruf im SIEM ankommt; Hot-Reload statt Neustart ist implementiert | Betrieb (Kunde) mit Kunden-PKI | Schritt 10 |
| E7 | TLS-Inspection: eigene Proxy-CA explizit ins gepinnte Bundle aufnehmen; Pinning wird nie still aufgeweicht | Kunde (Netzwerk) mit Entwicklung | Schritt 2 |

E1 (Custody), E6 (Spool-Verschlüsselung) und E8 (Statustiefe) sind für den Pilot
entschieden bzw. implementiert; HSM/TPM und Spool-Verschlüsselung bleiben eigene Pakete.
E9 (Budget/Schnitt) und E10 (CEF/OCSF, Incident-Reporter) sind nicht Teil des Piloten.

## 7. Ehrliche Grenzen

- **Custody:** Im Pilot gilt Datei + ACL (E1). Der Host läuft unter dem Nutzer-Token:
  geschützt gegen andere lokale Nutzer, nicht gegen den aufrufenden Nutzer. Wer den
  Host starten darf, kann das Key-Material grundsätzlich erreichen. HSM/TPM und Windows
  Certificate Store sind eigene Pakete.
- **Spool im Klartext:** Der Spool ist nicht verschlüsselt (E6). Er liegt pro Nutzer im
  nicht-roamenden Cache-Verzeichnis und enthält nur Metadaten; für den aufrufenden
  Nutzer ist er im Klartext lesbar. Gegen diesen Nutzer schützt die ACL nicht.
- **Geräte-Backups:** Ein Geräte- oder Profil-Backup nimmt das Cache-Verzeichnis
  möglicherweise mit. Der Klartext-Spool und `pki\` können dann außerhalb der
  ACL-Grenze liegen. Der Kunde muss Backup-Scope und Aufbewahrung vor der Aktivierung
  festlegen; echte Verschlüsselung mit eigener Key-Custody bleibt ein separates Paket.
- **Rotation:** Der Pilot prüft die Dateirotation, keine automatische PKI-Anbindung; die
  Verantwortung dafür ist E5.
- **TLS-Inspection:** Eine Kunden- oder Proxy-CA muss explizit im gepinnten Bundle
  liegen (E7). Pinning wird nicht still aufgeweicht.
- **Scope:** Kein CEF/OCSF, kein Incident-Reporter, keine Zertifizierungs- oder
  Compliance-Aussage. mTLS authentisiert den Host gegenüber dem Kunden-SIEM, nicht den
  einzelnen Nutzer.
- **Plattform:** Der Installer ist Windows-spezifisch. macOS/Linux brauchen manuelle
  ACLs und sind kein Default-Pilotpfad.
- **DPIA:** Ein per-Tenant-DPIA-Nachtrag zu Retention, Endpoint und SIEM-Zugriff ist vor
  der Aktivierung erforderlich.

## 8. Evidenz

| Nachweis | Quelle | Verantwortlich |
|---|---|---|
| Go-Tests: Status, Validierung, mTLS-Sender, Spool, Backoff, Ende-zu-Ende | `cd native-messaging-host && go test -count=1 ./...` (`siem/e2e_test.go`) | Entwicklung |
| Windows-Installer-ACLs und Idempotenz | `install.ps1` / `test-install.ps1`, `icacls`-Ausgaben | Betrieb |
| Umgebung | Host-Version, Extension-Build, Windows-Build, Tenant | Betrieb |
| Schritte 1–4 | `icacls`-Ausgaben, Policy-Export, Installer-Log | Betrieb |
| Schritte 5–6, 9–12 | Redigierte `GET_SIEM_STATUS`-/`VALIDATE_SIEM_CONFIG`-Antworten | Betrieb, Entwicklung |
| Schritt 7 | Audit-Export mit `AUDIT_BATCH`-Ack und Host-Logzeile | Entwicklung |
| Schritt 8 | SIEM-Empfangsnachweis mit Client-CN, Zählungen und Feldstichprobe | Kunde |
| Token-/Secret-Prüfung | Suchlauf über Host-Log, Event-Log und SIEM-Aufzeichnung (0 Treffer) | Betrieb |
| Abnahme | Ausgefüllte Kriterientabelle aus §4, Freigabezeile je Rolle aus §1 | DPO |

## 9. Was dieser Pilot nicht liefert

- Keine Zertifizierungs- oder Konformitätsaussage und keine Rechtsberatung.
- Keine Aussage über den öffentlichen Store-Build; dort ist die Weiterleitung nicht
  enthalten.
- Keine Aussage über andere Plattformen als den geprüften Windows-Piloten.
- Keine Aussage über HSM/TPM-Custody, Spool-Verschlüsselung oder CEF/OCSF-Formate.
