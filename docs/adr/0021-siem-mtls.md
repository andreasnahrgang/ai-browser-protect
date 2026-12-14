<!-- doc-face: internal -->

# ADR 0021 — SIEM-mTLS im Native Messaging Host

- **Status:** Angenommen – 2026-12-14 (CTO-Freigabe W8)
- **Datum:** 2026-12-14
- **Kontext:** S3 SIEM-mTLS (Enterprise Build, host-seitig) — Stufe 2b nach ADR 0007 Stufe 2a
- **Bezug:** [ADR 0007](0007-audit-telemetry.md) · [ADR 0013](0013-doc-face-declaration.md) · [Threat Model v2](../security/threat-model-v2.md) §4.7 · Masterplan §6 ([master-weiterentwicklungsplan.md:100-102](../management/master-weiterentwicklungsplan.md)) · [CTO-Vorlage ADR-Nummern](../plans/cto-decision-file-ownership-and-adr-numbers.md) (Zeile 57) · `native-messaging-host/siem/*` · `native-messaging-host/install.ps1` · [Least Privilege](../security/least-privilege.md)
- **Ersetzt:** keines. Konkretisiert die Transportentscheidung aus ADR 0007 Stufe 2 und die Threat-Model-Zeilen T32/T33; CEF/OCSF und Incident-Reporter bleiben außerhalb (E10).

## Kontext

ADR 0007 legt fest, dass SIEM-Weiterleitung opt-in ist und mTLS oder einen authentifizierten Webhook nutzt ([ADR 0007](0007-audit-telemetry.md):27-29). Stufe 2a ist implementiert: Die Extension reicht metadata-only Audit-Events per `AUDIT_BATCH` an den Native Messaging Host, der sie spoolt und mit Bearer-Token an einen Webhook sendet (ADR 0007:61-68). mTLS-Client-Zertifikate fehlen (ADR 0007:67-68; Threat Model v2:130-139).

Der heutige Stand hat fünf konkrete Lücken, die dieses ADR adressiert:

1. **Die Extension bestimmt Endpoint und Token.** Im `AUDIT_BATCH`-Handler wird `siemWireConfig` mit `Enabled`, `Endpoint` und `AuthToken` aus `request.Siem` gelesen (`native-messaging-host/main.go:449`); `siem.Config` hält Endpoint und Token als Klartext (`native-messaging-host/siem/config.go:18`, Feldblock `:14`–`:20`). Eine kompromittierte oder fehlerhafte Extension kann damit Audit-Metadaten an ein fremdes Ziel umleiten oder ein eigenes Token einsetzen.
2. **Kein TLS-Client.** `HTTPSender` nutzt `http.DefaultClient` (`native-messaging-host/siem/http.go:24`): kein Timeout, kein Redirect-Verbot, keine TLS-Konfiguration — also weder Client-Zertifikat noch CA-Pinning.
3. **Der berechnete Backoff wird nie angewendet.** `TryForward` ruft `f.backoff.Next()` nur für den Fehlertext auf (`native-messaging-host/siem/forward.go:86-94`, `:109`–`:110`); es gibt kein Warten, keinen nächsten Versuchszeitpunkt und keinen über Prozessneustarts erhaltenen Zustand. Jeder weitere `AUDIT_BATCH` löst sofort einen neuen Versuch aus.
4. **Der Spool ist nicht dauerhaft geschrieben.** `Spool.Append` und `Spool.TruncateFirst` schreiben die gesamte JSONL-Datei in-place mit `os.WriteFile` neu (`native-messaging-host/siem/spool.go:47`, `:63`): kein Temp-File, kein `fsync`, kein atomares Rename. Ein Crash mitten im Schreiben verliert oder korrumpiert alle gespoolten Events; der Drop-Zähler lebt nur im Speicher.
5. **Der Installationspfad ist für alle Nutzer lesbar.** `install.ps1` vergibt `Users` (`S-1-5-32-545`) rekursiv Lesen/Ausführen auf `%ProgramData%\PrivacyGuardrail` (`native-messaging-host/install.ps1:175-179`). Ein dort abgelegter Private Key wäre für jeden lokalen Nutzer lesbar.

