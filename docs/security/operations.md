<!-- doc-face: evidence -->
# Betriebsstatus und Betriebskontrollen

Zusammengeführt am 2026-12-12 aus `adapter-health.md`, `fleet-inventory.md`, `protection-status.md` und `enforcement-modes.md`. Jeder Abschnitt entspricht einem früheren Einzeldokument; die Inhalte sind vollständig übernommen. Kanonische Policies, Threat Models und Evidence-Dokumente bleiben separat.

## 1. Health der Site-Adapter

Jede unterstützte Chat-Seite meldet, ob ihr Adapter noch einen Composer findet. Der Report ist lokale, inhaltsfreie Metadaten. Ein fehlender Composer ist das frühe Signal, dass ein Vendor sein DOM geändert hat und die Seite auf dem generischen oder fail-closed Pfad läuft.

### Was gemeldet wird

| Feld | Bedeutung |
|---|---|
| `host` | Kleingeschriebener Hostname |
| `adapter` | Adapter-Name (`ChatGPT`, `Claude`, `Gemini`, `Generic`, …) |
| `status` | `ok` oder `missing-input` |
| `inputFound` | Ob `getInputElement()` einen Composer zurückgab |
| `responseCount` | Aktuell gefundene Response-Container |
| `userMessageCount` | Aktuell gefundene User-Message-Container |
| `checkedAt` | Lokaler Epoch-Zeitstempel |

Das Content Script meldet beim Seitenstart (nach kurzer Verzögerung), alle 60 Sekunden, und die Options-Seite kann die gespeicherte Map aktualisieren. Reports liegen unter `pg_adapter_health`, neueste pro Host, begrenzt auf 50 Einträge.

Es werden kein Prompt, keine Response, kein Platzhalter, kein URL-Pfad und kein Nutzer-Identifikator gespeichert. Hostname und Adapter-Name sind bereits aus der Liste unterstützter Seiten bekannt.

### Lesen

- **`ok`**: Der Composer-Selektor hat gematcht. Die Response-Anzahl kann in einer neuen Konversation null sein; das ist kein Fehler.
- **`missing-input`**: Der Adapter fand keinen Composer. Die Seite fällt auf den generischen/plausiblen Composer-Pfad zurück, und fail-closed gilt, wenn aktiviert.
- **Älter als 24 h**: Die Seite wurde kürzlich nicht geöffnet; der Report ist ein historischer Snapshot, kein Live-Zustand.

Der erste `missing-input`-Übergang pro Host schreibt ein `error`-Audit-Event mit `errorCode: adapter-input-missing`. Wiederholte Reports duplizieren es nicht. Das Event enthält keinen Seiteninhalt.

### Options-Karte

`Site adapter health` listet die gespeicherten Reports, ihren Status, Zählungen und Prüfzeit. Sie ist read-only; es gibt keinen Remote-Health-Check und keinen Upload.

### Grenzen

- Ein Report existiert erst, nachdem die Seite mit aktiver Extension geöffnet wurde. Eine Maschine, die eine Seite nie besucht, hat keine Zeile.
- Der Canary prüft den Composer, nicht jeden Response-Selektor. Ein kaputter Response-Selektor bei funktionierendem Composer meldet weiterhin `ok`; Response-Zählungen sind informativ.
- Ein Selektor kann das falsche Element matchen; „Input gefunden“ ist kein Beweis korrekten Composer-Verhaltens. Der Seitenstatus-Chip und der Review-Flow bleiben die Runtime-Checks.
- Nutzer können Extension-Storage zurücksetzen, und lokale Tools können Reports bearbeiten. Behandle sie als Diagnose, nicht als Attestierung.
- Custom-Hosts nutzen den generischen Adapter und validieren daher keinen seitenspezifischen Selektor-Vertrag.

### Tests

- `tests/shared/adapter-health.test.ts` — ok/missing-Reports, Stale-Erkennung, Bereinigung der gespeicherten Map.
- `tests/background/message-validation.test.ts` — nur Content-Health-Reports.
- `tests/content/new-site-adapters.test.ts` — Selektor-Adapter finden ihre Composer-/Response-Fixtures.

## 2. Flotten-Inventar-Status

Enterprises müssen drei Fragen beantworten können, ohne Nutzerinhalte zu lesen: welche Version deployt ist, welche Policy aktiv ist und wann Firmenregeln zuletzt erfolgreich synchronisiert wurden. Die Extension erzeugt einen kleinen redigierten Snapshot; der Native Host schreibt ihn in eine per-User-Datei, die ein MDM-Tool lesen kann.

