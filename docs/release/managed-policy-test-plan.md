# Managed Policy — manueller Testplan für echtes Chrome

| Feld | Wert |
|---|---|
| Datum | 2026-11-26 |
| Bezug | PR #175, Issues #15 (P0-02) und #16 (P0-03) |
| Ziel | Nachweisen, dass Enterprise-Policy im echten Chrome ankommt, Vorrang hat und gelockt ist |
| Voraussetzung | Enterprise-Build, Chrome/Edge Desktop, ein Testprofil ohne andere Policies |

## Warum dieser Testplan

Die Unit-Tests prüfen Validierung, Merge und Locks isoliert. Sie können drei Dinge nicht beweisen:

1. **Chrome akzeptiert das Schema.** Ein ungültiges `storage.managed_schema` führt dazu, dass Chrome die Policy gar nicht ausliefert — die Extension sieht dann einfach keine Werte, ohne dass ein Test fehlschlägt.
2. **Die Policy erreicht den richtigen Namespace.** Managed Storage läuft über `3rdparty.extensions.<extension-id>`, nicht über `ExtensionSettings`.
3. **Die Sperre hält im echten Renderer.** Content Script, Service Worker und UI sind getrennte Kontexte; nur ein Test im Browser zeigt, dass alle denselben Stand sehen.

Der kritischste Punkt ist **Test 1**. Er ist inzwischen entschieden und verifiziert:

- Chromes Schema-Parser (`components/policy/core/common/schema.cc`) akzeptiert für `type` nur einen String. Typ-Arrays wie `["integer", "null"]` sind ungültig, `null` ist kein Typ, und `enum` darf nur Werte des deklarierten Typs enthalten.
- Zusätzlich erlaubt Chrome nur eine enge Attribut-Teilmenge: kein `default`, kein `minLength`/`maxLength`, `minimum`/`maximum` nur bei `integer`, `additionalProperties` nur als Schema-Objekt.
- Das Schema wurde entsprechend korrigiert. `localAiUnloadTimeoutMs` ist jetzt ein Integer-Enum ohne `null`.
- Verifiziert am 2026-11-26 mit Chromium 156 (Linux-Container): Die Extension lädt, `chrome.storage.managed.get(null)` liefert `{ enabled: false, minConfidence: 0.9, localAiUnloadTimeoutMs: 600000 }`. Mit dem alten Schema lädt die Extension gar nicht.

## Verifizierter Nachweis (Linux-Container)

Der Nachweis läuft ohne root und ohne Systemänderung:

```bash
# 1. Enterprise-Build
npm run build:ext:enterprise

# 2. Extension-ID für den Container-Pfad /ext/dist berechnen
node -e 'const c=require("crypto");const h=c.createHash("sha256").update("/ext/dist").digest();let s="";for(let i=0;i<16;i++){s+=String.fromCharCode(97+(h[i]>>4))+String.fromCharCode(97+(h[i]&15))}console.log(s)'

# 3. Policy schreiben (ID einsetzen)
mkdir -p /tmp/pg-policy
cat > /tmp/pg-policy/pg.json <<'JSON'
{"3rdparty":{"extensions":{"<ID>":{"enabled":false,"minConfidence":0.9,"localAiUnloadTimeoutMs":600000}}}}
JSON

# 4. Chromium-Container mit socat für CDP
#    (Chromium bindet DevTools nur an 127.0.0.1 im Container)
#    Dockerfile: debian:bookworm-slim + chromium + socat
#    Entrypoint: chromium ... --remote-debugging-port=9222 & socat TCP-LISTEN:9223,fork TCP:127.0.0.1:9222 &

docker run -d --name pg-chrome --rm \
  -v "$PWD/dist:/ext/dist:ro" \
  -v /tmp/pg-policy:/etc/chromium/policies/managed:ro \
  -p 9338:9223 pg-chromium-test

# 5. Über CDP im Service Worker lesen
curl -s http://127.0.0.1:9338/json/list
# Runtime.evaluate im Target background/service-worker.js:
#   await chrome.storage.managed.get(null)
```

Ergebnis:

```json
{ "enabled": false, "minConfidence": 0.9, "localAiUnloadTimeoutMs": 600000 }
```

