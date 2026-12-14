<!-- doc-face: evidence -->
# Refactor → Enterprise-Integration-Log

Status: **in Arbeit**

Dieses Dokument zeichnet die kontrollierte Integration von
`refactor/finish-module-split` in die Enterprise-Linie `b2b/main` auf. Es ist die
Audit-Spur für jeden Cherry-Pick, jede Konfliktauflösung und jeden
Verifikationslauf.

## 1. Branches und Regeln

| Feld | Wert |
|---|---|
| Enterprise-Referenz | `b2b/main` bei `7cc85cd` |
| Refactor-Quelle | `refactor/finish-module-split` bei `3fcf75c` |
| Merge-Base | `d44f932` |
| Integrations-Branch | `integration/refactor-enterprise` |
| Regel 1 | `b2b/main` ist die funktionale Quelle der Wahrheit: jedes Enterprise-Feature und jede Sicherheitskontrolle muss überleben. |
| Regel 2 | Der Refactor-Branch ist die strukturelle Quelle der Wahrheit: seine Modulgrenzen werden übernommen, wo sie kein Enterprise-Verhalten entfernen. |
| Regel 3 | Der Integrations-Branch muss nach jedem Cherry-Pick grün bleiben. Ein roter Schritt wird behoben, bevor der nächste Commit replayed wird. |
| Regel 4 | Kein Konflikt wird gelöst, indem eine ganze Datei von einer Seite genommen wird, außer die Datei ist ein reines Duplikat (zum Beispiel die ADR-Kopien). |
| Regel 5 | Jede Auflösung wird hier mit Grund und Verifikations-Evidenz aufgezeichnet. |

## 2. Baseline vor dem ersten Cherry-Pick

Gemessen auf `b2b/main` bei `7cc85cd`:

| Prüfung | Befehl | Ergebnis |
|---|---|---|
| TypeScript | `npx tsc --noEmit -p tsconfig.json` | PASS |
| Jest-Suites | `npm test -- --runInBand` | **121 / 121 bestanden** |
| Jest-Tests | `npm test -- --runInBand` | **1283 / 1283 bestanden** |
| Rust | `cargo test` | nicht gelaufen; Rust-Toolchain auf dieser Maschine nicht installiert. CI ist der Backstop. |

## 3. Cherry-Pick-Log

| # | Quell-Commit | Integrations-Commit | Betreff | Konflikte | Verifikation |
|---|---|---|---|---|---|
| 1 | `b93ebde` | `266a456` | restore EntityType label-string serde contract | keine | TypeScript + Jest weiterhin grün; Rust lokal nicht gelaufen |
| 2 | `8809ee9` | `9fd9f7d` | split storage, constants, vault and system-check | 4 Dateien | TypeScript PASS; 122 Suites / 1287 Tests PASS |
| 3 | `c17e25f` | `094a0db` | extract reveal, render and style modules | 2 Dateien | TypeScript PASS; 11 UI-Suites / 90 Tests PASS |
| 4 | `ce69525` | `9498d3e` | split service-worker and content-script monoliths | 5 Dateien, teilweise zurückgestellt | TypeScript PASS; 123 Suites / 1298 Tests PASS |
| 5 | `2bcd596` | `7f99911` | split offscreen span/label/chunk/detection modules | 1 Datei (`paste-interceptor`, zurückgestellt) | TypeScript PASS; 125 Suites / 1315 Tests PASS |
| 6 | `f64d3ba` | `85d1973` | split model conversion, release and benchmark modules | 3 Skripte | 22 Skript-Suites / 113 Tests PASS |

Bewusst übersprungen:

| Commit | Grund |
|---|---|
| `9bf1850` | Doppelte ADRs 0002–0008, Threat Model v2 und Status-Notizen existieren bereits und sind auf `b2b/main` weiterentwickelt. Die Refactor-Kopien zu übernehmen würde „Accepted“ auf „Proposed“ zurückdrehen. |

## 4. Details der Auflösungen

### 4.1 `b93ebde` — Crate-Serde-Vertrag

Auto-gemergt. Kein Enterprise-Code wurde entfernt. Der Commit stellt den
Label-String-Wire-Vertrag wieder her, den die TypeScript/WASM-Grenze nutzt. Rust-Tests
müssen in CI laufen, weil die lokale Maschine keine Rust-Toolchain hat.

### 4.2 `8809ee9` — Split geteilter Module

Vier Konflikte wurden gelöst:

| Datei | Auflösung | Grund |
|---|---|---|
| `src/shared/constants.ts` | Die Enterprise-`PLACEHOLDER_REGEX` (`[A-Z][A-Z0-9_]*`) behalten und das Refactor-`export * from './ner-models'` ergänzt. | Die Enterprise-Regex akzeptiert Ziffern nach dem ersten Zeichen in Custom-Labels. Die Refactor-Regex nicht. Der Re-Export wird vom neuen `ner-models`-Split benötigt. |
| `src/shared/de-anonymizer.ts` | Die Refactor-Version genommen (dünnes Re-Export-Modul). | Die Implementierungen liegen nun in `de-anonymizer-vault.ts` und der bestehenden `placeholder-variants.ts`. Die Enterprise-only-nosemgrep-Annotation wurde in `de-anonymizer-vault.ts` verschoben. |
| `src/shared/identity-vault.ts` | Die Enterprise-Crypto-Imports (`vault-crypto`, `os-vault-key`, `vault-key-store`) und `EntityType` behalten; Imports entfernt, die nur die extrahierten Record-Helfer brauchten. | Verschlüsselung, OS-Key-Wrapping, Lock-Zustand und Migration müssen in diesem Modul bleiben. Record-Helfer liegen nun in `identity-vault-records.ts` und werden re-exportiert. |
| `src/shared/storage.ts` | Auf das Refactor-Barrel reduziert, aber die vollständige Enterprise-Settings-Logik in `storage-settings.ts` verschoben. | `loadSettings()`, `loadSettingsWithManaged()`, `loadEffectiveManagedPolicyState()` und lock-bewusstes `saveSettings()` müssen der einzige Settings-Pfad bleiben. Ein reines Barrel ohne diese Logik würde Managed Policy umgehen. |

