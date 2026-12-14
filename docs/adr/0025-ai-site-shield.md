<!-- doc-face: internal -->

# ADR 0025 — AI Site Shield: Enterprise-KI-Site-Blockliste über DNR, signierte Manifeste und Managed Policy

- **Status:** Vorgeschlagen (P0-Gate) — 2026-12-14
- **Datum:** 2026-12-14
- **Bezug:** [ADR 0010](0010-company-secret-packs.md) (PG-SIG-1) · [ADR 0002](0002-policy-distribution.md) · [ADR 0007](0007-audit-telemetry.md) · [ADR 0013](0013-doc-face-declaration.md) · [Regelverteilung](../security/rule-distribution.md) · [Regel-Signierung](../security/rule-signing.md) · [Kill-Switch](../security/kill-switch.md)
- **Ersetzt:** keines.

## Kontext

### 1. Aufgabe

Unternehmen wollen generative KI-Websites auf verwalteten Geräten sperren oder warnen. Die Extension erkennt heute Inhalte in unterstützten Chats und ersetzt personenbezogene Daten; sie hat keine KI-Site-Blockliste. Das Enterprise-Modul **AI Site Shield** soll 10.000–25.000 Domains zentral pflegen, ohne ein Extension-Release pro Listenänderung, ohne besuchte Domains zu speichern und ohne eine Live-API pro Navigation. Das P0–P2-Budget ist freigegeben.

### 2. Plattformgrenzen (geprüft 2026-12-14)

Geprüft gegen die offizielle Chrome-/Edge-Dokumentation und den Chromium-Quellcode:

| Plattformgrenze | Wert | Folge für dieses ADR |
|---|---|---|
| Statische Rulesets | max. 100 deklariert, 50 aktiviert; 30.000 statische Regeln garantiert, darüber globales Kontingent (`getAvailableStaticRuleCount()`) | Statische Rulesets sind kein Update-Kanal für eine gepflegte Liste |
| Dynamische Regeln | 30.000 sichere Regeln (Chrome/Edge 121+); 5.000 unsichere dynamische Regeln (redirect, modifyHeaders); 5.000 Session-Regeln | 10–25 Bündelregeln und wenige Session-Allow-Regeln passen; unter Chrome 121 ist das Limit kleiner, der Bedarf bleibt zweistellig |
| Regex-Regeln | 1.000 pro Typ, kompiliert < 2 KB | Domains nie als Regex; Pfade bevorzugt als `urlFilter` |
| `requestDomains` | kein dokumentiertes Maximum pro Regel; Subdomains matchen automatisch | 500–1.000 Domains pro Regel bündeln; live validieren (offen) |
| Host-Permissions | `block`/`allow` brauchen keine; Redirect auf ein Extension-Interstitial braucht Host-Permissions (praktisch `<all_urls>`) plus `web_accessible_resources`; `main_frame` muss explizit gelistet sein | Das Interstitial ist der Permission-Risikopfad |
| DNR-Grenze | DNR greift nicht auf Service-Worker-/CacheStorage-Antworten | Kein vollständiger Netzschutz; Bypass dokumentieren |

**Fazit der Prüfung:** 10.000–25.000 Domains passen für Block über `requestDomains`-Bündelung bequem (10–25 Regeln à 1.000). Das Interstitial-Redirect ist das Permission- und Rule-Budget-Risiko, nicht die Domainzahl.

### 3. Verteilung und Store

- **Edge ohne Store:** `ExtensionInstallForcelist`/`ExtensionSettings` plus signiertes CRX und `updates.xml`. Die Selbsthost-Dokumentation verlangt AD-joined oder Entra-hybrid Windows, während die `ExtensionSettings`-Dokumentation AD oder Azure AD nennt. **Entra-only-Join ist offen** und muss auf einem echten Intune-Gerät validiert werden; Fallback ist ein verstecktes Edge-Add-ons-Listing. Force-installierte Extensions können von Nutzern nicht deinstalliert werden.
- **Chrome Web Store:** Wird die Extension enterprise-only nie gelistet, gelten die Store-Policies nicht. Bei einem Listing gelten Single-Purpose-Policy (enterprise domain-published Extensions können ausgenommen sein; **schriftliche Bestätigung einholen**), Least-Permission-Review, ein Interstitial, das keine Browser-/OS-Warnung nachahmt, und die Einordnung, dass Logging/Übermittlung blockierter Domains als Browsing-Aktivität gilt.

## Entscheidung

### 1. Produktgrenze und Modus