Gegenprobe mit dem alten Schema (`"type": ["integer","null"]`) im selben Container: Die Extension erscheint überhaupt nicht in der Target-Liste. Ein ungültiges Schema verhindert also nicht nur die Werte, sondern das Laden der Extension.

Damit sind **Test 1 und Test 10** für Chromium belegt. Die manuellen Tests auf macOS/Windows bleiben für den Pilot nötig, weil dort Policy-Pfad und Verteilung hinzukommen.

### Automatisierte UI-Prüfung (Chromium 156)

Im selben Container, mit Policy `enabled: false`, `minConfidence: 0.9` und lokal `enabled: true`, `minConfidence: 0.3`:

| Test | Beobachtung | Ergebnis |
|---|---|---|
| 3 — Vorrang | Slider zeigt 90 (`0.90`), lokal steht `minConfidence: 0.3` | bestanden |
| 4 — Locks | Slider disabled; Banner nennt „Master protection“ und „Minimum confidence“ | bestanden |
| 5 — Roh-Write | `pg_settings` lokal auf 0.3/`enabled: true` gesetzt; effektiv bleibt 0.90/disabled | bestanden |
| 8 — Entfernen | Policy gelöscht, gleiches Profil: Slider 30, nicht disabled, kein Banner | bestanden |

**Automatisiert nachgewiesen:** Test 6 läuft jetzt als exakt-origin Fixture in echtem Chromium (`tools/test6/`, `npm run test:test6`). Die echte ChatGPT-DOM und ein angemeldetes Konto bleiben Teil der manuellen Smoke-Checkliste.

## Voraussetzungen

| Punkt | Wert |
|---|---|
| Build | `npm run build:enterprise` (enthält WASM; alternativ `npm run build:ext:enterprise`) |
| Ladepfad | `dist/` als unpacked extension |
| Chrome | Desktop Stable, Version ≥ 111 |
| Profil | frisches Testprofil, keine anderen Extension-Policies |
| Rechte | Admin/root für Policy-Datei bzw. Registry |

### Extension-ID

Der Enterprise-Build ist **keyless** (`manifest.enterprise.json` hat keinen
`key`; der Build entfernt den geerbten Public-`key`). Deshalb ist seine ID nicht
durch einen Manifest-`key` festgelegt: als unpacked Extension leitet Chrome sie
aus dem Ladepfad ab (sie kann je Maschine/Pfad variieren), und aus dem Chrome
Web Store erhält er die vom Store vergebene Item-ID (bestehender Entwurf
`ebpchenpepepljlgohbjljiiaddmhkbm`). Die ID für Policy und Allowlist muss daher
aus `chrome://extensions` bzw. dem Store-Dashboard/URL abgelesen werden.
`npm run check:extension-id` prüft den Public-`key` (`gpjh...`) und stellt
sicher, dass der Enterprise-Manifest kein `key` enthält.

Die Beispiel-ID `kbjpjdaankeccmhcpkcleimcmhlahhlk` in den Beispielen unten ist
die frühere key-basierte Local/Development-ID und gilt nur für Legacy-keyed-
Builds; setze stattdessen die tatsächliche installierte ID ein.

> Die ID einer unpacked Extension ohne `key` leitet sich aus dem Pfad ab. Der
> keyless Enterprise-Build nutzt genau dieses Verhalten.

## Policy-Format

Managed Storage wird über den Namespace `3rdparty.extensions.<ID>` gesetzt. Die Werte sind die Schlüssel aus `schemas/managed-policy.json`.

### Linux (empfohlen für den Test)

Datei: `/etc/opt/chrome/policies/managed/privacy-guardrail-test.json`
Für Chromium: `/etc/chromium/policies/managed/privacy-guardrail-test.json`

```json
{
  "3rdparty": {
    "extensions": {
      "kbjpjdaankeccmhcpkcleimcmhlahhlk": {
        "enabled": false,
        "minConfidence": 0.9,
        "sensitivityMode": "global",
        "identityVaultEnabled": true,
        "defaultReplacementMode": "placeholder",
        "theme": "dark",
        "localAiUnloadTimeoutMs": 600000,
        "companySecrets": {
          "enabled": true,
          "syncIntervalMinutes": 60,
          "fallbackToCache": true,
          "maxCacheAgeHours": 24,
          "baseline": "core10",
          "rules": [
            {
              "id": "550e8400-e29b-41d4-a716-446655440000",
              "pattern": "PRJ-[A-Z]{3}",
              "entityType": "PROJECT_CODE",
              "replacementTemplate": "ANON_PROJECT_$1",
              "priority": 150,
              "enabled": true,
              "source": "intune",
              "version": 1
            }
          ]
        }
      }
    }
  }
}
```