Der resultierende Split ist:

| Modul | Verantwortung |
|---|---|
| `storage-settings.ts` | Settings-Normalisierung, Enterprise-Defaults, Managed-Policy-Präzedenz, policy-gelockte Saves |
| `storage-feedback.ts` | Feedback-Log |
| `storage-conversation.ts` | Konversationsaufzeichnungen, Legacy-Maps, Session-Paare |
| `storage.ts` | Stabiler Import-Pfad und nur Re-Exports |
| `identity-vault.ts` | Crypto-Envelope, OS-Wrap, Lock/Unlock, Migration |
| `identity-vault-records.ts` | Record-Lookup, Upsert, synthetische/Platzhalter-Helfer |
| `system-check-result.ts` | System-Check-Typen und Result-Builder |
| `system-check-storage.ts` | System-Check-Persistenz und Re-Exports |

### 4.3 `c17e25f` — UI-Render-/Style-Split

| Datei | Auflösung | Grund |
|---|---|---|
| `src/ui/overlay/overlay-model.ts` | Den duplizierten `truncate`/`buildHighlightedHtml`/`buildPreview`-Block entfernt; den Refactor-Import aus `overlay-text` behalten. | Die Builder liegen nun in `overlay-text.ts`. Der Enterprise-`withEffectiveLabel`-Pfad bleibt im Modell. |
| `src/ui/overlay/overlay-text.ts` | Die Enterprise-Custom-Label-Logik auf `buildPreview` angewendet (`effectiveEntityLabel` für Token und Titel). | Custom-Entity-Labels müssen im Overlay korrekt rendern. |
| `src/ui/page-status-chip/page-status-chip.ts` | Die B2B-Version mit Level/Reason-Logik genommen, den Inline-Style-Block entfernt und `CHIP_STYLES` importiert. | Bewahrt die Enterprise-Zustände `protected`/`degraded`/`unprotected` und übernimmt das Style-Modul. |
| `src/ui/page-status-chip/page-status-chip-styles.ts` | Die B2B-`data-level`-CSS-Regeln ergänzt. | Derselbe Grund. |

### 4.4 `ce69525` — Monolith-Split (teilweise)

Dieser Commit wurde in zwei Teilen angewendet, weil die Refactor-Extraktion mit
Enterprise-Verhalten kollidiert, das zur Entstehung des Refactors noch nicht existierte:

- **Angewendet:** Verschieben des Benchmark-Moduls, Split des Offscreen-NER-Moduls,
  geteiltes Settings-Broadcast-Modul und die neuen Background-/Content-Moduldateien.
- **Zurückgestellt:** die Verdrahtung von `service-worker.ts` und `content-script.ts` sowie
  die Rewrites der Options-/Popup-Modelle. Die fünf konfliktären Dateien blieben für diesen Schritt auf der
  B2B-Version.

Grund: Die Refactor-Version von `service-worker.ts` hat nach der Extraktion 136 Zeilen,
während die B2B-Version 1.107 Zeilen hat und Managed Policy, Audit, Vault-Auto-Lock,
Flottenstatus, Custom Sites, signierte Policy, Kill-Switch und Nachrichtenvalidierung enthält.
Die Refactor-Version von `content-script.ts` hat nach der Extraktion 874 Zeilen; die B2B-Version
hat 1.379 Zeilen und enthält Enforcement-Modi, Fail-closed, Drop/IME-Handling, Audit und acht Adapter.
Mechanisch eine Seite zu nehmen würde entweder Enterprise-Kontrollen löschen oder
doppelte Listener erzeugen.

Die neuen Module sind vorhanden und typgeprüft, aber noch nicht verdrahtet. Sie dürfen nicht
als aktiv gelten, bis die dedizierte Background-/Content-Extraktion folgt.

### 4.5 `2bcd596` — Offscreen-Split

- Offscreen-Module (`ner/spans`, `label-maps`, `span-merge`, `chunk-detection`,
  `fallback-spans`, `text-fold`) wurden akzeptiert.
- `src/content/paste-interceptor.ts` blieb auf der B2B-Version, weil der
  Refactor `composedTarget`/`editableHostOf`/`saveSelection` in
  `paste-target.ts` und `paste-selection.ts` verschoben hat, während der B2B-Interceptor
  Enforcement, Fail-closed, Drop- und IME-Handling enthält. Die extrahierten Helferdateien
  sind vorhanden, aber noch nicht verdrahtet.

### 4.6 `f64d3ba` — Scripts/Benchmark-Split

- Die Refactor-Wrapper wurden akzeptiert; die verschobenen Implementierungen liegen nun in
  `fp16-model-conversion.js`, `ner-model-preparation.js`,
  `onnx-external-data-conversion.js`, `q4f16-python.js`,
  `release-contents.js` und `terms-template.js`.
