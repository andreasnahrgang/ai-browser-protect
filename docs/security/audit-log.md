<!-- doc-face: evidence -->
# Audit-Log

| Feld | Wert |
|---|---|
| Status | Stufe 1, Stufe 2a/2b (opt-in SIEM-Weiterleitung mit Bearer oder host-seitigem mTLS, Enterprise) und externes Head-Anchoring implementiert |
| Datum | 2026-12-12 |
| ADR | [0007](../adr/0007-audit-telemetry.md) |
| Issue | #22 |
| Geltungsbereich | Lokale Append-only-Hash-Kette, HMAC-Checkpoint, JSON-Export, Offline-Verifier |

## Was implementiert ist

- Ein lokales Audit-Log in `chrome.storage.local` unter `pg_audit_log`.
- Eine SHA-256-Hash-Kette über metadata-only Events.
- Ein HMAC-SHA-256-Checkpoint über den ersten Anchor, die Anzahl und den Head-Hash.
- Ein externer Anchor: Nach jedem Append übergibt die Extension den Checkpoint an
  den Native Messaging Host, der den Head in einer per-User-Datei außerhalb von
  `chrome.storage.local` speichert.
- Einen einzelnen Background-Writer, sodass nebenläufige Tabs nicht in die Kette rennen können.
- Retention nach Alter und maximaler Eintragszahl.
- Einen JSON-Export und einen Offline-Verifier: `npm run audit:verify -- <file>`.
- Events für Policy-Änderungen, Company-Rule- und Company-Pack-Sync, Detektions-
  ergebnisse, Reveals, Overrides, Fehler und Vault-Operationen.

## Was nicht implementiert ist

- **Kein Netzwerk-Egress auf Extension-Seite.** Die Extension übergibt Audit-Batches an
  den Native Messaging Host über den lokalen Native-Messaging-Kanal; die SIEM-
  Weiterleitung erfolgt nur host-seitig (siehe unten), mit Bearer oder mTLS.
- **Keine vollständige externe Log-Replikation.** Der Host anchort nur den Head (Anzahl,
  Head-Hash, Key-ID, Checkpoint-HMAC), nicht die Events. Ein lokaler Angreifer, der sowohl Log als auch Checkpoint und auch die Anchor-Datei umschreiben kann, kann weiterhin eine konsistente Historie fälschen. Der HMAC-Key wird über den Native Messaging Host vom OS-Keystore gewrappt, wenn einer verfügbar ist, sodass ein reiner Storage-Angreifer ihn nicht mehr hat. Die Erkennung deckt Edits, Löschungen, Umsortierungen
  und Tail-Truncation relativ zum Checkpoint ab, sowie eine komplette Log-Löschung
  relativ zum Anchor, aber ein vollständig lokaler Angreifer ist nicht erkennbar.
- **Kein Incident-Reporter.** Es wird nichts irgendwohin gesendet.
- **Keine Public-Key-Signatur.** Der Export nutzt HMAC-SHA-256, einen symmetrischen MAC.
  Verifiziere ihn nur mit einem Schlüssel, dem du vertraust, oder verifiziere die Hash-Kette ohne Schlüssel.

Diese Grenzen sind in Stufe 1 bewusst so gesetzt und werden in der
Datenschutzrichtlinie genauso dargestellt.

## Event-Felder

Jedes Event hat:

| Feld | Bedeutung |
|---|---|
| `version` | Schema-Version |
| `id` | Zufällige Event-ID |
| `sequence` | 1-basierte Position in der aufbewahrten Kette |
| `timestamp` | Wall-Clock-Millisekunden |
| `type` | Fester Event-Typ |
| `severity` | `info`, `warning` oder `critical` |
| `source` | `content`, `options`, `popup`, `background`, `offscreen` oder `nmh` |
| `actorId` | HMAC-SHA-256 einer zufälligen lokalen Actor-ID |
| `deviceId` | HMAC-SHA-256 einer zufälligen lokalen Device-ID |
| `policyVersion` / `policyKeys` | Policy-Version und Setting-Namen, nie Werte |
| `ruleIds` | Regel-Identifikatoren, nie Patterns |
| `categories` | Entity-Typ-Zählungen, nie Werte |
| `spanCount`, `recordCount`, counts | Numerische Zählungen |
| `durationMs` | Dauer |
| `errorCode` / `reasonCode` | Feste Codes, nie Meldungen oder Nutzertext |
| `prevHash`, `hash` | Kettenglieder |