### macOS

Datei: `/Library/Managed Preferences/<login>/com.google.Chrome.plist` (root bzw. MDM erforderlich)

```xml
<key>3rdparty.extensions.kbjpjdaankeccmhcpkcleimcmhlahhlk.enabled</key>
<false/>
<key>3rdparty.extensions.kbjpjdaankeccmhcpkcleimcmhlahhlk.minConfidence</key>
<real>0.9</real>
<key>3rdparty.extensions.kbjpjdaankeccmhcpkcleimcmhlahhlk.localAiUnloadTimeoutMs</key>
<integer>600000</integer>
```

Für `null` und verschachtelte Objekte ist die plist-Darstellung tückisch. Wenn `chrome://policy` die Werte nicht zeigt, nimm Linux oder Windows.

### Windows

Registry: `HKLM\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\kbjpjdaankeccmhcpkcleimcmhlahhlk`

```powershell
$id = "kbjpjdaankeccmhcpkcleimcmhlahhlk"
$base = "HKLM:\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\$id"
New-Item -Path $base -Force | Out-Null

New-ItemProperty -Path $base -Name "enabled" -Value "false" -PropertyType String -Force
New-ItemProperty -Path $base -Name "minConfidence" -Value "0.9" -PropertyType String -Force
New-ItemProperty -Path $base -Name "localAiUnloadTimeoutMs" -Value "600000" -PropertyType String -Force
New-ItemProperty -Path $base -Name "companySecrets" `
  -Value '{"enabled":true,"syncIntervalMinutes":60,"fallbackToCache":true,"maxCacheAgeHours":24}' `
  -PropertyType String -Force
```

`3rdparty` ist **keine ADMX-Policy**. Intune kann sie nicht über den normalen ADMX-Katalog setzen, sondern braucht ein Platform Script oder einen Custom-OMA-URI, der diese Registry-Werte schreibt.

> Der Pfad in `docs/DEPLOYMENT_B2B.md` (`...~Extensions/{ID}/companySecrets`) zeigt auf `ExtensionSettings` und damit auf Installation/Permissions, nicht auf Managed Storage. Vor dem Pilot korrigieren.

### Policy neu laden

Nach jeder Änderung: `chrome://policy` → **Reload policies**. Ein Neustart ist nicht nötig, ein Tab-Reload auch nicht.

## Testfälle

### Test 0 — Ausgangszustand ohne Policy

**Vorgehen**

1. Policy-Datei entfernen bzw. Registry-Zweig löschen.
2. `chrome://policy` → Reload policies.
3. Service-Worker-Konsole der Extension öffnen (`chrome://extensions` → Details → Service Worker).
4. Dort ausführen:

```js
await chrome.storage.managed.get(null)
```

**Erwartung:** `{}`. Options-Seite zeigt keinen Enterprise-Hinweis.

**Warum:** Ohne diesen Nullzustand lässt sich später nicht unterscheiden, ob eine Änderung von der Policy oder von einem alten Testrest kommt.

### Test 1 — Chrome akzeptiert das Schema (kritisch für Punkt 3)

**Vorgehen**

1. Policy aus dem Beispiel setzen, inklusive `"localAiUnloadTimeoutMs": 600000`.
2. `chrome://policy` → Reload policies.
3. Auf der Seite nach dem Namespace `3rdparty.extensions.<ID>` suchen.
4. Die Service-Worker-Konsole erneut öffnen und `await chrome.storage.managed.get(null)` ausführen.

**Erwartung**

- `chrome://policy` listet die Werte unter dem Namespace.
- Keine Meldung über ein ungültiges Schema.
- `chrome.storage.managed.get(null)` liefert mindestens `enabled`, `minConfidence`, `companySecrets`.
- `localAiUnloadTimeoutMs` ist als `600000` enthalten.

