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

Der kritischste Punkt ist **Test 1**: `localAiUnloadTimeoutMs` nutzt im Schema `"type": ["integer", "null"]`. Wenn Chrome Typ-Arrays nicht unterstützt, lädt es das gesamte Schema nicht. Dann funktioniert keine einzige Policy — und es sieht aus wie „Policy wird ignoriert“.

## Voraussetzungen

| Punkt | Wert |
|---|---|
| Build | `npm run build:enterprise` (enthält WASM; alternativ `npm run build:ext:enterprise`) |
| Ladepfad | `dist/` als unpacked extension |
| Chrome | Desktop Stable, Version ≥ 111 |
| Profil | frisches Testprofil, keine anderen Extension-Policies |
| Rechte | Admin/root für Policy-Datei bzw. Registry |

### Extension-ID notieren

1. `chrome://extensions` öffnen.
2. Developer mode aktivieren.
3. `dist/` laden.
4. Die ID der Karte kopieren, z. B. `abcdefghijklmnopabcdefghijklmnop`.

> Die ID einer unpacked Extension leitet sich aus dem Pfad ab. Sie ist auf diesem Rechner stabil, aber nicht über Rechner hinweg. Für einen Pilot muss deshalb der `key` aus #14 entschieden werden. Für diesen Test reicht die angezeigte ID.

## Policy-Format

Managed Storage wird über den Namespace `3rdparty.extensions.<ID>` gesetzt. Die Werte sind die Schlüssel aus `schemas/managed-policy.json`.

### Linux (empfohlen für den Test)

Datei: `/etc/opt/chrome/policies/managed/privacy-guardrail-test.json`
Für Chromium: `/etc/chromium/policies/managed/privacy-guardrail-test.json`

```json
{
  "3rdparty": {
    "extensions": {
      "<EXTENSION_ID>": {
        "enabled": false,
        "minConfidence": 0.9,
        "sensitivityMode": "global",
        "identityVaultEnabled": true,
        "defaultReplacementMode": "placeholder",
        "theme": "dark",
        "localAiUnloadTimeoutMs": null,
        "companySecrets": {
          "enabled": true,
          "syncIntervalMinutes": 60,
          "fallbackToCache": true,
          "maxCacheAgeHours": 24,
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

Datei: `/Library/Managed Preferences/com.google.Chrome.plist`

```xml
<key>3rdparty.extensions.<EXTENSION_ID>.enabled</key>
<false/>
<key>3rdparty.extensions.<EXTENSION_ID>.minConfidence</key>
<real>0.9</real>
<key>3rdparty.extensions.<EXTENSION_ID>.localAiUnloadTimeoutMs</key>
<integer>0</integer>
```

Für `null` und verschachtelte Objekte ist die plist-Darstellung tückisch. Wenn `chrome://policy` die Werte nicht zeigt, nimm Linux oder Windows.

### Windows

Registry: `HKLM\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\<EXTENSION_ID>`

```powershell
$id = "<EXTENSION_ID>"
$base = "HKLM:\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\$id"
New-Item -Path $base -Force | Out-Null

New-ItemProperty -Path $base -Name "enabled" -Value "false" -PropertyType String -Force
New-ItemProperty -Path $base -Name "minConfidence" -Value "0.9" -PropertyType String -Force
New-ItemProperty -Path $base -Name "localAiUnloadTimeoutMs" -Value "null" -PropertyType String -Force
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

1. Policy aus dem Beispiel setzen, inklusive `"localAiUnloadTimeoutMs": null`.
2. `chrome://policy` → Reload policies.
3. Auf der Seite nach dem Namespace `3rdparty.extensions.<ID>` suchen.
4. Die Service-Worker-Konsole erneut öffnen und `await chrome.storage.managed.get(null)` ausführen.

**Erwartung**

- `chrome://policy` listet die Werte unter dem Namespace.
- Keine Meldung über ein ungültiges Schema.
- `chrome.storage.managed.get(null)` liefert mindestens `enabled`, `minConfidence`, `companySecrets`.
- `localAiUnloadTimeoutMs` ist als `null` enthalten oder fehlt, je nach Chrome-Verhalten.

**Wenn es fehlschlägt**

| Beobachtung | Bedeutung |
|---|---|
| Namespace fehlt komplett | Policy-Pfad falsch (ExtensionSettings statt 3rdparty) oder ID falsch |
| Namespace da, aber leer | Schema wurde abgelehnt — Chrome liefert keine Werte |
| Fehlermeldung zum Schema | `"type": ["integer","null"]` wird nicht unterstützt |

**Fix bei Schema-Ablehnung:** In `schemas/managed-policy.json` für `localAiUnloadTimeoutMs` auf `"type": "integer"` mit `"enum": [60000, 300000, 600000, 1800000]` wechseln und „nicht gesetzt“ als Session-Default dokumentieren. Der Code behandelt `null` weiterhin, aber die Policy kann ihn dann nicht setzen.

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

### Test 10 — `localAiUnloadTimeoutMs: null` (Punkt 3)

**Vorgehen**

1. Policy mit `"localAiUnloadTimeoutMs": null` setzen.
2. `chrome://policy` neu laden.
3. Options-Seite: „Unload after inactivity“ prüfen.
4. Service Worker: `(await chrome.storage.managed.get(null)).localAiUnloadTimeoutMs`.

**Erwartung**

- Der Wert ist `null` oder der Schlüssel fehlt; beides ist akzeptabel, solange das Schema geladen wurde.
- Die Auswahl steht auf „Session“ und ist deaktiviert.

**Wenn Chrome das Schema ablehnt:** Siehe Fix in Test 1. Das ist die einzige Stelle im Schema, die einen Typ-Array verwendet.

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

## Ergebnistabelle

| Test | Bestanden wenn | Blockiert Merge |
|---|---|---|
| 0 | `{}` ohne Policy | nein |
| 1 | Schema geladen, Werte sichtbar | **ja** |
| 2 | Werte + Banner | ja |
| 3 | Policy gewinnt | ja |
| 4 | Controls deaktiviert | ja |
| 5 | Lokaler Write verworfen | ja |
| 6 | Content Script bleibt bei Policy | **ja** |
| 7 | Live-Update ohne Reload | nein |
| 8 | Rückfall auf lokal/Defaults | ja |
| 9 | Kein stiller Komplettverlust | nein |
| 10 | `null` akzeptiert oder dokumentiert abweichend | **ja** |
| 11 | Regeln ankommen | nein (P1) |

## Aufräumen

1. Policy-Datei bzw. Registry-Zweig entfernen.
2. `chrome://policy` → Reload policies.
3. Testprofil verwerfen oder Extension entladen.
4. Prüfen, dass `chrome.storage.managed.get(null)` wieder `{}` liefert.

## Bekannte Grenzen

- Die Extension-ID ist ohne `key` nicht über Rechner stabil. Der Policy-Pfad muss die ID des jeweiligen Testprofils verwenden.
- Chrome validiert das Schema vor der Extension. Ein Schemafehler sieht wie „keine Policy“ aus; deshalb ist Test 1 nicht optional.
- macOS-plist und Windows-Registry sind empfindlicher als die Linux-JSON-Datei. Für den Nachweis reicht eine Plattform; für den Pilot müssen alle Zielplattformen einmal durchlaufen werden.