- Die drei B2B-nosemgrep-Annotationen für `spawnSync` wurden in die neuen
  Module übertragen (`fp16-model-conversion.js`, `ner-model-preparation.js`,
  `onnx-external-data-conversion.js`).
- Benchmark-Imports wurden durch den Refactor-Move auf den neuen `benchmark/`-Pfad
  aktualisiert; es bleiben keine `src/benchmark`-Referenzen.

## 5. Verifikation nach Schritt 6

| Prüfung | Befehl | Ergebnis |
|---|---|---|
| TypeScript | `npx tsc --noEmit -p tsconfig.json` | PASS (Exit 0) |
| Jest-Suites | `npm test -- --runInBand` | **128 / 128 bestanden** |
| Jest-Tests | `npm test -- --runInBand` | **1324 / 1324 bestanden** |
| Coverage | `npm run test:coverage -- --runInBand` | PASS; Statements 84,27 %, Branches 72,83 %, Functions 83,63 %, Lines 86,99 % |
| Dokumentations-Gate | `npm run check:docs` | PASS (81 Markdown-Dateien) |
| Berechtigungs-Audit | `npm run check:permissions` | PASS (öffentlich und Enterprise) |
| Privacy Boundary | `npm run check:privacy-boundary` | PASS |

Aus dem Refactor ergänzte Tests: `tests/shared/storage-feedback.test.ts`,
`tests/ui/overlay-model.test.ts`, `tests/ui/de-anon-banner.test.ts`,
`tests/offscreen/chunk-planning.test.ts`, `tests/offscreen/ner-span-merging.test.ts`,
`tests/scripts/convert-onnx-external-data.test.js`,
`tests/scripts/openpii-corpus-sampling.test.js`,
`tests/scripts/openpii-download-client.test.js`.

## 6. Verbleibende Commits

Die nächsten Commits werden in Abhängigkeitsreihenfolge replayed. Commits, die von der
zurückgestellten Monolith-Verdrahtung abhängen, sind **on hold**, bis die dedizierte Extraktion landet;
sie sind hier gelistet, damit nichts vergessen wird.

| Reihenfolge | Commit | Betreff | Status / Notizen |
|---|---|---|---|
| 3 | `c17e25f` | extract reveal, render and style modules | **erledigt** (`094a0db`) |
| 4 | `ce69525` | split service-worker and content-script monoliths | **teilweise erledigt** (`9498d3e`); Monolith-Verdrahtung zurückgestellt |
| 5 | `1a3b787` | unify settings application and re-theme chip | on hold; Content-Script-Monolith |
| 6 | `c4f184c` | finish service-worker split into policy modules | on hold; hängt von #4 ab |
| 7 | `fae0464` | extract preview-resolver | on hold; Content-Script-Monolith |
| 8 | `21fbae6` | split popup model | on hold; Enterprise-Popup-State |
| 9 | `f2b0d16` | split options model | on hold; Enterprise-Options-State |
| 10 | `e7ea5e5` | content-script entry registration test | on hold; erwartet Refactor-Entry |
| 11 | `ed5ed81` | extract page location and adapter selection | on hold; acht Adapter |
| 12 | `3258c0e` | extract review overlay controller | on hold; Enforcement-Callbacks |
| 13 | `ad2fdf2` | extract paste flow controller | on hold; Drop/IME/Fail-closed |
| 14 | `142f018` | extract settings sync and storage listeners | on hold; Managed-Policy-Refresh |
| 15 | `5e6bdd4` | drop unused imports | on hold |
| 16 | `2bcd596` | split offscreen modules | **erledigt** (`7f99911`); paste-interceptor zurückgestellt |
| 17 | `f64d3ba` | split scripts/model/release modules | **erledigt** (`85d1973`) |
| 18 | `3fcf75c` | split background router/secrets/activity | on hold; Company-Rule-Schema v2, Signaturen, LKG |

## 6.1 Zurückgestelltes Arbeitspaket (muss ein separater Branch/PR sein)

Die folgende Arbeit ist bewusst nicht Teil dieses Branch. Sie braucht eine
Extraktion auf Funktions-Ebene, keinen Cherry-Pick auf Datei-Ebene, weil die Enterprise-
Linie Verhalten zu denselben Funktionen hinzugefügt hat, die der Refactor extrahiert hat.

**Background (`service-worker.ts`, 1.107 Zeilen)**

1. Den Message-Switch in `message-router.ts` oder einen neuen
   `enterprise-message-router.ts` extrahieren.
2. Das lokale `initializeCompanySecrets`/`runCompanySecretsSync`/Alarm-
   Handling in `company-secrets-lifecycle.ts` verschieben.
3. Die Storage-Change-Reaktion in `settings-reaction.ts` verschieben.
4. `isSupportedPageUrl`, `recordSupportedPageActivity`,
   `clearSupportedPageActivity` in `supported-page-activity.ts` verschieben.
5. `persistWarmupOutcome`/`warmUpLocalAiFromActivity` in
   `local-ai-warmup.ts` verschieben.
6. Genau eine Registrierung von `chrome.runtime.onMessage`, `onInstalled`, `onStartup`,
   `onAlarm`, `tabs.onActivated`, `tabs.onUpdated` und `storage.onChanged`
   behalten.
7. Einen Test ergänzen, der die Listener-Registrierungsanzahl und dass
   `registerBackgroundMessageRouter()` einmal aufgerufen wird, prüft.

**Content (`content-script.ts`, 1.379 Zeilen)**