### Was geschrieben wird

Der Host schreibt `status.json` bei jeder `REPORT_STATUS`-Anfrage:

| Plattform | Pfad |
|---|---|
| Windows | `%APPDATA%\PrivacyGuardrail\status.json` |
| macOS | `~/Library/Application Support/PrivacyGuardrail/status.json` |
| Linux | `~/.config/PrivacyGuardrail/status.json` |

Die Datei wird atomar geschrieben (Temp-Datei + Rename) mit Modus `0600`, wo die Plattform POSIX-Berechtigungen unterstützt. Windows erbt die User-Profile-ACL. Verzeichnis und Datei sind per User, weil der Host als angemeldeter Browser-Nutzer läuft, nicht als SYSTEM.

### Felder

| Feld | Bedeutung |
|---|---|
| `schemaVersion` | Status-Schema, aktuell `1` |
| `generatedAt` | Erfassungszeit der Extension (Epoch ms) |
| `storedAt` | Schreibzeit des Host (Epoch ms), vom Host ergänzt |
| `extensionVersion` | Chrome-Extension-Version |
| `hostVersion` | Version des Native Host; der Host überschreibt dies |
| `policySource` | `managed` für Chrome Managed Policy, `signed` für ein verifiziertes Bundle, sonst `local` |
| `policyHash` | FNV-1a-Change-Detector über Policy-Metadaten; kein Security-Hash |
| `policyLockedFields` | Anzahl policy-gelockter Setting-Namen |
| `policyErrors` | Anzahl abgelehnter Managed-Policy-Keys |
| `companyRulesEnabled` | Feature-Schalter für Firmenregeln |
| `rulesSchemaVersion` | Regel-Bundle-Schema (`1`, `2` oder `null`) |
| `rulesCount` | Vom Host gemeldete aktive Regeln |
| `rulesSkipped` | Deaktivierte oder ungültige Regeln |
| `rulesKeyId` | Signing-Key-Fingerprint oder `null` |
| `signatureValid` / `signatureRequired` | Signaturzustand des Host |
| `lastRulesSyncAt` | Letzter Sync-Versuch (Epoch ms oder `null`) |
| `lastRulesSyncSuccess` | Ergebnis des letzten Versuchs oder `null` |
| `lastRulesSyncSource` | `intune`, `cache` oder `none` |
| `lastSuccessfulRulesSyncAt` | Letzter erfolgreicher Sync (Epoch ms oder `null`) |
| `protectionEnabled` | Master-Schutzschalter |
| `failClosed` | Fail-closed Paste-Policy |

Es gibt kein Feld für Prompts, Responses, erkannte Entities, Original- oder synthetische Werte, Vault-Inhalte, URLs, Regel-Patterns, Allow-/Block-List-Einträge, Nutzer-Identifikatoren, Geräte-Identifikatoren oder Freitext. Unbekannte Felder, die ein Aufrufer sendet, werden verworfen, bevor der Host die Datei schreibt.

`policyHash` deckt Policy-Metadaten und Listen-*Längen* ab, nicht Listen-Inhalte. Er erkennt, dass sich die Policy-Form geändert hat; er kann keine URL und keine Regel rekonstruieren.

### Wie er erzeugt wird

1. Nach Installation, Browser-Start und jedem Firmenregel-Sync sammelt die Extension den Snapshot.
2. Sie speichert den Snapshot in `chrome.storage.local` unter `pg_fleet_status` für lokale Diagnose und den MDM-Snapshot.
3. Sie sendet `REPORT_STATUS` über Native Messaging.
4. Der Host validiert Whitelist und Wertebereiche, begrenzt den Payload auf 8 KiB, ergänzt `hostVersion` und `storedAt` und schreibt die Datei atomar.
5. Ein fehlender Host ist kein Fehler. Der lokale Snapshot bleibt, und die nächste Veröffentlichung versucht es erneut.

Der Host beantwortet außerdem `GET_STATUS` mit dem zuletzt geschriebenen Snapshot, für lokales Debugging. Er gibt nie Inhalte zurück, weil keine gespeichert sind.

### MDM-Lesen

`native-messaging-host/mdm/Get-PrivacyGuardrailStatus.ps1` liest standardmäßig alle User-Profile:

```powershell
# Inventar-Tabelle
.\Get-PrivacyGuardrailStatus.ps1

# Maschinenlesbares JSON
.\Get-PrivacyGuardrailStatus.ps1 -Json

# Compliance-Check: fehlschlagen, wenn nichts gefunden wird, eine Datei kaputt ist,
# ein Snapshot älter als 7 Tage ist oder eine erforderliche Signatur ungültig ist
.\Get-PrivacyGuardrailStatus.ps1 -FailOnStale
```