**Wenn es fehlschlägt**

| Beobachtung | Bedeutung |
|---|---|
| Namespace fehlt komplett | Policy-Pfad falsch (ExtensionSettings statt 3rdparty) oder ID falsch |
| Namespace da, aber leer | Schema wurde abgelehnt — Chrome liefert keine Werte |
| Fehlermeldung zu einem Attribut | Ein Schlüssel ist für Chromes Teilmenge nicht erlaubt (siehe Warum-Abschnitt) |

**Bereits behoben:** Das Schema verwendet nur noch Chromes erlaubte Attribute. Typ-Arrays, `default`, `minLength`/`maxLength`, `minimum`/`maximum` auf `number` und `additionalProperties: false` sind entfernt. Die Gegenprobe mit dem alten Schema hat gezeigt, dass die Extension damit gar nicht mehr lädt.

**Warum das der wichtigste Test ist:** Er entscheidet, ob die Funktion auf echten Geräten überhaupt Werte erhält.

### Test 2 — Werte kommen an und werden validiert

**Vorgehen**

1. Service-Worker-Konsole: `await chrome.storage.managed.get(null)`.
2. Options-Seite öffnen.

**Erwartung**

- `enabled: false`, `minConfidence: 0.9`, `companySecrets` mit den vier Feldern.
- Options-Seite zeigt „Managed by your organization“ und listet die gelockten Felder.
- Keine Einträge unter „rejected values“.

### Test 3 — Vorrang managed > local > defaults

**Vorgehen**

1. Policy setzt `enabled: false`, `minConfidence: 0.9`.
2. In den Options lokal `enabled` einschalten und die Sensitivität auf einen anderen Wert ziehen (die Controls sind gelockt; falls nicht, Test 4 ist fehlgeschlagen).
3. Service Worker: `await chrome.storage.local.get('pg_settings')` prüfen.

**Erwartung**

- Effektiv gilt `enabled: false` und `0.9`.
- In `pg_settings` steht lokal weiterhin der alte lokale Wert; die Policy überschreibt ihn beim Laden.
- Ein Paste auf ChatGPT wird nicht geprüft.

### Test 4 — Controls sind deaktiviert

**Vorgehen**

1. Options-Seite und Popup öffnen.

**Erwartung**

| Feld | Deaktiviert |
|---|---|
| `enabled` | Master-Toggle im Popup-Header |
| `nerProvider` / `nerModel` | Local-AI-Checkbox, Modellauswahl, Retry |
| `minConfidence` / `groupThresholds` / `sensitivityMode` | Sensitivitäts-Slider und Modus |
| `groupsEnabled` | Kategorie-Chips, Regel-Toggles, „Restore defaults“ |
| `identityVaultEnabled` / `defaultReplacementMode` | Vault-Toggle und Modus |
| `clipboardInterceptEnabled` | „Intercept copy“ |
| `skipCodeBlocks` | Code-Blocks-Toggle |
| `failClosed` | Kein lokales Control; Policy blockiert Pastes, wenn die Nachrichtenbox nicht verifiziert ist |
| `killSwitch` | Kein lokales Control; Policy deaktiviert Detection und leert die Company-Regeln |
| `companySecrets.rulesUrl` / `rulesSignatureUrl` | Optionales HTTPS-Paar; der NMH lädt und verifiziert das signierte Bundle |
| `companySecrets.rules[].customEntityType` | Optionales Label für `CUSTOM_SECRET`; Platzhalter und Diagnose zeigen es |
| `siem.enabled` / `siem.authMode` | Read-only SIEM-Status-Card; Policy sperrt Weiterleitung und Modus. Nur `enabled`/`authMode` sind Schema-Felder (ADR 0021 §2); `endpoint`/`authToken` sind host-lokal und werden als unbekannte Policy-Schlüssel abgelehnt |
| `enforcementMode` / `siteEnforcement` | Default- und Host-Modus; `block` verhindert Original-Paste, `warn` verlangt Bestätigung |
| Bypass-Pfade | Paste/Drop/IME/Kontextmenü werden geprüft; Tippen bleibt außerhalb des Scopes |
| `customSites` | Zusätzliche Hosts; pro Origin einmalige Freigabe in den Options, dann dynamische Registrierung |
| Adapter-Health | Jede Site meldet lokal, ob der Composer-Selektor noch greift; fehlend = Warnung |
| `auditEnabled` / `auditRetentionDays` / `auditMaxEntries` | Audit-Card; Policy kann Log, Aufbewahrung und Obergrenze sperren |
| `vaultAutoLockMinutes` | Vault-Card; Policy kann den Idle-Auto-Lock sperren |
| `cancelDetectionBehavior` | Auswahl |
| `debug` | Debug-Toggle |
| `allowlist` / `blocklist` | Eingabe, Add, Entfernen |