1. `page-location.ts` für die acht Adapter und `preview-resolver.ts` übernehmen.
2. `review-overlay-controller.ts` übernehmen und die Enforcement-Callbacks
   (`blocksOriginalPaste`, `requiresPasteConfirmation`, Audit-Gründe) durch
   den Controller fädeln.
3. `paste-flow.ts` übernehmen und Drop/IME/Fail-closed-Handling in
   `paste-interceptor.ts` behalten; die doppelte `new PasteInterceptor`-Verdrahtung löschen.
4. `settings-sync.ts` übernehmen und den Managed-Policy-Refresh-Pfad behalten.
5. Einen Test ergänzen, der genau einen `paste`-, `drop`- und `beforeinput`-
   Listener prüft und dass eine Settings-Nachricht das Theme auf den Status-Chip anwendet.

**Options/Popup**

1. Die Enterprise-Stores/-Actions aus `options-model.svelte.ts` in
   die Refactor-Domain-Modelle (`policy`, `audit`, `enforcement`, `vault`,
   `rules`, `adapter-health`) verteilen.
2. `popup/models/protection-model.ts` um `managed`, `composerMatch`,
   `pageProtection` und Vault-Lock-State erweitern.
3. `AuditCard`, `EnforcementCard`, `ManagedPolicyNotice`,
   `AdapterHealthCard`, `RuleDiagnosticsCard` und `RuleTestCard` auf die
   gesplitteten Modelle umstellen.
4. Managed-Policy-Locks sichtbar und durchgesetzt halten; keinen local-only
   Write-Pfad exponieren.

**Warum zurückgestellt**

Ein Cherry-Pick dieser Commits auf Datei-Ebene löscht entweder Enterprise-Kontrollen oder
erzeugt doppelte Listener/Interceptors. Der sichere Weg ist die funktionsweise
Extraktion oben, mit zuerst ergänzten Invarianten-Tests.

## 7. Invarianten, die jeder Schritt bewahren muss

- Managed Policy > lokal > Defaults. `loadSettings()` muss effektive
  Einstellungen zurückgeben und `saveSettings()` muss gelockte Felder entfernen.
- Genau ein `paste`-Listener, ein `drop`-Listener, ein `beforeinput`-Listener
  und ein Content-Script-Message-Listener pro Seite.
- Genau eine Registrierung von `chrome.runtime.onMessage`, `onInstalled`, `onStartup` und
  `onAlarm` pro Belang im Service Worker.
- Vault-Writes laufen über den Verschlüsselungspfad; ein gesperrter Vault wird nie
  mit Klartext überschrieben.
- Audit-Events sind metadata-only; kein Prompt, keine Response und keine Original-PII.
- Vier gebündelte Hosts plus policy-bereitgestellte Custom-Hosts bleiben im Manifest
  und in `DEFAULT_CURATED_URLS`.
- Company-Rule-Bundles behalten Schema-v2/v1-Migration, Signaturverifikation,
  Last-Known-Good-Rollback und ReDoS-Limits.
- SBOM, Sigstore-Signierung und Release-Packaging bleiben funktionsfähig.

---

## 8. Fortschritt der Monolith-Extraktion

Branch: `refactor/enterprise-monolith-split` (vom Integrations-Branch).

### Schritt 1 — Supported-Page-Activity, Icon und Warm-up

Erledigt:

- Neues `src/background/supported-page-activity.ts` besitzt das exakt-originige
  `isSupportedPageUrl()` und den Last-Foreground-Supported-Tab-State.
- `offscreen-lifecycle.ts` hält keinen zweiten Kopie dieses States mehr; es
  re-exportiert die Supported-Page-Helfer für bestehende Aufrufer und nutzt
  `recentForegroundSupportedPageActivityAt()` für die Idle-Planung.
- `icon-manager.ts` nutzt nun die Exakt-Origin-Prüfung statt
  `curatedUrls.some(startsWith)`.
- `service-worker.ts` importiert `recordSupportedPageActivity()` und
  `persistWarmupOutcome()` aus `local-ai-warmup.ts` sowie
  `updateActiveTabIcon()`/`updateIcon()` aus `icon-manager.ts`.
- Der doppelte lokale State (`lastSupportedPageActivityAt`,
  `lastSupportedPageActivityTabId`, `activityWarmupInFlight`) und die lokalen
  `isSupportedPageUrl`, `hasRecentForegroundSupportedPageActivity`,
  `persistWarmupOutcome`, `warmUpLocalAiFromActivity`,
  `recordSupportedPageActivity`, `updateActiveTabIcon` und `updateIcon` wurden entfernt.
- `tests/background/supported-page-activity.test.ts` ergänzt, das Exact-
  Origin-Matching und Activity-State abdeckt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **129 Suites / 1327 Tests PASS** |
| `tests/background/supported-page-activity.test.ts` | **3 / 3 PASS** |

Verbleibend in dieser Extraktion:

1. Den Offscreen-Lifecycle-State und die Funktionen in
   `offscreen-lifecycle.ts` verschieben (ein einzelner `offscreenBusyCount`/Idle-Timer).
2. Company-Secrets-Initialisierung, -Sync und Alarm-Handling in
   `company-secrets-lifecycle.ts` verschieben.
3. Die Settings-Storage-Change-Reaktion in `settings-reaction.ts` verschieben.
4. Den Message-Switch in einen Router splitten und Invarianten-Tests für die Listener-Anzahl
   ergänzen.

### Schritt 2 — Offscreen-Lifecycle und System-Check-Orchestrierung

Erledigt:

- `offscreen-lifecycle.ts` ist nun der einzige Eigentümer von Creation-Promise,
  Handshake-Promise, Busy-Count, Idle-Timer, Last-Activity-Zeitstempel und dem
  Canceled-Request-Set.
- `rememberCanceledDetection()` / `consumeCanceledDetection()` wurden zu diesem
  Modul ergänzt, damit der Cancellation-Marker nicht mehr im Service Worker lebt.
- `service-worker.ts` importiert nun `withOffscreenOperation()`,
  `ensureOffscreen()`, `closeOffscreenBestEffort()`,
  `scheduleOffscreenIdleUnload()`, `cancelOffscreenBestEffort()`,
  `canceledResponse()` und die Cancellation-Helfer.
- Die doppelten Offscreen-Funktionen und -States wurden aus `service-worker.ts` entfernt.
- `system-check-orchestrator.ts` wird für `collectPassiveSignals()`,
  `ensureSystemCheckResult()` und `reconcileSystemCheckWithSettings()` wiederverwendet,
  statt eine zweite Kopie im Service Worker zu halten.
- `persistResolvedNerModel()` bleibt im Service Worker, weil es ein
  Enterprise-only-Modellauflösungs-Seiteneffekt ist, nicht Teil des Lifecycle-
  Moduls.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **129 Suites / 1327 Tests PASS** |
| `tests/background` + `tests/system-check` | **12 Suites / 96 Tests PASS** |

### Schritt 3 — Company-Secrets-Lifecycle und Settings-Reaktion

Erledigt:

- Neues `src/background/company-secrets-lifecycle.ts` besitzt die
  `CompanySecretsSync`-Instanz, den Disable-Pfad, Initialisierung, Lazy-Sync
  nach einem Worker-Neustart und die Flottenstatus-Veröffentlichung.
- Der Service Worker behält einen geteilten `chrome.alarms.onAlarm`-Listener und
  delegiert den `company-secrets-sync`-Zweig an
  `runCompanySecretsSync()`. Das bewahrt den bestehenden Single-Listener-
  Vertrag und den Recovery-Test.
- Neues `src/background/settings-reaction.ts` besitzt:
  - Managed-Policy-Änderungen (`policy.changed`-Audit, Broadcast, Runtime-
    Neuauswertung),
  - Signed-Policy-Änderungen,
  - Vault-Session-Key-Änderungen (Auto-Lock planen/aufheben),
  - lokale Settings-Änderungen (Offscreen-Teardown-Tiers, Vault-Auto-Lock-Touch,
    Active-Tab-Icon).
- Der doppelte Storage-Listener, die lokalen Broadcast-/Merge-Helfer und
  die nun ungenutzten Imports wurden aus `service-worker.ts` entfernt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **129 Suites / 1327 Tests PASS** |
| `tests/background` + `tests/system-check` | **12 Suites / 96 Tests PASS** |

### Schritt 4 — Message-Router

Erledigt:

- `src/background/message-router.ts` besitzt nun den vollständigen Enterprise-
  Message-Switch: Sender-Validierung, Detection, Cancellation, NER-Status, Warm-up,
  Feedback, Adapter-Health, Custom Sites, System-Check, Audit-Query/Verify/
  Export, Vault-Activity und den `PII_RESULT`-Handshake.
- Das `canceledDetectionIds`-Set des alten Basis-Routers wurde entfernt; der Router nutzt
  `rememberCanceledDetection()` / `consumeCanceledDetection()` aus
  `offscreen-lifecycle.ts`.
- `persistResolvedNerModel()` wanderte in den Router.
- `service-worker.ts` hat nun 128 Zeilen: nur Registrierung plus Install/Startup,
  Alarm-, Tab- und Session-Storage-Access-Verdrahtung.
- `tests/background/service-worker-wiring.test.ts` ergänzt, das genau
  eine Registrierung von `onMessage`, `onInstalled`, `onStartup`, `onAlarm` und
  `storage.onChanged` prüft.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **133 Suites / 1358 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Statements 86,05 %, Branches 74,38 %, Functions 84,58 %, Lines 88,85 % |
| `tests/background/service-worker-wiring.test.ts` | **1 / 1 PASS** |
| `tests/background/message-router.test.ts` | **14 / 14 PASS** |
| `tests/background/offscreen-lifecycle.test.ts` | **5 / 5 PASS** |

Die Background-Extraktion ist abgeschlossen. Verbleibende zurückgestellte Arbeit ist die
Content-Script- und Options-/Popup-Extraktion aus Abschnitt 6.1.

### Schritt 5 — Content-Adapter-Auswahl und Preview-Resolver

Erledigt:

- Neues `src/content/page-location.ts` besitzt die acht Adapter und
  `normalizeConversationUrl()`.
- Adapter-Matching ist nun Exact-Host für alle acht gebündelten Seiten. Ein Policy-
  Custom-Host, dessen Name bloß `chatgpt.com` oder `claude.ai` enthält, fällt
  auf `GenericAdapter` zurück; er kann keinen Vendor-Adapter per Substring erben.
- Neues `src/content/preview-resolver.ts` besitzt die Preview-only-Replacement-
  Factory und behält den Enterprise-Pfad `effectiveEntityLabel()` für Custom-Labels.
- `content-script.ts` importiert beide Module und trägt nicht mehr den lokalen
  Adapter-Switch oder die Preview-Factory.
- `tests/content/page-location.test.ts` ergänzt, das alle acht Adapter,
  Lookalike-Hosts und URL-Normalisierung abdeckt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **131 Suites / 1339 Tests PASS** |