**Nie gespeichert:** Prompt-Text, Response-Text, Original-PII, synthetische Werte,
Platzhalter-Maps, Regel-Patterns, Freitext-Notizen oder Freitext-Fehlermeldungen.
Das Input-Schema hat kein Freitext-Feld. Unbekannte Felder werden verworfen, bevor ein
Event gebaut wird; Tests übergeben ein `prompt`-Feld und stellen sicher, dass es nie den Storage erreicht.

## Hash-Kette und Checkpoint

```
hash(n) = SHA-256(canonicalEvent(n) with prevHash = hash(n-1))
hash(0) = SHA-256(canonicalEvent(0) with prevHash = "GENESIS")
```

Die Kanonisierung nutzt eine feste Feldreihenfolge, `null` für fehlende optionale Felder
und sortierte Arrays/Category-Keys. Die CLI implementiert dieselbe Form; ein Test
baut einen Export mit dem Extension-Code und verifiziert ihn mit der CLI.

Der Checkpoint ist:

```json
{
  "version": 1,
  "count": 3,
  "firstSequence": 1,
  "firstPrevHash": "GENESIS",
  "headHash": "<hash of the last event>",
  "updatedAt": 0,
  "keyId": "<audit key fingerprint>",
  "hmac": "<HMAC-SHA-256 over the fields above>"
}
```

Die Retention entfernt die ältesten Events. `firstSequence` und
`firstPrevHash` des Checkpoints werden auf das neue erste Event aktualisiert, sodass die aufbewahrte Kette verifizierbar bleibt. Ein Append verweigert die Fortsetzung, wenn die gespeicherten Events nicht mehr zum
Checkpoint passen.

## Externer Anchor

Nachdem der Checkpoint geschrieben ist, sendet die Extension ihn an den Native Messaging
Host (`ANCHOR_AUDIT_CHECKPOINT`). Der Host validiert die Form, behält nur die
whitelisted Checkpoint-Felder und ersetzt die Anchor-Datei atomar (Temp-
Datei im selben Verzeichnis, `0600`, fsync, rename). `GET_AUDIT_ANCHOR` liefert
den gespeicherten Anchor oder einen leeren Erfolg, wenn keiner existiert.

- Standardpfad: `<user config dir>/PrivacyGuardrail/audit-anchor.json`
  (`~/Library/Application Support` auf macOS, `%AppData%` auf Windows,
  `~/.config` auf Linux), neben der Fleet-Status-Datei. `PG_AUDIT_ANCHOR_PATH`
  überschreibt ihn für Operatoren und Tests.
- Der Anchor hält nur den Checkpoint: Anzahl, erste Sequenz und vorheriger
  Hash, Head-Hash, `updatedAt`, `keyId` und den Checkpoint-HMAC. Keine Events, keinen
  Prompt-Text, keine PII.
- Das Anchoring ist Best-Effort. Ein fehlender Host oder ein nicht beschreibbares Daten-
  verzeichnis lässt den Append nie fehlschlagen, der bereits in `chrome.storage.local` dauerhaft ist.
- Die Verifikation vergleicht `count`, `headHash` und `keyId`. Ein abweichender Anchor
  meldet `anchor-mismatch`; ein nicht leeres Log ohne Anchor auf einem erreichbaren Host
  meldet `anchor-missing`. Ohne Host verhält sich die Verifikation genau wie
  zuvor. Nach einem Upgrade meldet die erste Verifikation vor dem nächsten Append
  `anchor-missing`; der nächste Append anchort den Head.

Der Anchor hebt die Hürde von „den Extension-Store umschreiben“ auf „den
Extension-Store und das Host-Datenverzeichnis umschreiben“. Er ist kein Remote-Log: Ein
Angreifer, der ins Host-Datenverzeichnis schreiben kann, kann ihn passend zu einer
gefälschten Historie umschreiben.

## Erkannte Manipulation