Parameter:

| Parameter | Standard | Bedeutung |
|---|---|---|
| `-Path` | alle Profile + aktueller Nutzer | Statusdatei oder Verzeichnis |
| `-MaxAgeHours` | `168` (7 Tage) | Staleness-Schwelle |
| `-FailOnStale` | aus | Exit 1 bei fehlendem, kaputtem, veraltetem oder unsigniertem Status |
| `-Json` | aus | JSON-Array statt Tabelle |

Nutze es als Intune-Remediation-/Detection-Script oder wrappe es in deine Inventar-Pipeline. Der Windows-Workflow führt einen Smoke-Test des Readers aus.

### Vertrauensgrenze

Die Datei ist nutzerbeschreibbar. Ein lokaler Nutzer oder Administrator kann sie löschen oder ändern, daher ist sie **Inventar-Evidenz, keine Attestierung**. Behandle sie nicht als Beweis, dass die Extension zu einer Zeit aktiv war. MDM/EDR-Telemetrie bleibt die vertrauenswürdige Schicht; diese Datei füllt die produktspezifische Lücke, die MDM nicht sehen kann.

`signatureValid` ist der Report des Host über die zuletzt geladene Regeln-Datei. Ein kompromittiertes Host-Binary kann lügen. Release-Signierung und die ProgramData-ACL schützen das Binary; siehe `docs/security/least-privilege.md`.

### Retention und Löschung

- Jede Veröffentlichung ersetzt die Datei.
- `status.json` bleibt bis zur nächsten Veröffentlichung, bis der Nutzer sie löscht, das Profil entfernt wird oder der Host deinstalliert wird.
- Der Windows-Uninstaller entfernt das Status-Verzeichnis in jedem User-Profil.
- Die Extension selbst behält eine Kopie unter `pg_fleet_status` bis zur Deinstallation oder Löschung des lokalen Storage.
- Es gibt keine serverseitige Kopie und keinen automatischen Upload.

### Grenzen

- Erfordert den Native Messaging Host. Der browser-only Build kann die Datei nicht schreiben.
- Aktualisiert nur, solange das Browser-Profil läuft; eine Maschine, die den Browser nie startet, hat keinen Snapshot.
- Keine zentrale Aggregation, SIEM-Weiterleitung oder Alerting. Das ist separate Arbeit.
- Kein Tenant- oder Geräte-Identifikator in der Datei. Das MDM weiß bereits, welches Gerät und Profil es liest.
- `policyHash` ist ein Change-Detector, kein kryptographisch starker Policy-Digest.

### Tests

- `tests/shared/fleet-status.test.ts` — Whitelist, Enum- und Bereichsvalidierung, verworfene unbekannte Felder, Policy-Hash-Stabilität, Staleness.
- `tests/background/fleet-status.test.ts` — Sammlung aus Settings, Managed Policy, Cache, Sync-Log, Host-Health; lokale Veröffentlichung; Host-nicht-verfügbar-Pfad; keine Patterns im Snapshot.
- `native-messaging-host/fleet/status_test.go` — Validierung, atomares Schreiben, Berechtigungen, Verwerfen unbekannten Inhalts, überlanger Payload, Round Trip.
- `native-messaging-host/status_test.go` — `REPORT_STATUS` und `GET_STATUS`, Host-Zeitstempel, ungültiger Payload wird nicht geschrieben.
- `native-messaging-host/mdm/Get-PrivacyGuardrailStatus.ps1` — im Windows-Workflow mit frischen und veralteten Snapshots smoke-getestet.

## 3. Seiten-Schutzstatus und fail-closed

Das Content Script leitet einen Seiten-Schutzzustand ab und zeigt ihn im Status-Chip auf jeder unterstützten Seite. Derselbe Zustand beantwortet die `GET_PAGE_PROTECTION_STATE`-Abfrage des Popups indirekt über `composerMatch`.

### Zustände

| Level | Bedeutung | Konsequenz für den Nutzer |
|---|---|---|
| `protected` | Ein bekannter Composer wurde gefunden und die Detektionspipeline ist gesund | Pastes werden lokal geprüft, bevor sie die Seite erreichen |
| `degraded` | Schutz funktioniert mit Vorbehalt: generischer Composer, Local AI aus/fehlgeschlagen, wenig Speicher, CPU-Fallback oder Composer noch nicht verifiziert | Pastes werden weiterhin geprüft, aber mit reduzierter Abdeckung |
| `unprotected` | Die Extension ist deaktiviert, keine Message-Box gefunden oder fail-closed hat gerade einen Paste blockiert | Text wird nicht geprüft oder der Paste wurde verweigert |