Zusätzlich behauptet [Least Privilege](../security/least-privilege.md):7 „keinen Netzwerkzugriff“; das ist seit Stufe 2a falsch und mit mTLS noch weniger haltbar.

Banken und Behörden (Masterplan §6) verlangen Client-Zertifikat-Authentisierung und eine Custody, die nicht an `chrome.storage` oder den Extension-Kontext gebunden ist. Ein Bearer-Token im Wire-Block erfüllt das nicht.

## Entscheidung

### 1. mTLS ausschließlich host-seitig

Der TLS-Handshake, das Laden von Zertifikat/Key und die CA-Validierung passieren im Go-Prozess (`native-messaging-host/siem`). Die Extension sieht weder Private Key noch Zertifikatspfade noch CA-Material; sie sendet weiterhin nur metadata-only Events.

### 2. Schlüsselmaterial host-lokal, nie im Wire-Config

- Zertifikat, Key und CA liegen host-lokal unter `%ProgramData%\PrivacyGuardrail\pki\`.
- Die ACL dieses Verzeichnisses enthält **kein Users-Leserecht**; sie wird vom Installer explizit gesetzt und erbt nicht die `Users: RX`-Regel aus `install.ps1:175-179`. Welche konkrete Identität lesen darf (der Host läuft unter dem Nutzer-Token), entscheidet E1/E2; die Gruppe `Users` ist ausgeschlossen.
- Der Wire-Block (`siemWireConfig`) trägt **keine** Pfade und **keine** Key-/Cert-Secrets. Die Extension wählt nur `enabled` und `authMode`; unbekannte Felder werden strikt abgelehnt. Ob auch der Endpoint host-lokal gepinnt wird, regelt E4.
- Der Host liest die Custody-Konfiguration aus host-lokalem, policy-geschütztem Zustand, nicht aus dem Request.

### 3. Kein stilles Bearer-Downgrade

`authMode` ist explizit (`mtls` oder `bearer`). Schlägt TLS fehl (Handshake, abgelaufenes Zertifikat, unbekannte CA), bleibt das ein Fehler: Die Events bleiben gespoolt, der Fehler wird klassifiziert und auditiert. Ein Wechsel auf Bearer ist nur eine bewusste Policy-Änderung, nie ein automatischer Fallback. Lokales Auditieren ist von beidem unberührt.

### 4. HTTPS-Zwang, Redirect-Verbot, eigener Client

`HTTPSender` bekommt einen eigenen `http.Client` statt `http.DefaultClient`:

- `Transport.TLSClientConfig` mit Client-Zertifikat, gepinnter CA und Hostnamen-Verifikation; Mindest-TLS-Version 1.2, Ziel 1.3.
- `CheckRedirect` liefert einen Fehler: kein 3xx-Following, auch nicht auf HTTPS.
- Der Endpoint muss `https` sein; `http`, leere oder relative URLs werden vor dem Senden abgelehnt.
- Ein Timeout pro Versuch (heute fehlt es).

### 5. Eigene Fehlertaxonomie und echtes Backoff

Der Forwarder klassifiziert Fehler mindestens als: `config_invalid`, `cert_missing`, `cert_expired`, `tls_handshake`, `ca_unknown`, `dns`, `connect`, `http_4xx`, `http_429`, `http_5xx`, `spool_io`. Retry-fähig sind nur `dns`, `connect`, `http_429`, `http_5xx` und ausgewählte Timeouts; `cert_expired` und `http_4xx` (außer 429) sind terminal.

Der Backoff wird tatsächlich angewendet: Der nächste Versuchszeitpunkt wird gespeichert (überlebt Prozessneustarts), mit Jitter versehen und auf ein Maximum gedeckelt; `Retry-After` wird respektiert. Vor Ablauf des Zeitpunkts unterbleibt der Versuch.

### 6. Spool-Durabilität

- Schreiben über Temp-Datei im selben Verzeichnis, `fsync` der Datei, atomares `rename`, `fsync` des Verzeichnisses.
- `TruncateFirst` erst nach bestätigtem Send (HTTP 2xx), ebenfalls atomar.
- Der Drop-Oldest-Pfad bleibt größenbegrenzt, aber der Drop-Zähler wird persistent geführt und über Status und Audit-Event sichtbar gemacht (kein verdeckter Verlust).
- Eine korrupte Zeile wird erkannt, isoliert und gemeldet, statt den ganzen Spool unbrauchbar zu machen.

### 7. Rotation mit 30-Tage-Warnung

Der Host meldet im Status die Restlaufzeit des Client-Zertifikats. Unter 30 Tagen erzeugt er eine Warnung (Status und Audit-Event), bei Ablauf einen terminalen Fehler mit klarer Ursache. Das Rotationsverfahren selbst ist E5.

### 8. Read-only Statusanzeige

`GET_SIEM_STATUS` ist rein lesend: `enabled`, `authMode`, Endpoint-Host (redigiert), Zertifikats-Subject und -Ablauf, Spool-Tiefe, Drop-Zähler, letzte Fehlerklasse, nächster Versuch. Keine Pfade, kein Token, kein Key-Material. `VALIDATE_SIEM_CONFIG` prüft nur und gibt keine Secrets zurück. Die Extension kann über den Status nichts ändern; Konfiguration ändert nur Policy oder Installer.

## Threat-Model-Ergänzung T40–T51

Diese Zeilen ergänzen [Threat Model v2](../security/threat-model-v2.md) §4.7 und ersetzen die dortigen „nicht implementiert“-Zeilen T32/T33 fachlich.

| ID | STRIDE | Bedrohung | Mitigation |
|---|---|---|---|
| T40 | Information Disclosure | Private Key wird von der Platte oder aus dem Prozess gestohlen | ACL ohne Users-Leserecht, Dateimodus 0600, Key nie loggen, Rotation/Revocation, HSM-Paket als Option (E1) |
| T41 | Information Disclosure / Elevation | Key oder Key-Pfad gelangt über die Extension (Wire-Config, `chrome.storage`, Status) | Wire-Schema ohne Pfade/Secrets, strikte Decoder, Status-Whitelist; die Extension erhält nie Key-Material |
| T42 | Spoofing / Tampering | MitM oder rogue Endpoint zwischen Host und SIEM | HTTPS-Zwang, gepinnte CA, Hostnamen-Verifikation, Redirect-Verbot |
| T43 | Elevation / Downgrade | TLS-Fehler fällt still auf Bearer oder Klartext zurück | `authMode` explizit; Fehler bleibt Fehler; Wechsel nur per Policy, auditiert |
| T44 | Spoofing | Schlüssel- oder Zertifikatsdatei wird substituiert; Server akzeptiert ein fremdes Client-Zertifikat | ACL-Integrität, Cert/Key-Pair-Prüfung, Fingerprint im Host-Config, server-seitige Client-Cert-Prüfung, Wechsel-Erkennung |
| T45 | Information Disclosure | Spool-Datei oder Backup leakt Audit-Metadaten | 0600, Verzeichnis-ACL, begrenzte Retention, optionale Verschlüsselung (E6) |
| T46 | Tampering / DoS | Crash oder Manipulation korrumpiert den Spool | Temp+fsync+rename, atomares Truncate, Zeilenvalidierung, Quarantäne statt Totalverlust |
| T47 | DoS | Retry-Sturm gegen SIEM oder Endpoint | Echtes Backoff mit Jitter, persistierter nächster Versuch, Max-Versuche, `Retry-After`, Circuit-Breaker |
| T48 | Repudiation | Spool-Cap verwirft Events still | Persistenter Drop-Zähler, Audit-Event und Statusanzeige bei jedem Drop |
| T49 | Information Disclosure | Status-Antwort leakt Pfade, Token, Endpoint-Details oder Zertifikatsdaten über die Extension | Status-Whitelist, Redaktion, keine Pfade/Secrets; Detailtiefe E8 |
| T50 | Tampering / Elevation | `AUDIT_BATCH` injiziert Wire-Config, um Ziel oder Auth zu wechseln, oder schleust fremde Events ein | Striktes Wire-Schema (nur `enabled`/`authMode`), Host-lokale Konfiguration, Event-Validierung, Größen-Caps |
| T51 | DoS | Zertifikat läuft ohne Vorwarnung ab und die Weiterleitung bricht still | 30-Tage-Warnung, Status-Restlaufzeit, Audit-Event, terminaler Fehler mit klarer Ursache |

## Custody-Optionen

| Option | Vorteile | Nachteile | Rolle |
|---|---|---|---|
| **A) Datei + ACL** (`%ProgramData%\PrivacyGuardrail\pki\`, ACL ohne Users-Leserecht, 0600) | Einfach, offline, kein PKI-Ausbau; im Pilot installierbar | Der Host läuft unter dem Nutzer-Token: Wer den Host starten darf, kann Key-Material grundsätzlich erreichen. Schutz gegen andere lokale Nutzer, nicht gegen den aufrufenden Nutzer | **Pilot** (E1) |
| **B) Windows Certificate Store** (`LocalMachine\My`, Private-Key-ACL, ggf. non-exportable) | OS-verwaltete Key-ACL, Rotation über `certutil`/GPO, kein Klartext-Key | Zusätzliche Deployment-Abhängigkeit; Store-Semantik und ACL müssen verstanden und getestet werden | Kandidat für Enterprise-Rollout |
| **C) HSM/TPM-gebundener Key** (CNG, non-exportable) | Harte Custody, der Key verlässt das Modul nicht; Audit-Anforderungen erfüllbar | Eigene Hardware-/Treibermatrix, Supportaufwand, nicht im Basis-Pilot | **Eigenes Paket** (E1) |
| **D) DPAPI-gewrappte Datei** | Key nicht im Klartext auf der Platte | Auf demselben Rechner von jedem Prozess mit Nutzer- oder Machine-Kontext entpackbar; kein echter Mehrwert gegen einen lokalen Nutzer | Verworfen als alleinige Custody |

Entscheidung: Für den Pilot gilt A; C (und optional B) ist ein eigenes Paket nach E1.

## Konsequenzen

- **Code:** `main.go` (Wire-Schema schrumpfen, `siemWireConfig` ohne Custody-Felder, AUDIT_BATCH-Validierung), `http.go` (eigener Client, Redirect-Verbot, TLS-Config), `forward.go` (echtes Backoff, Fehlertaxonomie), `spool.go` (atomare Writes, persistierter Drop-Zähler), `install.ps1` (PKI-ACL).
- **Dokumentation:** `docs/security/least-privilege.md:7` wird korrigiert (kein „kein Netzwerkzugriff“); Threat Model v2 T32/T33 verweisen auf T42/T47/T51; ADR 0007 erhält einen Implementierungshinweis.
- **Privacy/DPIA:** Zertifikats-Subject/Issuer und Endpoint-Host können Tenant-Identifikatoren enthalten und müssen als Felder in Privacy Boundary und DPIA aufgenommen werden. Die Events bleiben metadata-only.
- **Settings-UI:** zeigt nur den read-only Status; keine Token-, Pfad- oder Key-Felder.
- **Verfügbarkeit:** mTLS darf bis zur Implementierung nicht als verfügbar beschrieben werden (ADR 0007:67-68). Bearer bleibt explizit wählbar.
- **Tests:** TLS-Testserver mit Client-Cert-Zwang, Redirect-Test, abgelaufenes Zertifikat, Crash-Injection im Spool-Schreibpfad, Backoff-Zeittest, Wire-Config mit unbekannten Feldern, ACL-Test für `pki`.
- **Kompatibilität:** Bestehende Bearer-Deployments bleiben funktionsfähig; die Migration ist eine Policy-Änderung, kein Zwang.

## Offene Entscheidungen E1–E10

| ID | Frage | Empfehlung | Blockiert |
|---|---|---|---|
| E1 | Custody: Datei+ACL, Certificate Store oder HSM/TPM? | A für den Pilot, C als eigenes Paket, B optional für Enterprise | Implementierung der Key-Beschaffung |
| E2 | Genaues Pfad-Layout und Dateinamen unter `pki\`; wer schreibt die Dateien (Installer, Admin, GPO)? Dürfen Umgebungsvariablen Pfade überschreiben? | Installer setzt ACL, Admin legt Zertifikat/Key ab; keine Nutzer-Env-Overrides im Produktionspfad | `install.ps1`, Host-Config |
| E3 | Name und Werte des Auth-Modus im Wire-Block (`mtls`/`bearer`), Default und wer ihn umschalten darf | Feld `authMode`, Default `bearer` für den Bestand, `mtls` empfohlen; Umschalten nur per Policy | Wire-Schema in `main.go` |
| E4 | Endpoint-Pinning: Endpoint aus Policy oder Host-Config; CA oder Leaf pinnen; mehrere Endpoints? | Endpoint host-lokal aus Policy, CA pinnen, ein Endpoint pro Tenant | `http.go`, `main.go` |
| E5 | Rotationsmodell: Überlappung, Dual-Zertifikat, Hot-Reload, wer stößt Rotation an? | Überlappende Gültigkeit, Hot-Reload der Dateien, Warnung ab 30 Tagen | Betrieb, Status |
| E6 | Spool-Verschlüsselung at rest? | **Umgesetzt (Kapselung):** per-Nutzer-Spool unter `os.UserCacheDir()`/`PrivacyGuardrail/siem` mit expliziter ACL (Besitzer, SYSTEM, Administratoren; kein `Users`) und persistentem Drop-Zähler — `native-messaging-host/main.go:161` (`resolveSiemSpoolPath`), `siem/spool.go:25`, `install.ps1:212-231`; Stand dokumentiert in [DPIA §6](../security/dpia-draft.md). Verschlüsselung bleibt ein separates Paket: Ja, wenn Disk-Custody nicht garantiert ist; Key über DPAPI oder OS-Keystore | `spool.go` |
| E7 | TLS-Inspection durch Enterprise-Proxies: eigene CA zulassen oder Pinning nicht aufweichen? | Eigene CA explizit zulassen (Policy), Pinning nie still aufweichen | `http.go`, Deployment |
| E8 | Detailtiefe von `GET_SIEM_STATUS` | Felder aus §8, Endpoint nur als Host, keine Pfade | Status-Response |
| E9 | Budget und Schnitt für den Pilot | 4–6 PW + Pilot (Masterplan §6); Schnitte: Transport → Custody → Spool/Backoff → Status/Rotation | Planung |
| E10 | CEF/OCSF-Format und Incident-Reporter | Späteres eigenes Paket/ADR, nicht Teil von 0021 | Formatentscheidung |

## Was diese ADR nicht entscheidet

- Die konkrete Custody-Implementierung (E1, E2).
- Ob Audit-Events verschlüsselt gespoolt werden (E6).
- CEF/OCSF-Formate und Incident-Reporter (E10).
- Ob TLS-Inspection im Kundenumfeld unterstützt wird (E7).
- Ein HSM-Paket: es braucht eine eigene ADR mit Hardware-Matrix und Betriebsmodell.