| Manipulation | Ergebnis |
|---|---|
| Ein Event bearbeiten | `hash`-Mismatch an dieser Sequenz |
| Ein mittleres Event löschen | `sequence`- oder `prevHash`-Mismatch |
| Events umsortieren | `sequence`-Mismatch |
| Den Tail löschen | `checkpoint-count` / Head-Mismatch |
| Den Checkpoint bearbeiten | `checkpoint-invalid` (HMAC) |
| Den Checkpoint löschen | `checkpoint-missing` |
| Das ganze Log und den Checkpoint löschen | `anchor-mismatch`, wenn der Host den Anchor noch hat; auf einem nie geanchorten Profil nicht von einem frischen Profil unterscheidbar |
| Nur den Anchor löschen | `anchor-missing` auf einem erreichbaren Host (eine Lücke, kein Beweis) |
| Log und Checkpoint mit dem HMAC-Key umschreiben | `anchor-mismatch`, es sei denn der Anchor wird ebenfalls umgeschrieben |
| Log, Checkpoint und Anchor-Datei umschreiben | Lokal nicht erkennbar |

## Storage und Schlüssel

| Schlüssel | Inhalt |
|---|---|
| `pg_audit_log` | Events und Checkpoint |
| `pg_audit_key` | 32-Byte-HMAC-Key und `keyId`; der Key ist über den Native Host OS-Keystore-gewrappt, mit einem Raw-Key-Fallback, wenn kein Host oder Keystore verfügbar ist |
| `pg_audit_identity` | Zufällige lokale Actor/Device-Seeds, HMAC'd in jedes Event |
| `<user config dir>/PrivacyGuardrail/audit-anchor.json` | Host-seitiger Anchor: nur der Checkpoint-Head, `0600` |

Die Identity-Seeds sind lokal. Der HMAC-Key wird, wenn verfügbar, über den Native Messaging Host vom OS-Keystore
(DPAPI, Keychain, libsecret) gewrappt; ohne Host oder Keystore fällt die Extension auf das Speichern des rohen Keys in
`chrome.storage.local` zurück. Selbst mit gewraptem Key kann ein Angreifer, der die
OS-Session kontrolliert, ihn entpacken, daher liefert der HMAC Pseudonymität und Tamper-Evidence,
nicht Geheimhaltung gegen einen lokalen Administrator.

## Retention und Löschung

- `auditRetentionDays` ist standardmäßig 90; `0` deaktiviert die Altersbereinigung. Bereich 0–3650.
- `auditMaxEntries` ist standardmäßig 10.000; Bereich 100–100.000.
- Beides sind Einstellungen und können durch Managed Policy gelockt werden.
- `clearAuditLog` entfernt das Log, den HMAC-Key und die Identity-Seeds.
- Chrome Storage garantiert kein physisches Überschreiben. Löschen entfernt die
  Referenz der Extension; Dateisystem-Remanenz liegt außerhalb ihrer Kontrolle.

## Export und Verifikation

Die Options-Seite exportiert eine JSON-Datei:

```json
{
  "version": 1,
  "exportedAt": 0,
  "checkpoint": { "...": "..." },
  "events": [],
  "signature": { "algorithm": "HMAC-SHA-256", "keyId": "...", "value": "..." }
}
```

Offline verifizieren:

```bash
npm run audit:verify -- privacy-guardrail-audit-2026-11-26.json
npm run audit:verify -- privacy-guardrail-audit-2026-11-26.json --key <base64-audit-key>
```

Ohne `--key` verifiziert die CLI die Hash-Kette und die Checkpoint-Konsistenz.
Mit `--key` verifiziert sie zusätzlich den Checkpoint-HMAC und die Export-Signatur.
Der Audit-Key wird nicht mit dem Log exportiert; ihn zu exportieren ist ein separater,
bewusster Akt.

## SIEM-Weiterleitung (Enterprise, opt-in)