### Test 5 — Lokale Schreibversuche werden verworfen

**Vorgehen**

1. Policy `enabled: false` (gelockt).
2. Options: versuchen, `enabled` einzuschalten.
3. Danach `await chrome.storage.local.get('pg_settings')` prüfen.

**Erwartung:** Der lokale Wert bleibt unverändert; effektiv bleibt `enabled: false`. Ein Reload der Options-Seite zeigt keinen Drift.

### Test 6 — Content Script hält die Policy auch nach einem Roh-Schreibvorgang (Regressionstest für den Blocker)

**Vorgehen**

1. Policy `enabled: false` setzen, `chrome://policy` neu laden.
2. Einen ChatGPT-Tab öffnen, Service-Worker-Konsole:
```js
const current = (await chrome.storage.local.get('pg_settings')).pg_settings;
await chrome.storage.local.set({ pg_settings: { ...current, enabled: true } });
```
3. Im ChatGPT-Tab prüfen: Status-Chip, Paste-Verhalten, Konsole.

**Erwartung**

- Der Tab bleibt bei „disabled“; der Paste wird nicht geprüft.
- Der Roh-Schreibvorgang löst im Content Script ein `loadSettings()` aus, das die Policy erneut anwendet.

**Warum:** Genau diese Lücke hat der Review gefunden. Ein Test, der nur die Options-Seite prüft, hätte sie nicht erkannt.

**Automatisierter Nachweis (2026-11-26)**

```bash
npm run build:ext:enterprise
npm run test:test6
```

Der Runner startet Debian/Chromium in Docker, serviert eine synthetische Seite
unter `https://chatgpt.com/`, mountet die Policy und führt die Schritte oben
über CDP aus. Er prüft Chip, Managed Policy, lokalen Roh-Write und
Paste-Verhalten.

Ergebnis:

```text
PASS Test 6
  chip before : Protection is off
  chip after  : Protection is off
  local raw write: enabled=true, minConfidence=0.31
  managed policy: enabled=false
  paste: prevented=false, observedPrevented=false
```

Grenze: Die Seite ist eine Fixture am exakten Origin, nicht die echte
ChatGPT-DOM. Ein Smoke-Test auf einem echten Konto bleibt empfohlen.

### Test 7 — Policy-Änderung im laufenden Betrieb

**Vorgehen**

1. Tab mit ChatGPT offen lassen.
2. Policy von `enabled: false` auf `true` ändern.
3. `chrome://policy` → Reload policies.
4. Ohne Tab-Reload beobachten.

**Erwartung:** Der Tab übernimmt den neuen Stand (Chip, Verhalten) innerhalb weniger Sekunden. Kein Browser-Neustart nötig.

### Test 8 — Policy entfernen

**Vorgehen**

1. Policy-Datei/Registry-Zweig entfernen, `chrome://policy` neu laden.
2. Options und Tab prüfen.

**Erwartung**

- Enterprise-Hinweis verschwindet.
- Controls werden wieder bedienbar.
- Werte fallen auf die lokalen Einstellungen zurück, danach auf Defaults.
- Ein lokaler Wert, der während der Policy gesetzt wurde, ist wieder wirksam.

### Test 9 — Ungültige Policy

**Vorgehen**

1. `minConfidence: 9` setzen.
2. Zusätzlich einen unbekannten Schlüssel `"banana": true` setzen.
3. `chrome://policy` neu laden.

**Erwartung**

- Chrome lehnt die Werte über das Schema ab (oder liefert sie nicht aus).
- Die Extension zeigt keine falschen Werte; gültige Felder bleiben wirksam, wenn Chrome sie noch liefert.
- Die Unit-Tests decken den Fall ab, dass die Extension selbst ungültige Werte sieht (`tests/shared/managed-policy.test.ts`).