| `tests/content/page-location.test.ts` | **11 / 11 PASS** |

### Schritt 6 — Content-Settings-Sync

Erledigt:

- Neues `src/content/settings-sync.ts` besitzt den vereinheitlichten `applySettings()`-Pfad,
  die Behandlung der `SETTINGS_UPDATED` / `GET_PAGE_PROTECTION_STATE`-Nachrichten und den
  `chrome.storage.onChanged`-Listener.
- Der Storage-Listener liest über `loadSettings()` (Managed Policy obenauf) neu, statt den
  rohen lokalen `newValue` anzuwenden; ein lokaler Write kann Enterprise-Policy im Tab nicht
  überschreiben.
- Vault- und Session-Key-Änderungen nutzen `reloadVaultFromStorage()` mit dem
  verschlüsselten Vault-State, nicht den alten Raw-Record-Pfad.
- `content-script.ts` verdrahtet nun `createSettingsSync({...})` und behält nur die
  seitenspezifischen Callbacks (Interceptor, Clipboard, Chip, Activity, Vault-
  Reload, Composer-Match).
- `tests/content/settings-sync.test.ts` ergänzt, das Apply, Message-
  Handling, Managed-Re-Read, Vault-/Session-Reload und System-Check-Chip-
  Updates abdeckt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **134 Suites / 1364 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Statements 86,1 %, Branches 74,44 %, Functions 84,68 %, Lines 88,94 % |
| `tests/content/settings-sync.test.ts` | **6 / 6 PASS** |

Content-Script-Größe: 1.379 → **1.233 Zeilen**.

### Schritt 7 — Review-Overlay und Paste-Flow

Erledigt:

- Neues `src/content/review-overlay-controller.ts` besitzt den vollständigen Overlay-
  Lifecycle: gefilterte Spans, Vault- vs. Legacy-Anonymisierung, Vault-Persistenz
  und `VaultLockedError`-Handling, Platzhalter-Emission, Feedback, Allowlist-
  Konfliktbehandlung und den Options-Deep-Link.
- Enterprise-Enforcement bleibt über Deps erhalten:
  `pasteOriginal(text, reasonCode)` für den erzwungenen Pfad und
  `pasteOriginalDirect(text)` für den Cancel-Pfad, der Policy bereits durchgesetzt hat.
  Der Controller kann einen Cancel nicht versehentlich doppelt auditieren.
- Neues `src/content/paste-flow.ts` besitzt die `PasteInterceptor`-Konstruktion,
  den Scanning-Indicator-Lifecycle und die Bypass-/Fail-closed-Callbacks. Das
  Content Script behält Audit- und Policy-Entscheidungen in seinen Deps.
- `content-script.ts` verdrahtet nun beide Controller und enthält nicht mehr den
  lokalen `new PasteInterceptor(...)`-Block oder `showReviewOverlay()`.
- `tests/content/review-overlay-controller.test.ts` (4 Fälle) und
  `tests/content/paste-flow.test.ts` (3 Fälle) ergänzt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **136 Suites / 1371 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Statements 85,73 %, Branches 74,2 %, Functions 83,98 %, Lines 88,5 % |
| `tests/content/review-overlay-controller.test.ts` | **4 / 4 PASS** |
| `tests/content/paste-flow.test.ts` | **3 / 3 PASS** |

Content-Script-Größe: 1.233 → **1.060 Zeilen**.

### Schritt 8 — Activity-Reporter

Erledigt:

- `src/content/activity-reporter.ts` besitzt nun den Supported-Page-Activity-
  Heartbeat, die Visibility-/Blur-/Pagehide-Übergänge und den Throttle-State.
- `content-script.ts` nutzt `createActivityReporter(() => Boolean(settings?.enabled))`
  für die Settings-Sync-Deps und für `init()`.
- Die lokalen `activityListenersStarted`, `lastActivityHeartbeatAt`,
  `reportSupportedPageActivity`, `reportUserActivity`, `reportVisibility` und
  `startSupportedPageActivityHeartbeat` wurden entfernt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **136 Suites / 1371 Tests PASS** |

Content-Script-Größe: 1.060 → siehe aktuelle Zeilenzahl im Branch.

### Schritt 9 — Status-Chip-Controller

Erledigt:

- Neues `src/content/status-chip-controller.ts` besitzt:
  - `PageStatusChip`-Erzeugung und -Refresh,
  - Eingaben für `derivePageProtectionStatus` (`composerMatch`, Systemstatus,
    NER-Status, Paste-blocked),
  - Composer-Lookup-Reporting und `probeComposer()`,
  - kritisches Local-AI-Modal,
  - Background-Systemstatus-Read und sicheren NER-Probe,
  - Fail-closed Paste-blocked-State.
- `content-script.ts` verdrahtet `createStatusChipController({ getSettings, hasAdapterInput })`
  und nutzt ihn aus Settings-Sync, Paste-Flow, Init und dem Init-Failure-Pfad.
- `settings-sync` erhält nun `statusChip.chip`, `statusChip.refresh`,
  `statusChip.setSystemStatus` und `statusChip.composerMatch`.
- Die lokale DOM-`showIndicator`-Implementierung wurde durch den geteilten
  `page-indicator` mit einem theme-bewussten Wrapper ersetzt.
- `tests/content/status-chip-controller.test.ts` (6 Fälle) ergänzt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **137 Suites / 1377 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Statements 85,55 %, Branches 73,97 %, Functions 83,93 %, Lines 88,31 % |
| `tests/content/status-chip-controller.test.ts` | **6 / 6 PASS** |