- AI Site Shield ist ein **Enterprise-only-Modul** im Enterprise-Build der bestehenden Extension. Im MVP ist es nur über Managed Policy aktivierbar (`aiSiteShield.enabled`); lokale Einstellungen können es weder ein- noch ausschalten. Ohne Policy tut das Modul nichts.
- **Block und Warn** werden beide über einen DNR-Redirect auf ein Extension-Interstitial umgesetzt. `block` zeigt das Interstitial ohne Weiter; `warn` bietet ein Fortsetzen an und legt dafür eine **10-Minuten-Session-Allow-Regel** für den Host an. Eine reine `block`-Regel ohne Interstitial würde keine Host-Permission brauchen, zeigt aber nur die Browser-Fehlerseite.
- **Microsoft 365 Copilot ist standardmäßig erlaubt** (`m365Copilot: allow`); der Schalter `shield` lässt den Registry-Status für diese Ziele gelten. Der Consumer-Eintrag `copilot.microsoft.com` ist standardmäßig `warn`.
- `mode` ist die globale Aktion für Registry-Treffer. Ein Eintrag mit Status `warn` bleibt auch bei `mode: block` eine Warnung; `mode: warn` stuft Blöcke auf Warnen herab. Die exakte Auflösung zwischen `mode` und Registry-Status wird im Policy-Schema festgeschrieben und in V4 getestet.

### 2. Registry: Postgres als Quelle der Wahrheit

Die Blocklist-Registry ist ein Postgres-Dienst und die einzige Quelle für veröffentlichte Einträge.