**Hinweis:** Chromes Schema-Validierung greift vor unserer Validierung. Der manuelle Test prüft daher vor allem, dass ein kaputtes Rollout nicht still das ganze Policy-Set ersetzt.

### Test 10 — Local-AI-Timeout als Integer-Enum (Punkt 3)

**Vorgehen**

1. Policy mit `"localAiUnloadTimeoutMs": 600000` setzen.
2. `chrome://policy` neu laden.
3. Options-Seite: „Unload after inactivity“ prüfen.
4. Service Worker: `(await chrome.storage.managed.get(null)).localAiUnloadTimeoutMs`.

**Erwartung**

- Der Wert ist `600000`.
- Die Auswahl steht auf „10 minutes“ und ist deaktiviert.
- Ein Policy-Wert `null` ist nicht möglich: Chrome kennt keinen `null`-Typ, und `enum` darf nur Werte des deklarierten Typs enthalten.

**Bedeutung für den Betrieb:** Soll der Runtime für die Browser-Session geladen bleiben, wird die Policy **nicht gesetzt**. Dann gilt der lokale Wert bzw. der Default (`null` intern). Der Code akzeptiert `null` weiterhin aus dem lokalen Speicher; über Managed Policy ist es nicht ausdrückbar.

**Verifiziert:** Chromium 156 im Container liefert `localAiUnloadTimeoutMs: 600000`. Das alte Typ-Array-Schema verhinderte das Laden der Extension.

### Test 11 — Company Secrets und NMH

**Vorgehen**

1. Policy mit `companySecrets.rules` setzen.
2. Service Worker: `await chrome.storage.managed.get('companySecrets')`.
3. Ohne NMH: Regeln müssen aus dem Managed-Objekt kommen.
4. Mit NMH: Regeldatei bereitstellen, Sync abwarten.

**Erwartung**

- Regeln werden erkannt und angewendet.
- Bei ungültiger Regel wird das `companySecrets`-Objekt abgelehnt und im Banner gemeldet.
- Der NMH-Pfad überschreibt die gecachten Regeln nur, wenn er gültige Daten liefert.

### Test 12 — Fail-closed blockiert ungeprüfte Pastes

**Vorgehen**

1. Policy `"failClosed": true` setzen, `chrome://policy` neu laden.
2. ChatGPT-Tab ohne erkannten Composer öffnen (z. B. durch Blockieren des
   Adapter-Selectors im DevTools oder eine Seite, deren Markup der Adapter nicht
   kennt).
3. In ein editierbares Feld pasten, das weder Adapter noch Plausibilitäts-Heuristik
   zuordnen können (z. B. ein einzelnes `<input type="text">`).
4. Danach `"failClosed": false` setzen und denselben Paste wiederholen.

**Erwartung**

- Mit `failClosed: true`: Der Paste wird blockiert (`defaultPrevented`), der
  Status-Chip zeigt „Paste blocked“ mit Level `unprotected`, und
  `onFailClosedBlocked` löst aus.
- Mit `failClosed: false`: Der Paste geht ungeprüft durch; der Chip bleibt bei
  „Message box not recognized“.
- Ein Paste in ein echtes Textfeld/`contenteditable` (plausibler Composer) wird
  auch mit `failClosed: true` weiterhin geprüft und nicht blockiert.

**Warum:** Der Test belegt, dass die Policy den letzten ungeprüften Pfad
schließt, ohne die normale Prüfung für erkannte Composer zu behindern.

### Test 13 — Audit-Retention aus der Policy

**Vorgehen**

1. Policy `"auditEnabled": true`, `"auditRetentionDays": 30`, `"auditMaxEntries": 1000` setzen.
2. `chrome://policy` neu laden, ein paar Pastes auslösen.
3. Options → Audit-Card öffnen; „Verify chain“ und „Export JSON“ ausführen.
4. Export offline prüfen: `npm run audit:verify -- <datei>`.

**Erwartung**

- Die Audit-Card zeigt die gelockten Werte und die Ereignisse.
- „Verify chain“ meldet eine intakte Kette.
- Der Export lässt sich offline verifizieren.
- Es gibt keine Netzwerkverbindung und keinen SIEM-Versand.