Content-Script-Größe: 1.023 → **846 Zeilen**.

### Schritt 10 — Options-Allowlist-/Blocklist-Modelle

Erledigt:

- `src/options/allowlist-model.ts`, `src/options/blocklist-model.ts`
  und `src/options/list-error.ts` ergänzt.
- `options-model.svelte.ts` komponiert nun beide Modelle über den bestehenden
  Enterprise-Pfad `saveAndBroadcast`. Managed-Policy-Präzedenz und Audit-
  Emission bleiben in `saveAndBroadcast`; die Modelle erzeugen nur Setting-Patches.
- Die lokalen Allowlist-/Blocklist-Stores und -Methoden wurden aus dem Modell entfernt.
- `tests/options/allowlist-blocklist.test.ts` ergänzt, das Cross-List-
  Konflikte, Add/Remove und Kategorie-Updates abdeckt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **138 Suites / 1381 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Statements 85,43 %, Branches 73,89 %, Functions 83,74 %, Lines 88,24 % |
| `tests/options/allowlist-blocklist.test.ts` | **4 / 4 PASS** |

Options-Modellgröße: 852 → **814 Zeilen**. Verbleibende Options-/Popup-Domains brauchen
dieselbe Behandlung, wobei die Enterprise-Stores im Parent-Modell bleiben, bis
ihre eigenen Module existieren.

### Schritt 11 — Options Local AI und Settings-Actions

Erledigt:

- `src/options/local-ai-model.ts`, `src/options/local-ai-debug-model.ts`,
  `src/options/debug-fixtures.ts` und `src/options/settings-actions-model.ts` ergänzt.
- `local-ai-model.ts` behält den B2B-Managed-State-Refresh über einen optionalen
  `refreshSettings`-Hook. Wenn das Parent-Modell ihn liefert, aktualisieren Warm-up,
  Aktivieren/Deaktivieren von Local AI und erneutes Ausführen des System-Checks sowohl
  `settings` als auch `managed`; das eigenständige Modul funktioniert weiterhin mit
  den Refactor-Defaults.
- `options-model.svelte.ts` komponiert `localAi.model` und `settingsActions`;
  die lokalen System-Kompatibilitäts-/Warm-up-Funktionen und die lokalen Debug-
  Fixtures wurden entfernt.
- Der bestehende `saveAndBroadcast`-Pfad bleibt im Parent, daher sind
  `policy.changed`-Audit-Events und Managed-Locks unverändert.
- `tests/options/local-ai-model.test.ts` und
  `tests/options/settings-actions-model.test.ts` ergänzt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **140 Suites / 1388 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Statements 85,16 %, Branches 73,25 %, Functions 83,8 %, Lines 88,03 % |
| `tests/options/local-ai-model.test.ts` | **5 / 5 PASS** |
| `tests/options/settings-actions-model.test.ts` | **2 / 2 PASS** |

Options-Modellgröße: 814 → **582 Zeilen**.

### Schritt 12 — Options-Vault-Modell

Erledigt:

- `src/options/vault-model.ts` vom Basis-Refactor zum vollständigen
  B2B-Vault-Modell erweitert:
  - verschlüsselter Vault-State und Lock-State,
  - OS-Keystore-Wrap/Verfügbarkeit/Provider,
  - Passphrase setzen/ändern/entfernen, Entsperren, OS-Unlock, Lock und Reset,
  - Record-Update/-Delete, Export/Import, Clear-Unpinned,
  - Audit-Events für verschlüsselt/entsperrt/gesperrt/exportiert/zurückgesetzt.
- `options-model.svelte.ts` komponiert `vault.model` und nutzt
  `vault.refreshVaultState()` / `vault.refreshOsKeyStatus()` in Init und im
  Storage-Listener.
- Der Enterprise-Pfad `saveAndBroadcast` bleibt im Parent für Vault-Einstellungen.
- `tests/options/vault-model.test.ts` ergänzt, das Lock, Refresh, Passphrase-
  Pfade, OS-Verfügbarkeit, Record-Persistenz, Export/Import und Clear-Unpinned abdeckt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **141 Suites / 1396 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Statements 84,94 %, Branches 73,06 %, Functions 83,82 %, Lines 87,82 % |
| `tests/options/vault-model.test.ts` | **8 / 8 PASS** |

Options-Modellgröße: 582 → **409 Zeilen**.

### Schritt 13 — Options-Audit-Modell

Erledigt:

- `src/options/audit-model.ts` ergänzt mit:
  - `auditEvents`, `auditVerification`, `auditBusy`,
  - `refreshAudit()`, `verifyAudit()`, `exportAudit()`, `clearAudit()`,
  - `setAuditEnabled()`, `setAuditRetentionDays()`, `setAuditMaxEntries()`.
- `options-model.svelte.ts` komponiert `...audit`; die lokalen Audit-Stores und
  -Funktionen wurden entfernt.
- Das Audit-Modell ruft weiterhin `saveAndBroadcast` auf, daher bleiben Managed Locks und
  `policy.changed`-Audit im Parent-Pfad.
- `tests/options/audit-model.test.ts` ergänzt, das Query, Verify, Export,
  Clear und Settings-Writes abdeckt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **142 Suites / 1401 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Branches 73,03 %, Functions 83,93 %, Lines 87,9 % |
| `tests/options/audit-model.test.ts` | **5 / 5 PASS** |