### Ableitungsreihenfolge

`derivePageProtectionStatus` in `src/shared/page-protection-status.ts` wendet diese Reihenfolge an, erster Treffer gewinnt:

1. `enabled === false` → `unprotected` / `extension-disabled`.
2. Ein fail-closed Block geschah auf dieser Seite → `unprotected` / `paste-blocked`.
3. `composerMatch === 'none'` → `unprotected` / `composer-not-found`.
4. `composerMatch === 'generic'` → `degraded` / `generic-composer`.
5. Ein degradierter Modell- oder Speichergrund aus `deriveChipReason` → `degraded`.
6. `composerMatch === null` → `degraded` / `composer-unverified`.
7. Sonst → `protected`.

Eine deaktivierte Extension oder eine fehlende Message-Box rangiert vor jedem Modell- oder Speichergrund: Diese beschreiben reduzierte Erkennung, nicht einen fehlenden Guard.

Solange das einmalige kritische Local-AI-Modal aussteht, ist der Chip unterdrückt (`shouldSuppressPageChip`). Das Modal besitzt diese Oberfläche; ein grüner „Schutz aktiv“-Chip dahinter würde ihm widersprechen. Der Chip kehrt zurück, wenn das Modal geschlossen wird und der nächste Status eintrifft.

### Composer-Matching

`composerMatch` ist eines von:

| Wert | Quelle |
|---|---|
| `adapter` | Der Site-Adapter hat den Composer aufgelöst; der beabsichtigte Fall |
| `generic` | Der Adapter hat das Ziel nicht verbürgt, aber das Paste-Ziel ist ein plausibler Composer (textarea oder contenteditable); der Paste wird weiterhin geprüft |
| `none` | Keine Message-Box gefunden, und geprüfter Text hat womöglich kein Ziel |

Die `composer-not-found`-Warnung des Chips wird gelöscht, sobald ein späterer Lookup gelingt, auch ein Lookup, der durch einen Paste an eine andere Stelle der Seite ausgelöst wurde.

### Fail-closed

`failClosed` ist eine Managed-Policy-Option (Standard `false`), die den letzten Paste-Pfad schließt, den die Extension nicht prüfen kann:

- Ein Paste in ein Ziel, das der Adapter besitzt, wird normal geprüft.
- Ein Paste in einen plausiblen Composer wird über den generischen Pfad geprüft.
- Ein Paste in jedes andere **editierbare** Ziel (zum Beispiel ein bloßes `<input type="text">`) wird blockiert, wenn `failClosed` true ist: Das Event wird abgebrochen, der Chip zeigt `paste-blocked`, und es wird kein Text eingefügt.
- Ein Paste in ein nicht editierbares Element wird wie bisher ignoriert.

Fail-closed deckt Paste und Text-Drag-and-Drop auf nicht verifizierbaren editierbaren Zielen ab; Tippen nur über die optionale Typing-Review (Standard aus; ADR 0020). Es bleibt eine Gate-Aussage, keine nicht umgehbar-Aufsicht; siehe `docs/status/capability-matrix.md`.

Fail-closed gilt, sobald die Einstellungen (inklusive Managed Policy) geladen sind. Ein Paste in den ersten Momenten nach dem Seitenladen, bevor dieser Read abgeschlossen ist, folgt dem öffentlichen Default (`false`). Das Fenster ist kurz, und das Content Script hält erste Pastes bereits für den normalen Review-Pfad zurück, aber es ist eine echte Grenze und wird dokumentiert statt versteckt.

### Tests

- `tests/shared/page-protection-status.test.ts` — jedes Level und die Präzedenzreihenfolge.
- `tests/content/paste-interceptor.test.ts` — fail-closed blockiert ein unverifiziertes editierbares Ziel, lässt es bei aus durch, ignoriert nicht editierbare Ziele und prüft weiterhin einen plausiblen Composer.
- `tests/ui/page-status-chip.test.ts` — der Chip rendert Level und Text.
- `tests/shared/managed-policy.test.ts` — `failClosed` wird validiert und gelockt.

## 4. Enforcement-Modi und per-Site-Policy

Enforcement entscheidet, was passiert, wenn das Review-Overlay personenbezogene Daten erkennt. Der Standardmodus ist `assistive`; Managed Policy kann einen strengeren Modus locken und ihn pro Host überschreiben.

### Modi