**Warum:** Belegt, dass die Retention-Policy ankommt und die lokale Kette auch außerhalb der Extension prüfbar ist.

### Test 14 — Idle-Auto-Lock

**Vorgehen**

1. Vault mit Passphrase verschlüsseln und entsperren.
2. `vaultAutoLockMinutes` auf `1` setzen (lokal oder Policy), Vault entsperren.
3. Eine Minute ohne Vault-Aktivität warten.
4. Options-Card und `chrome.storage.session.get('pg_vault_dek')` prüfen.

**Erwartung**

- Der Session-Key ist verschwunden.
- Die Vault-Card zeigt „locked“ ohne Reload.
- Ein Audit-Event `vault.locked` mit `reasonCode: idle-timeout` wurde geschrieben.
- Ein Save/Export/Reveal setzt den Timer zurück.

**Warum:** Belegt, dass der Key nicht über die konfigurierte Idle-Zeit hinaus im Session-Speicher bleibt.

### Test 15 — Unsichere Company-Rule-Patterns

**Vorgehen**

1. Policy mit einer gültigen Regel und einer Regel mit Lookahead, z. B. `(?=a)`, setzen.
2. `chrome://policy` neu laden und einen Paste auslösen.
3. Options → Managed-Policy-Hinweis und Audit-Log prüfen.

**Erwartung**

- Die Lookahead-Regel wird abgelehnt und als „rejected“ gezählt.
- Die gültige Regel wird angewendet.
- Kein Muster mit Lookaround, Backreference, atomarer Gruppe oder possessivem Quantor erreicht die WASM-Engine.

**Warum:** JavaScript akzeptiert Syntax, die RE2 nicht ausführt; ohne diese Prüfung würde die Regel still verschwinden.

## Ergebnistabelle

| Test | Bestanden wenn | Blockiert Merge |
|---|---|---|
| 0 | `{}` ohne Policy | nein |
| 1 | Schema geladen, Werte sichtbar — **verifiziert (Chromium 156)** | **ja** |
| 2 | Werte + Banner | ja |
| 3 | Policy gewinnt — **verifiziert (Chromium 156)** | ja |
| 4 | Controls deaktiviert — **verifiziert (Chromium 156)** | ja |
| 5 | Lokaler Write verworfen — **verifiziert (Chromium 156)** | ja |
| 6 | Content Script bleibt bei Policy — **automatisiert (Fixture)**; realer Smoke empfohlen | **ja** |
| 7 | Live-Update ohne Reload | nein |
| 8 | Rückfall auf lokal/Defaults — **verifiziert (Chromium 156)** | ja |
| 9 | Kein stiller Komplettverlust | nein |
| 10 | Integer-Enum kommt an; `null` bewusst nicht ausdrückbar — **verifiziert (Chromium 156)** | **ja** |
| 11 | Regeln ankommen | nein (P1) |
| 12 | Fail-closed blockiert nur unverifizierte editierbare Ziele | nein (P1) |
| 13 | Audit-Retention kommt an, Kette und Export sind prüfbar | nein (P1) |
| 14 | Auto-Lock löscht den Session-Key und die UI wird locked | nein (P1) |
| 15 | Unsichere Rule-Patterns werden abgelehnt und gezählt | nein (P1) |
| 16 | Kill switch deaktiviert Detection, leert Regeln und schreibt ein kritisches Audit-Event | nein (P1) |
| 17 | `companySecrets.baseline` wählt `none`/`core10`/`extended20`; Kundenregeln bleiben immer aktiv | nein (P1) |

### Test 16 — Kill switch

**Vorgehen**

1. `companySecrets` mit mindestens einer Regel aktivieren, dann
   `"killSwitch": true` in die Managed Policy schreiben und Policies neu laden.
2. Popup und Options öffnen; einen Paste auf einer unterstützten Seite versuchen.
3. `chrome.storage.local` prüfen: Company-Regeln im Offscreen sind leer, das
   Sync-Alarm ist gelöscht, das Audit-Log enthält `policy.changed` mit
   `reasonCode: "kill-switch"` und Severity `critical`.
4. `killSwitch` entfernen und Policies neu laden.