Options-Modellgröße: 409 → **348 Zeilen**. Managed Policy bleibt im Parent-
Modell, bis ein dediziertes Policy-Modell landet.

### Schritt 14 — Options-Policy- und Rules-Modelle

Erledigt:

- `src/options/policy-model.ts` ergänzt:
  - besitzt den `managed`-Store,
  - `refresh()` liest `loadSettingsWithManaged()`, wendet effektive Settings an
    und exponiert den Managed-Policy-State.
- `options-model.svelte.ts` delegiert `refreshSettings` und den Managed-Storage-
  Listener an `policy.refresh()`.
- `src/options/rules-model.ts` ergänzt:
  - Regel-Diagnose,
  - Adapter-Health,
  - Regel-Treffer löschen,
  - lokaler Regel-Test über die Detektionspipeline,
  - Custom-Site-Berechtigungsgewährung und -Sync.
- Der Storage-Listener beobachtet weiterhin die Regel-/Adapter-Keys und delegiert an
  das Rules-Modell.
- `tests/options/policy-model.test.ts` und
  `tests/options/rules-model.test.ts` ergänzt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **144 Suites / 1406 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Branches 72,96 %, Functions 83,97 %, Lines 87,94 % |
| `tests/options/policy-model.test.ts` | **1 / 1 PASS** |
| `tests/options/rules-model.test.ts` | **4 / 4 PASS** |

Options-Modellgröße: 348 → **267 Zeilen**.

### Schritt 15 — Options-Enforcement und Popup-Navigation/Kategorien

Erledigt:

- `src/options/enforcement-model.ts` für `setEnforcementMode()` über
  den geteilten `saveAndBroadcast`-Pfad ergänzt.
- `src/popup/models/navigation-model.ts`,
  `src/popup/models/status-pill.ts` und
  `src/popup/models/categories-model.ts` ergänzt.
- `popup-model.svelte.ts` komponiert nun Navigation und Kategorien, re-exportiert
  die geteilten Typen (`TabId`, `TabDefinition`, `StatusPill`, `StatusTone`,
  `DetectionCategory`, `DetectionCategoryId`) und delegiert Kategorie-
  Apply/Toggle/Set/Restore an das Modell.
- `tests/popup/navigation-categories-model.test.ts` ergänzt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **145 Suites / 1410 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Branches 73,02 %, Functions 84,28 %, Lines 88,03 % |
| `tests/popup/navigation-categories-model.test.ts` | **4 / 4 PASS** |

Popup-Modellgröße: 582 → **531 Zeilen**.

### Schritt 16 — Popup-Vault- und Protection-Modelle

Erledigt:

- `src/popup/models/vault-model.ts` ergänzt (vom Basis-Refactor um
  `vaultLocked` erweitert).
- `src/popup/models/protection-model.ts`,
  `src/popup/models/ner-status-model.ts` und
  `src/popup/models/detection-config.ts` ergänzt.
- `popup-model.svelte.ts` komponiert nun beide Modelle:
  - Vault-Lock/Count und Memory-/Replacement-Einstellungen,
  - Enabled/WASM/NER/System/Composer-State,
  - NER-Warm-up/Refresh/Render und Page-Protection-Lookup.
- Managed Policy bleibt im Parent-Modell und wird während `init()` gesetzt, bevor
  das Protection-Modell initialisiert wird. Das Protection-Modell nutzt die
  bereits geladenen Settings (`getSettings()`), kann Managed-
  Präzedenz also nicht umgehen.
- `tests/popup/vault-model.test.ts` und
  `tests/popup/protection-model.test.ts` ergänzt (letzteres vom Refactor-
  Branch wiederverwendet und besteht weiterhin gegen das B2B-Modell).

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **147 Suites / 1422 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Branches 73,23 %, Functions 84,62 %, Lines 88,2 % |
| `tests/popup/vault-model.test.ts` | **3 / 3 PASS** |
| `tests/popup/protection-model.test.ts` | **9 / 9 PASS** |

Popup-Modellgröße: 531 → **355 Zeilen**.

### Schritt 17 — Popup-Settings- und Test-Modelle

Erledigt:

- `src/popup/models/settings-model.ts` ergänzt:
  - minConfidence/Debug/Clipboard-Stores,
  - NER-Modellauswahl und -optionen,
  - Options-/externe Links,
  - Settings-Writes über `saveAndBroadcast`; Debug schreibt direkt.
- `src/popup/models/test-model.ts` ergänzt:
  - Test-Input/Run-State/Result/Run-Count/Feedback-Zählungen,
  - Detection-Lauf mit Allowlist/Threshold/NER-Formatierung,
  - run-mock-Alias,
  - Feedback-Clear + Stats-Refresh.
- `popup-model.svelte.ts` komponiert beide Modelle. Protection/Test erhalten `nerModel`
  lazy vom Settings-Modell, was eine zirkuläre Initialisierung vermeidet und
  das Settings-Modell als einzigen NER-Modell-Eigentümer behält.
- `tests/popup/settings-model.test.ts` und
  `tests/popup/test-model.test.ts` ergänzt.

Verifikation:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npm test -- --runInBand` | **149 Suites / 1430 Tests PASS** |
| `npm run test:coverage -- --runInBand` | PASS; Branches 73,2 %, Functions 84,67 %, Lines 88,69 % |
| `tests/popup/settings-model.test.ts` | **5 / 5 PASS** |
| `tests/popup/test-model.test.ts` | **3 / 3 PASS** |

Popup-Modellgröße: 355 → **258 Zeilen**. Alle Popup-Domains sind nun extrahiert.