| Modus | Verhalten |
|---|---|
| `assistive` | Prüfen, ersetzen oder das Original auf Anfrage einfügen. Aktuelles Beta-Verhalten. |
| `warn` | Prüfen, dann eine explizite Bestätigung verlangen, bevor das Original eingefügt wird. Abbrechen kehrt zum Review-Overlay zurück. |
| `block` | Nur Prüfen und Ersetzen. Der Original-Paste wird verweigert; das Abbrechen des Scans fügt ihn nie ein. |

Das Ersetzen erkannter Elemente durch Platzhalter ist in jedem Modus erlaubt. Der Modus gated nur den **Original**-Text.

### Severity-Locks für Firmenregeln

Von einem Administrator deployte Firmenregeln können eine Severity tragen (`high`, `medium` oder `low`). Seit 0.6.0 behandelt das Review-Overlay `high` als Policy: Der Span ist vorausgewählt und kann nicht abgewählt, umgetypt oder verworfen werden. Managed Policy `companySecrets.enforceSeverity` (`high`, der Standard, oder `medium`) erweitert die Sperre auf Medium-Severity-Regeln. Das Matching selbst ist unverändert — Severity wählt oder rankt nie Detektionen — und das Einfügen des Originaltexts bleibt der explizite Ausweg, vorbehaltlich der Modustabelle oben.

### Per-Site-Policy

```json
{
  "enforcementMode": "warn",
  "siteEnforcement": {
    "chatgpt.com": "block",
    "claude.ai": "warn",
    "gemini.google.com": "assistive"
  }
}
```

- Keys sind exakte kleingeschriebene Hostnamen; kein Schema, Pfad, Port oder Wildcard.
- `sub.chatgpt.com` und `evil-chatgpt.com` matchen nicht `chatgpt.com`.
- Unbekannte Hosts nutzen `enforcementMode`.
- Die Map wird per Policy ausgeliefert; die Options-Seite editiert nur den Standardmodus.

### Policy-Locking

Managed Policy gewinnt gegen lokale Einstellungen. Wenn `enforcementMode` policy-kontrolliert ist, ist das Options-Select deaktiviert und `saveSettings` verwirft lokale Writes darauf. `siteEnforcement` ist policy-only und hat keine lokale Kontrolle.

Signierte Policy-Bundles und Chrome Managed Policy fließen beide durch denselben Validator, daher kann auch ein signiertes Bundle den Modus locken.

### Audit

Overrides sind nur Audit-Metadaten:

| Grund | Wann |
|---|---|
| `review-paste-original` | Assistiv/Warn-Nutzer hat das Original aus dem Review-Overlay eingefügt |
| `review-empty-confirm` | Nutzer hat bestätigt, obwohl jedes Element ungeprüft war |
| `explicit-cancel-paste-original` | Nutzer hat nach Abbruch der Erkennung eingefügt |
| `enforcement-block` | Block-Modus verweigerte einen Original-Paste; Severity `critical` |

Das Audit-Event enthält Zählungen und einen festen Reason-Code, nie Text.

### Umfang und Grenzen

- Das ist eine clientseitige Kontrolle. Ein Nutzer kann tippen statt pasten, einen anderen Browser/ein anderes Profil nutzen oder die Extension deaktivieren. Der Block-Modus ist kein Netzwerk-DLP.
- Paste, Text-Drag-and-Drop und IME-Komposition werden durchgesetzt; Tippen nur über die optionale Typing-Review (Standard aus; ADR 0020); Datei-/Bild-Drops, Autofill, Diktat und programmatische Inserts bleiben offen; siehe `docs/status/capability-matrix.md`.
- `warn` nutzt ein lokales Modal; es verlangt keine zweite Person und kein Begründungsfeld. Override-mit-Begründung ist ein separates Feature (D9).
- Site-Matching ist nur exakter Host. Wildcards und Pfad-Scopes werden bewusst noch nicht unterstützt.
- Das Options-Select steuert den Standardmodus; Per-Site-Einträge sind nur über Managed Policy oder ein signiertes Bundle editierbar.

### Tests

- `tests/shared/enforcement.test.ts` — Default-/Site-Auflösung, Exact-Host-Matching, ungültige Maps, warn/block-Helfer.
- `tests/shared/managed-policy.test.ts` — Modus-Enum und Per-Site-Validierung.
- `tests/ui/overlay-cancel.test.ts` — Teardown-Verhalten der Overlay-Callbacks.
- `tests/content/*` — Paste-Review-Pfade (modusspezifisches Modal-Verhalten wird über die geteilten Helfer und die Content-Integration geübt).