**Erwartung**

- Keine Detection, keine Review-Overlays, kein Paste-Gate; der Master-Toggle
  ist gelockt und aus.
- Company-Regeln werden nicht mehr angewendet.
- Nach dem Entfernen werden Detection und Regeln beim nächsten Sync wieder
  aktiv.

### Test 17 — Company-Secrets-Baseline (`none` / `core10` / `extended20`)

**Vorgehen**

1. Policy mit `"companySecrets"` und `"baseline": "core10"` setzen; dazu
   mindestens eine Kernregel (`cs-contribution-margin`), eine
   Extended-Regel (`cs-cost-structure`), eine Kundenregel ohne `cs-`-Präfix
   (z. B. `project-code` oder eine UUID) und optional eine Inline-Regel
   konfigurieren.
2. Service Worker: `await chrome.storage.managed.get('companySecrets')`
   prüfen und einen Paste auslösen.
3. `baseline` auf `"extended20"` ändern, `chrome://policy` → Reload policies,
   ohne neuen Sync abzuwarten.
4. Danach `"baseline": "none"` setzen und erneut prüfen.
5. `baseline` ganz entfernen und prüfen, dass wieder `core10` gilt.

**Erwartung**

- `core10` (auch ohne Feld, abwärtskompatibel) wendet nur die zehn Kernregeln
  an; Extended-Regeln und unbekannte `cs-`-Regeln bleiben aus.
- `extended20` wendet alle `cs-`-Regeln an.
- `none` wendet keine `cs-`-Regel an.
- Regeln ohne `cs-`-Präfix (Kundenregeln, `project-code`, UUID-Inline-Regeln)
  bleiben in allen drei Stufen aktiv.
- Ein ungültiger Wert (z. B. `"all"`) wird mit
  `companySecrets.baseline must be "none", "core10", or "extended20".`
  abgelehnt.
- Der Cache bleibt ungefiltert; eine Änderung der Baseline wendet die
  gecachten Regeln neu an, ohne einen neuen Pack-Sync zu verlangen. Der
  Managed-Policy-Listener löst dafür `initializeCompanySecrets()` mit dem neu
  geladenen Konfigstand aus; zusätzlich filtern Rollback, Cache-Reapply und
  Cache-Fallback bei jedem Anwenden.

**Warum:** Belegt, dass die Auswahl der Baseline nur die mitgelieferten
`cs-`-Regeln steuert und kundenspezifische Regeln nicht versehentlich
ausblendet.

## Aufräumen

1. Policy-Datei bzw. Registry-Zweig entfernen.
2. `chrome://policy` → Reload policies.
3. Testprofil verwerfen oder Extension entladen.
4. Prüfen, dass `chrome.storage.managed.get(null)` wieder `{}` liefert.

## Bekannte Grenzen

- Die Extension-ID ist seit #14 über den Manifest-`key` stabil; der Policy-Pfad ist damit auf allen Rechnern derselbe. Nur ein bewusster Key-Wechsel ändert die ID.
- Fail-closed schließt Pastes und Text-Drops in editierbare Ziele, die weder Adapter noch Plausibilitäts-Heuristik zuordnen können; Tippen nur über die optionale Typing-Review (Standard aus; ADR 0020); Datei-Drag&Drop bleibt offen; die „nicht umgehbar“-Aussage bleibt bewusst offen; siehe `docs/status/capability-matrix.md`.
- Chrome validiert das Schema vor der Extension. Ein Schemafehler verhindert in der Gegenprobe sogar das Laden der Extension; deshalb ist Test 1 nicht optional.
- macOS liest Managed Preferences aus `/Library/Managed Preferences/<login>/` (`NSLocalDomainMask`). Das braucht root oder ein MDM-Profil. Für den automatisierten Nachweis ist der Linux-Container der einfachere Weg.
- Windows-Registry und macOS-plist sind empfindlicher als die Linux-JSON-Datei. Für den Nachweis reicht eine Plattform; für den Pilot müssen alle Zielplattformen einmal durchlaufen werden.
- Der Containertest nutzt Chromium, nicht Google Chrome. Der Schema-Parser ist derselbe Chromium-Code; die Freigabe auf dem Zielbrowser bleibt ein manueller Schritt.