- **Identität:** `(match_kind, match_value)` mit `match_kind` aus `registrable_domain`, `host`, `path`. `match_value` ist kanonisch: Domain lowercase und IDNA-konvertiert (A-Label, UTS #46), ohne Schema, Port oder Trailing Dot; Pfade beginnen mit `/`.
- **Kanonisierung und Ableitung:** Die Registrable Domain kommt aus der Public Suffix List **inklusive privater Sektion**. Die Präzedenz ist **path > host > registrable_domain**; die spezifischste Übereinstimmung einer URL gewinnt.
- **Shared-Hosting-Schutz:** Eine ganze geteilte Registrable Domain wird nie blockiert. Ist die Registrable Domain ein Shared-Hosting-Eintrag der privaten PSL-Sektion (z. B. `github.io`, `appspot.com`), sind nur `host`- oder `path`-Einträge zulässig.
- **Revisionen und Evidenz:** Einträge sind append-only. Jede Revision verweist auf Evidenz (Quelle, Abrufdatum, Notiz); es gibt kein Hard-Delete, nur `retired`. Eine Publikation referenziert einen eingefrorenen Satz von Revisionen und deren Manifest-Hash.
- **Review-Gates:** Nur geprüfte und freigegebene Einträge dürfen in eine Publikation. Die Zustände sind mindestens Entwurf, fachlich geprüft, freigegeben, veröffentlicht und zurückgezogen; ein Statuswechsel ist auditierbar.
- **Publikation und Rollback:** Die Publikationstabelle führt `feed_id`, `version`, `manifest_sha256`, `key_id`, `published_at` und Status. Ein Rollback erzeugt eine **neue höhere Version** mit dem Inhalt einer älteren Publikation; er zeigt nie eine alte Version wieder an.
- **Lizenz-Exporte:** Die Registry ist auch die Quelle für zwei Exporte: den **Subscription-Feed** und die **Kundenliste**. Beide sind nicht Teil des Blocklisten-Artefakts.

### 3. Artefakt: signiertes Manifest plus NDJSON-Listen

- **Kanonisches Manifest:** Das Manifest ist kanonisches JSON mit `schemaVersion`, `feedId`, `version`, `publishedAt`, `minExtensionVersion`, `ttlSeconds`, `counts`, `lists.full`/`lists.delta` (je `path`, `sha256`, `bytes`) und `previous`.
- **Signatur:** Die Detached-Signatur nutzt das bestehende **PG-SIG-1**-Format aus [ADR 0010](0010-company-secret-packs.md): Ed25519 über die **exakten Manifest-Bytes**, Header `PG-SIG-1 <keyId> <base64>`. Erneutes Serialisieren des JSON entwertet die Signatur. Der vertrauenswürdige Public Key liegt im Enterprise-Build; die Policy transportiert nur URLs.
- **Listen:** Voll- und Delta-Listen sind gzip-komprimierte NDJSON-Dateien mit einer Zeile pro Eintrag (kanonische Identität und Aktion). Ein Delta gilt nur, wenn die aktive Version der im Manifest genannten `previous`-Version entspricht; sonst wird die Voll-Liste geladen.
- **Pfade:** Listen liegen unter versionierten, unveränderlichen Pfaden (`/feeds/<feedId>/<version>/…`). Das Manifest liegt unter einer stabilen URL und antwortet mit **ETag**; unveränderte Listen werden dauerhaft gecacht.
- **Vorwärts-Rollback:** `version` ist strikt monoton. Ein Rollback ist eine neue, höhere Version mit älterem Inhalt; die Extension akzeptiert nie eine Version, die nicht größer als die aktive ist.
- **Verifikation vor dem Tausch:** Die Extension prüft `keyId` gegen den Fingerprint des vertrauenswürdigen Keys, `minExtensionVersion`, `version > active`, SHA-256 und Byte-Größe jeder Liste sowie die `counts` nach dem Entpacken. Jeder Fehler behält den Last Known Good (LKG).

### 4. Extension-Laufzeit

- **Sync:** Ein nächtlicher **Einmal-Alarm** mit **frischem 0–2-Stunden-Jitter** pro Lauf (kein fester Periodenwert), damit eine Flotte nicht gleichzeitig synchronisiert. `syncIntervalMinutes` aus der Policy überschreibt das Intervall; der Jitter bleibt.
- **Staging:** Manifest und Listen werden zuerst in IndexedDB gestaged und verifiziert; erst danach wird der aktive Zeiger getauscht. Der alte Stand bleibt bis zum erfolgreichen Tausch erhalten.
- **Atomares Anwenden:** DNR-Regeln werden mit einem einzigen `updateDynamicRules({ removeRuleIds, addRules })` ersetzt. Es gibt keinen Zwischenzustand mit halb angewendeter Liste.
- **LKG statt Fail-closed:** Nach Ablauf von `ttlSeconds` bleibt die letzte gültige Liste aktiv und wird in der UI als **stale** markiert. Es gibt weder ein stilles Leeren noch ein Blockieren aller Ziele.
- **Keine Hostname-Speicherung:** Die Extension speichert keine besuchten Hostnames, URLs oder Seitentitel. Die Blockliste selbst liegt in IndexedDB und in den vom Browser verwalteten DNR-Regeln. Vorgesehene Audit-Events sind metadata-only (Version, Zähler, Alter, Modus, Ergebnis), z. B. `aiSiteShield.feed.applied`, `aiSiteShield.feed.stale`, `aiSiteShield.feed.rejected`, `aiSiteShield.policy.invalid`.
- **Status-UI und Interstitial:** Die Optionsseite zeigt aktive Version, `publishedAt`, Stale-Alter, Zähler, letzten Fehler und Modus. Das Interstitial ist eine `web_accessible_resources`-Seite; es zeigt Organisation und Modus, in `warn` zusätzlich ein Fortsetzen, und **ahmt keine Browser-/OS-Warnung nach**. Der Zielhost kann aus der laufenden Navigation angezeigt, aber nicht gespeichert werden.
- **DNR-Compiler:** Einträge werden nach Aktion und Match-Typ gruppiert. `registrable_domain`-Einträge werden in `requestDomains`-Bündeln à 500–1.000 zusammengefasst; `host`- und `path`-Einträge brauchen eigene Bedingungen. `requestDomains` matcht Subdomains automatisch, daher ist die exakte Host-Semantik offen. Domains werden nie als Regex kompiliert; Pfade nutzen `urlFilter`.

### 5. Managed Policy `aiSiteShield`

Beispiel:

```json
{
  "aiSiteShield": {
    "enabled": true,
    "blocklistUrl": "https://rules.example.com/ai-site-shield/manifest.json",
    "signatureUrl": "https://rules.example.com/ai-site-shield/manifest.json.sig",
    "mode": "block",
    "allowlist": ["allowed.example.com"],
    "customBlocklist": ["blocked.example.com"],
    "m365Copilot": "allow",
    "syncIntervalMinutes": 1440
  }
}
```

- **Alles-oder-nichts:** Ein einziges ungültiges Feld lehnt das gesamte `aiSiteShield`-Objekt ab. Es wird nichts teilweise angewendet; die letzte gültige Policy bleibt aktiv, und ein metadata-only Event zeichnet die Ablehnung auf. Beide URLs sind absolute `https://`-URLs und werden nur gemeinsam akzeptiert.
- **Präzedenz:** `killSwitch` > `customBlocklist` > Tenant-`allowlist` > `m365Copilot` > Registry-Status. Die Quellen-Präzedenz gilt vor der Match-Tiefe; innerhalb einer Quelle gewinnt `path` vor `host` vor `registrable_domain`.
  - `killSwitch: true` deaktiviert das Modul und entfernt seine DNR-Regeln.
  - Ein Custom-Blocklist-Treffer blockiert, auch wenn eine Allowlist oder M365-Regel passt.
  - Ein Tenant-Allowlist-Treffer erlaubt, auch wenn M365 `shield` oder die Registry blockt.
  - `m365Copilot: allow` erlaubt M365-Ziele; `shield` lässt den Registry-Status gelten.
- `allowlist` und `customBlocklist` werden mit derselben Kanonisierung wie die Registry behandelt.

## Abwägungen

- **Branded Interstitial gegen breite Host-Permission:** Das Interstitial erklärt die Sperre, ermöglicht Warnen mit Fortsetzen und ist die einzige Möglichkeit für einen 10-Minuten-Allow. Der Preis ist eine praktisch universelle Host-Permission. Die Alternative ohne Permission ist nur die Browser-Fehlerseite.
- **Dynamische Regeln gegen statisches Ruleset:** Dynamische Regeln erlauben Listenupdates ohne Extension-Release, verbrauchen aber das geteilte dynamische Kontingent. Bei 10–25 Bündelregeln ist der Verbrauch klein; ein statisches Ruleset wäre an Releases und das globale statische Kontingent gebunden.
- **Bündelung gegen exakte Regeln:** `requestDomains`-Bündelung ist billig, matcht aber Subdomains. Für Registrable-Domain-Einträge ist das gewünscht; für Host-Einträge braucht der Compiler eine exakte Bedingung. Pro-Host-Redirect-Regeln würden außerdem das 5.000-Limit der unsicheren dynamischen Regeln sprengen.
- **LKG gegen Fail-closed:** Eine veraltete Liste weiter anzuwenden hält den Schutz aufrecht, kann aber inzwischen erlaubte Ziele weiter blocken. Fail-closed bei Stale würde alle Ziele sperren; das ist für einen Browser unbrauchbar. Der Stale-Badge macht den Zustand sichtbar.
- **Serverseitige Registry gegen lokale Liste:** Eine zentrale Registry ermöglicht Review, Evidenz und Lizenz-Exporte, erzeugt aber einen Betriebsdienst mit Signatur-Custody und Verfügbarkeitsrisiko. Die Extension bleibt beim Ausfall auf dem LKG.
- **Warnen mit Session-Allow gegen harten Block:** Der 10-Minuten-Allow senkt Supportfälle und Fehlblockungen, öffnet aber ein bewusstes Bypass-Fenster. Der Block-Modus bleibt für Kunden ohne dieses Fenster.

## Verworfene Alternativen

- **DNS, Proxy oder Hosts-Datei:** Außerhalb des Browsers, ohne Interstitial pro Nutzer, ohne Warn-Fortsetzen und ohne Managed-Policy-Status; erzeugt eine Netzabhängigkeit und ist kein Feature dieser Extension.
- **Nur statisches Ruleset:** Jede Listenänderung bräuchte ein Extension-Release; das statische Kontingent ist global geteilt.
- **Nur Content-Script-Overlay:** Die Seite ist bereits geladen; ein Overlay verhindert keine Nutzung und ist entfernbar.
- **Block ohne Interstitial:** Zeigt nur die Browser-Fehlerseite, ohne Organisationskontext und ohne Warnpfad.
- **Live-API aus der Extension pro Navigation:** Überträgt Ziel-Domains an einen Server, ist langsam, offline unbrauchbar und verschiebt die Entscheidung in eine Verfügbarkeitsabhängigkeit.
- **Pro-Host-Regeln:** 10.000–25.000 Redirect-Regeln überschreiten das 5.000-Limit der unsicheren dynamischen Regeln; die Bündelung ist notwendig.
- **Fail-closed bei veralteter Liste:** Sperrt alle Ziele, bis die Liste frisch ist, und ist im Browser nicht nutzbar.
- **Besuchte Domains speichern:** Widerspricht der Privacy Boundary und ist für die Funktion nicht nötig.

## Konsequenzen

- **Permissions:** Der Enterprise-Build braucht für das Interstitial praktisch `<all_urls>` plus `web_accessible_resources`. Die Berechtigung dient nur dem Redirect und der Blocklisten-Anfrage, nicht dem Lesen von Seiteninhalten; DNR selbst braucht für `block`/`allow` keine Host-Permission.
- **Distribution:** Der MVP hängt an Managed Policy und MDM. Edge-Force-Install ist der primäre Weg; das Entra-only-Deployment und ein CWS-Listing sind offen.
- **Betrieb:** Die Registry wird ein Dienst mit Postgres, Review, Evidenzpflege, Signatur-Custody, Key-Rotation und Publikations-Rollback. Das P0–P2-Budget ist freigegeben.
- **Grenzen:** DNR greift nicht auf Service-Worker-/CacheStorage-Antworten; andere Browser, unmanaged Profile und nicht gelistete Domains bleiben erreichbar. Das Modul ist kein Netzwerk-DLP.
- **Datenschutz:** Keine Speicherung besuchter Hostnames; Audit und Status sind metadata-only. Der Blocklisten-Abruf offenbart dem Endpunkt IP und Timing, wie bei jedem HTTPS-Fetch; ein kundenkontrollierter Endpunkt ist zu wählen.
- **Store und Claims:** Ein Listing verlangt eine bestätigte Einordnung und ein Interstitial ohne Browser-Nachahmung. Es gibt keine Aussage über Vollständigkeit der Blockliste.

## Verifikationsplan

| ID | Prüfung | Methode | Exit-Kriterium | Status |
|---|---|---|---|---|
| V1 | `requestDomains`-Bündelung | Spike-Extension mit 500 und 1.000 Domains pro Regel, 10–25 Regeln | `updateDynamicRules` akzeptiert; erwartete Hosts werden umgeleitet; keine unerwartete Übermatchung | offen |
| V2 | Interstitial block/warn | `main_frame`-Redirect auf WAR mit Host-Permission; Session-Allow | Kein Redirect-Loop; Warn-Allow greift 10 Minuten; Allowlist wird nicht umgeleitet | offen |
| V3 | Manifest-Pipeline | Signieren exakter Bytes, Hash-/Count-Prüfung, Delta, 304, Rollback | Nur verifizierte, neuere Manifeste werden aktiv; LKG bleibt bei jedem Fehler | offen |
| V4 | Policy-Validierung | Matrix gültiger/ungültiger `aiSiteShield`-Objekte und Präzedenzfälle | Ein ungültiges Feld lehnt alles ab; Präzedenz entspricht Abschnitt 5 | offen |
| V5 | Edge-Force-Install | Intune auf Entra-only-Gerät mit `ExtensionSettings`/Forcelist | Extension installiert, erhält die Policy und ist nicht deinstallierbar | offen |
| V6 | CWS-Einordnung | Schriftliche Bestätigung für enterprise domain-published Extension; Review-Simulation | Einordnung bestätigt oder Listing-Pfad verworfen | offen |
| V7 | Ed25519-WebCrypto | Feature-Test auf der Chrome-Untergrenze | Signaturprüfung verfügbar oder Mindestversion/Fallback entschieden | offen |
| V8 | Datenschutz | IndexedDB, Cache und Audit nach Block/Warn inspizieren | Keine besuchten Hostnames gespeichert; Audit metadata-only | offen |

## Offene Punkte

| ID | Frage | Empfehlung | Blockiert |
|---|---|---|---|
| O1 | Entra-only-Edge-Deployment | Auf echtem Intune-Gerät validieren; Fallback verstecktes Edge-Add-ons-Listing | Verteilung |
| O2 | `requestDomains`-Maximum pro Regel | 500–1.000 im Live-Spike; Chunk-Größe aus V1 übernehmen | DNR-Compiler |
| O3 | CWS-Single-Purpose-Ausnahme | Schriftliche Bestätigung vor einem Listing | Distribution |
| O4 | Ed25519-WebCrypto auf der Chrome-Untergrenze | Feature-Test; sonst Mindestversion anheben oder WASM-Verifier | Signaturprüfung |
| O5 | Exakte Host-Semantik | `requestDomains` matcht Subdomains; Rule-Shape für `host` in V1 festlegen | Registry/Compiler |
| O6 | Pfad-Regelbudget | Pfade nur für Shared Hosting und hohen Blockwert; `urlFilter` statt Regex | Compiler |
| O7 | Key-Custody und Rotation | Key-Ring im Build, Offline-Signierung, dokumentierter Rollover | Publikation |

## Was diese ADR nicht entscheidet

- Die konkrete DNR-Regelform und den Compiler (O5, O6).
- Die Registry-Oberfläche und den Review-Workflow; eine Verwaltungskonsole ist [ADR 0022](0022-administration-console.md) vorbehalten.
- TTL-, Stale- und Sync-Defaults im Policy-Schema.
- Preis-, Lizenz- und Vertriebsmodell.
- Ob eine Consumer-Variante von AI Site Shield entsteht.