Managed Policy kann die Weiterleitung der metadata-only Audit-Events an einen
authentifizierten Webhook aktivieren. Die Extension öffnet nie eine Netzwerkverbindung für
Audit-Daten; Endpoint, Bearer-Token und TLS-Material sind host-lokal
(`%ProgramData%\PrivacyGuardrail\siem-host.json`, `pki\`).

- Sie übergibt die Events seit dem letzten Export-Cursor (`pg_audit_siem_cursor`,
  auf 500 pro Batch begrenzt, aufsteigend) mit einer
  `AUDIT_BATCH`-Nachricht an den Native Messaging Host und rückt den Cursor nur bei einem erfolgreichen Ack vor.
- Über die Leitung gehen nur `enabled` und `authMode` (`bearer` oder `mtls`). Ein
  Wire-Block mit Endpoint, Token oder Pfaden wird abgelehnt; die Managed-Policy-Felder
  `endpoint`/`authToken` sind entfernt und werden als unbekannte Schlüssel abgelehnt (T50).
  Die Options-Seite bindet `GET_SIEM_STATUS` und `VALIDATE_SIEM_CONFIG` nur lesend an
  (Status-/Validierungs-Card, ohne Secrets).
- Der Host spoolt die Events in einer größenbegrenzten JSONL-Datei (älteste zuerst bei
  Überlauf, Drops gezählt) und leitet sie mit begrenztem exponentiellem Backoff weiter.
  Ein Weiterleitungsfehler fällt auf den Spool zurück; das Ack gelingt trotzdem,
  sodass kein Event verloren geht. Schreiben und Kürzen sind atomar, und der nächste
  Versuch überlebt einen Host-Neustart. Der Spool liegt pro Nutzer im nicht-roamenden
  Cache-Verzeichnis (`%LOCALAPPDATA%\PrivacyGuardrail\siem\`, ACL nur Besitzer, SYSTEM
  und Administratoren), nicht unter dem für `Users` lesbaren Installationsverzeichnis.
  Drops werden persistent gezählt (kleine Zustandsdatei neben dem Spool) und im Status
  gemeldet, sodass ein Cap-Verlust einen Neustart überlebt.
- Ein abgelehntes Event lässt den Batch laut fehlschlagen, und eine Bereinigung unter den Cursor
  zeichnet ein `siem_export_gap`-Fehler-Event auf, statt still fortzusetzen.
- Der Kill-Switch stoppt jeden Versand; das lokale Auditing ist unberührt.

### Status, Validierung und Rotation

`GET_SIEM_STATUS` ist rein lesend und liefert nur Metadaten: opt-in, authMode,
Endpoint-Host (ohne Pfad, Query oder Userinfo), Zertifikats-Subject und -Ablauf,
Resttage, Rotationswarnung, letzte Fehlerklasse, Spool-Tiefe, Drop-Zähler und den
nächsten Versuch. Token, Key, Zertifikatskörper und Dateipfade bleiben host-seitig.
`VALIDATE_SIEM_CONFIG` prüft Konfiguration und TLS-Material, ohne zu senden, und
gibt ausschließlich Fehlerklassen und Warnungen zurück.

Ein Client-Zertifikat unter 30 Tagen Restlaufzeit setzt `rotationWarning` und die
Warnung `cert_expiring`; ein abgelaufenes Zertifikat bleibt ein terminaler Fehler
mit gespoolten Events, nie ein Bearer-Fallback. Cert und Key werden pro Batch
geladen, sodass die Rotation durch Ersetzen der Dateien unter `pki\` ohne
Host-Neustart erfolgt (überlappende Gültigkeit, E5).

### Fehlerklassen

| Klasse | Bedeutung | Wiederholbar |
|---|---|---|
| `config_invalid` | Endpoint/authMode/Config ungültig | nein |
| `cert_missing` | Zertifikat, Key oder CA fehlt oder ist nicht lesbar | nein |
| `cert_expired` | Client-Zertifikat abgelaufen oder noch nicht gültig | nein |
| `tls_handshake` | TLS-Verhandlung fehlgeschlagen | nein |
| `ca_unknown` | Server-CA nicht durch das gepinnte Bundle gedeckt | nein |
| `dns`, `connect` | Namensauflösung oder Verbindung fehlgeschlagen | ja |
| `http_429` | Endpoint drosselt; `Retry-After` wird respektiert | ja |
| `http_5xx` | Endpoint-Fehler | ja |
| `http_4xx` | Endpoint lehnt die Anfrage ab (außer 429) | nein |
| `redirect` | 3xx wird nicht verfolgt | nein |
| `spool_io` | Spool nicht lesbar/schreibbar | nein |

HTTPS ist Pflicht, Redirects werden nicht verfolgt, TLS ist mindestens 1.2, jede
Anfrage hat ein Timeout und eine gesetzte `caFile` pinnt die Server-CA.

### Custody und Retention

`pki\` und `siem-host.json` haben eine ACL ohne `Users`-Leserecht; der Host läuft
als Browser-Nutzer und ist damit gegen andere lokale Nutzer, nicht gegen seinen
eigenen Aufrufer geschützt (Details:
[least-privilege.md](least-privilege.md), Pilot: [siem-pilot.md](siem-pilot.md)).
Der Spool enthält nur das metadata-only Audit-Schema, ist auf 10.000 Einträge
gedeckelt und wird nach bestätigtem Send gekürzt; er ist nicht verschlüsselt
(Verschlüsselung ist ein separates Paket, E6). Cert-Subject und Endpoint-Host
können Tenant-Identifikatoren enthalten und stehen deshalb im DPIA-Entwurf.

Nicht implementiert: CEF/OCSF-Formate, ein Incident-Reporter, Spool-Verschlüsselung
und HSM/TPM-Custody (E1/E6). mTLS ist seit ADR 0021 implementiert.

## Wo Events emittiert werden

| Event | Quelle |
|---|---|
| `detection.completed` / `detection.failed` | Background nach jeder Detection-Anfrage; nur Zählungen und Dauer |
| `reveal` | Content Script, wenn der Nutzer Originale offenlegt oder kopiert |
| `override` | Content Script, wenn der Nutzer das Original nach Review pastet oder einen Scan abbricht |
| `policy.changed` | Options-Seite nach einem Settings-Write; nur Setting-Namen |
| `rule.applied` / `rule.rejected` | Company-Rule-Sync; nur Regel-IDs |
| `pack.applied` / `pack.rejected` | Company-Pack-Sync; nur Zählungen, Dauer und der kleingeschriebene `PACK_`-Reason-Code. Die Identität des Packs bleibt im inhaltsfreien Pack-Status-Record am Endpoint |
| `error` | Background bei Detection- oder Company-Rule-Sync-Fehler; nur fester Code |
| `vault.locked` / `vault.unlocked` / `vault.encrypted` / `vault.encryption-removed` / `vault.reset` / `vault.exported` | Options-Seite; nur Zählungen |

## Tests

- `tests/shared/audit-log.test.ts` — Append, Verify, Edit/Delete/Reorder/Tail-
  Erkennung, Checkpoint-Manipulation, externer Anchor Write/Match/Mismatch/Missing
  und der Fehlender-Host-Fallback, Retention, Max Entries, deaktivierter Modus,
  Export, Clear und Ablehnung von Content-Schmuggel.
- `native-messaging-host/audit_anchor_test.go` — host-seitiges Anchor Write, Read,
  Overwrite, `0600`, Ablehnung fehlerhafter Form und keine Zusatzfelder.
- `tests/shared/audit-cli.test.ts` — die Offline-CLI stimmt mit der Extension
  bei einem gültigen Export überein und lehnt ein bearbeitetes Event und einen falschen Schlüssel ab.
- `tests/background/siem-export.test.ts` — Cursor-Vorwärtsbewegung bei Ack, kein Senden bei
  deaktiviertem Zustand, Gap-Aufzeichnung, Batch-Cap, kein Throw bei Transportfehler.
- `tests/shared/managed-policy-siem.test.ts` und
  `native-messaging-host/siem_batch_test.go` — der Policy-Block und die Host-
  Seite des Protokolls; `native-messaging-host/siem/` deckt den Spool,
  Batching, Backoff, Status/Validierung, den echten mTLS-Sender gegen einen
  lokalen Testserver und den Ende-zu-Ende-Pfad von `siem-host.json` bis zum
  geleerten Spool (`siem/e2e_test.go`) ab.
- Echte-Browser-Prüfung (Chrome for Testing, gebautes `dist/`): zwei Events anhängen,
  die Karte aktualisieren, die Kette verifizieren, JSON exportieren, den Export offline
  mit `scripts/audit-verify.js --key` verifizieren, ein Event bearbeiten, bestätigen, dass die Verifikation
  fehlschlägt, und das Log leeren.
