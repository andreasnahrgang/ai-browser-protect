<!-- doc-face: internal -->

# ADR 0024 — Shared-Core-Paketierung: ein internes Core-Paket, eine Versionsquelle, ein `pgscan`

- **Status:** Angenommen – 2026-12-14 (CTO-Freigabe W8). Angenommen durch den CTO im Rahmen der W8-Freigabe am 2026-12-14; zuvor „Vorgeschlagen (Lane S9-F0.2)“
- **Datum:** 2026-12-14
- **Kontext:** Shared Core, Produktfamilie V1–V4, S9 Phase 0 (S0.2 Engine-Extraktion), Packaging und Release
- **Bezug:** [ADR 0015](0015-stream-b-aktivierung-architektur.md) · [ADR 0017](0017-produktfamilie-gateway-variante.md) · [ADR 0023](0023-channel-sequencing.md) · [Masterplan §8/§9](../management/master-weiterentwicklungsplan.md) · [CTO-Vorlage ADR-Nummern](../plans/cto-decision-file-ownership-and-adr-numbers.md) · [Kompatibilitätsmatrix](../status/compatibility.md) · `compatibility/manifest.json` · `schemas/engine.contract.md`
- **Ersetzt:** keines. Konkretisiert „Engine-Extraktion als versioniertes Artefakt“ (Masterplan S0.2, `master-weiterentwicklungsplan.md:115`) und die Shared-Core-Zeile der CTO-Vorlage (`cto-decision-file-ownership-and-adr-numbers.md:60`).

## Kontext

### 1. Der gemeinsame Kern ist heute ein Verzeichnis, kein Paket

Der gemeinsame Erkennungskern der Produktfamilie (ADR 0017:20-23) liegt in `mcp-server/src`. V3 und V4 importieren ihn per relativem Pfad:

- V3: `vs-plugin/src/extension.ts:14-17` (engine, findings, perf, policy), `vs-plugin/src/scan.ts:16`, `vs-plugin/src/paste.ts:9`, `vs-plugin/src/placeholders.ts:5`; `tsconfig.vs.json:17` kompiliert `mcp-server/src/**/*.ts` mit.
- V4: `gateway-service/src/server.ts:24-26` (engine, findings, redact), `gateway-service/src/ner.ts:5`, `gateway-service/src/mcp-hooks.ts:8`.
- Tests importieren denselben Pfad, z. B. `tests/vs-plugin/engine.smoke.test.ts:9-10` und `tests/gateway-service/golden-set.test.ts:4`.

Der Kern ist aber nicht nur `mcp-server/src`: Diese Dateien importieren rückwärts aus V1:

- `mcp-server/src/engine.ts:13` → `src/shared/message-types`
- `mcp-server/src/detector.ts:10-12` → `src/offscreen/ner/fixtures`, `src/offscreen/ner/types`, `src/shared/message-types`
- `mcp-server/src/findings.ts:6`, `mcp-server/src/policy.ts:5` und `:10`, `mcp-server/src/redact.ts:9`, `mcp-server/src/server.ts:13`

Die Abhängigkeit ist also bidirektional: V3/V4 greifen in das MCP-Produkt, und das MCP-Produkt greift in V1. `mcp-server` ist gleichzeitig Produkt und Kern-Heimat (`mcp-server/package.json:2`); der MCP-Tarball bündelt die Engine über `prepack` (`mcp-server/package.json:27`), V3 kopiert `dist-mcp` nach `mcp-dist` und `crate/pkg-node` nach `wasm-src` (`vs-plugin/scripts/sync-runtime.js:35-38`). Das ist heute ein funktionierendes, aber kein abgesichertes Modul.

### 2. Zwei `pgscan`-Implementierungen

Es gibt zwei Gate-CLIs mit demselben Namen:

| Implementierung | Quelle | Verhalten |
|---|---|---|
| Rust-Binärdatei | `crate/src/bin/pgscan.rs`, registriert in `crate/Cargo.toml:10-12` | `--stdin` und Dateien; Exit 0 = keine Findings, 2 = Findings, 1 = Fehler (`crate/src/bin/pgscan.rs:27-33`, `:186`); metadata-only Allowlist-Projektion; Tests im selben File |
| Node-Shim | `mcp-server/bin/pgscan.js`, als `bin` `pgscan` registriert (`mcp-server/package.json:9`) | nur `--stdin`; Ausgabe nur `files[].findings` (`mcp-server/bin/pgscan.js:33-40`); Exit 2 bedeutet **Fehler** (`:43`), nicht Findings |

Die Semantik ist invertiert: Ein Hook, der Exit 2 als „Findings“ liest, interpretiert den Node-Shim als sauberes Ergebnis oder umgekehrt. Der Vertrag liegt in `schemas/engine.contract.md`; nur die Rust-Variante setzt ihn vollständig um. Der Masterplan bezeichnet `pgscan` bereits als verifizierte Rust-CLI (`master-weiterentwicklungsplan.md:127`); der Claude-Hook dokumentiert `PGSCAN_PATH` (`mcp-server/README.md:138`).

### 3. Sieben Versionswerte, zwei doppelte Quellen

| Konzept | Wert | Quelle |
|---|---|---|
| Familienrelease / V1 | 0.6.0 | `package.json:3` (generiert zusätzlich `package-lock.json` und `manifest.json`, `scripts/version.js:22-46`) |
| MCP-Paket | 0.1.0 | `mcp-server/package.json:3` |
| MCP-Handshake | 0.6.0 | `SERVER_VERSION`, `mcp-server/src/server.ts:34` |
| Core-Engine (WASM) | 0.1.0 | `crate/Cargo.toml:3` |
| Gateway-Dienst | 0.1.0-spike | `gateway-service/src/server.ts:50` |
| Gateway-Chart | 0.1.0 / appVersion 0.6.0 | `gateway-service/helm/Chart.yaml:5-6` |
| VS-Code-Extension | 0.1.0 | `vs-plugin/package.json:5` |
| Kompatibilitätsmatrix Gateway | 0.1.0-spike | `compatibility/manifest.json:52` |

Mindestens zwei Konzepte haben zwei Quellen: der MCP-Server (Paket 0.1.0 vs. Handshake 0.6.0) und das Gateway (Dienst 0.1.0-spike vs. Chart 0.1.0/0.6.0). Das Chart zeigt bereits Drift: `appVersion: 0.6.0`, während der Dienst sich als `0.1.0-spike` meldet. `compatibility/manifest.json` liest diese Quellen nur ein (`scripts/check-compatibility.mjs:20-46`); es verhindert keine widersprüchlichen Werte.

### 4. Warum jetzt

S9 Phase 0 fordert die Engine-Extraktion als versioniertes Artefakt (CLI + HTTP-Service, Semver; `master-weiterentwicklungsplan.md:115`). Das ist Plattformarbeit, kein neuer Kanal: Die Ein-Stream-Regel aus ADR 0023 verbietet keine parallelen In-Product-/Plattform-Stränge (ADR 0023:50-51, `master-weiterentwicklungsplan.md:118`). Die ADR-Nummer 0024 ist dafür reserviert (`cto-decision-file-ownership-and-adr-numbers.md:60`).

## Entscheidung

### 1. Option B: internes Workspace-Paket `packages/core`

Der gemeinsame Kern wird ein **privates npm-Workspace-Paket** `@privacy-guardrail/core` unter `packages/core` (`private: true`, keine Veröffentlichung). Es enthält:

- die Engine-Adapter und Auswertung: `engine`, `detector`, `findings`, `policy`, `redact`, `perf`;
- die geteilten Verträge, die heute in V1 liegen: `src/shared/message-types`, `src/shared/enforcement`, NER-Provider-Interface sowie die von V2/V4 genutzten Provider;
- einen `index.ts` als einzige öffentliche Eintrittsfläche.

`mcp-server` bleibt das V2-Produkt (stdio-Server, Hook, Tarball), nicht die Kern-Heimat. V1–V4 hängen über eine deklarierte Paketabhängigkeit am Kern statt über relative Pfade.

**Begründung (kleinster nachhaltiger Schnitt):** Option B nutzt den vorhandenen Paketmanager (npm-Workspaces, keine neue Abhängigkeit), braucht keine Publish-Infrastruktur und kann mit Re-Export-Stubs schrittweise migriert werden. Sie ist die kleinste Option, die die Pfadkopplung strukturell entfernt; Option A dokumentiert sie nur, Option C fügt einen öffentlichen Vertrag ohne externen Konsumenten hinzu.

### 2. Option C ist zurückgestellt

Keine Veröffentlichung auf npm, solange kein Konsument außerhalb dieses Repositories existiert. Eine öffentliche Veröffentlichung bringt Publish-/Provenance-Aufwand, ein öffentliches API-Versprechen und eine Supply-Chain-Fläche für ein Datenschutzprodukt, deren Kern lokal laufen soll. Wiederaufnahme nur bei einem echten externen Konsumenten (siehe „Wiederaufnehmen, wenn“).

### 3. Eine Quelle pro Konzept, Manifeste generiert

- **Familienrelease:** `package.json` (Root) ist die einzige Eingabe. `npm run version:set` schreibt daraus alle Variantenmanifeste: `mcp-server/package.json`, `vs-plugin/package.json`, Gateway-Version, `gateway-service/helm/Chart.yaml` (`version` und `appVersion`) sowie die Literale in `compatibility/manifest.json`.
- **Core-Engine:** `crate/Cargo.toml` bleibt die eigene Semver-Quelle des WASM-Kerns; `packages/core/package.json` wird daraus gespiegelt (ein Konzept, eine Quelle). Der unterstützte Bereich (`compatibility/manifest.json:10`) bleibt eine gepflegte Politik, keine Ableitung aus der Version.
- **Keine Literale mehr:** `SERVER_VERSION` (`mcp-server/src/server.ts:27`) und `VERSION` (`gateway-service/src/server.ts:50`) werden aus einem generierten Versionsmodul importiert.
- **Drift-Gate:** `npm run version:check` (bestehend, erweitert) und `npm run check:compatibility` (`package.json:63`) schlagen bei Abweichung fehl; `docs/status/compatibility.md` bleibt generiert.

Die Varianten teilen damit einen Release-Train. Die Reife wird weiterhin über `status` in `compatibility/manifest.json` (public-beta/pre-release/spike) ausgedrückt, nicht über die Versionsnummer.

### 4. Ein `pgscan`: die Rust-Binärdatei

Die Rust-Implementierung (`crate/src/bin/pgscan.rs`) ist die einzige Gate-CLI. `mcp-server/bin/pgscan.js` und der `bin`-Eintrag `pgscan` (`mcp-server/package.json:9`) werden entfernt. Der Claude-Hook nutzt `PGSCAN_PATH` (`mcp-server/README.md:138`) und schlägt ohne Binary **fail-closed** mit klarer Meldung fehl.

Falls während der Übergangszeit ein Aufruf ohne Binary nötig ist, darf `mcp-server/bin/pgscan.js` höchstens ein dünner `exec`-Wrapper auf die Rust-Binärdatei sein (gleiche Exit-Semantik, kein zweiter Erkennungspfad). Die signierte Verteilung der Binärdatei ist eine offene Voraussetzung für GA2 (`docs/status/mcp-server-weiterentwicklung-maintenance.md:59`).

### 5. Grenzregel statt Konvention

Nach der Migration ist jeder Pfadimport zwischen Produkten verboten. `scripts/check-privacy-boundary.js:5` prüft heute Egress über `SOURCE_DIRS`; ein begleitender Import-Boundary-Check prüft, dass `mcp-server`, `vs-plugin`, `gateway-service` und `src` nur über `@privacy-guardrail/core` bzw. ihre eigenen Verzeichnisse importieren.

### 6. Kompatibilitäts- und Semver-Politik

- **Vertrag:** `schemas/engine.contract.md` ist die Grenze zwischen Core und Varianten. Core-Major = brechende Vertragsänderung; Minor = additive Felder/Erkennungen; Patch = Fehlerbehebung.
- **Varianten:** gleiche Familienversion; Unterstützung N und N-1, Deprecation mindestens zwei Minors oder 90 Tage (`compatibility/manifest.json:4-7`).
- **Unter 1.0 (heute):** Ein Minor darf brechen, aber jeder Bruch steht im CHANGELOG mit Migrationshinweis; kein stiller Bruch. Ab 1.0 gilt strikte Semver.
- **MCP-Tool-Schema und Engine-JSON:** additiv innerhalb eines Minors; Umbenennen/Entfernen nur mit Major.
- **Company-Secret-Bundles:** `bundleCoreRange` (`compatibility/manifest.json:14`) muss bei einem Core-Major im selben PR angepasst und gegen ein Beispielbundle geprüft werden.

## Migrationsschritte

Jeder Schritt ist ein eigener grüner Commit; die Reihenfolge hält den Baum jederzeit lauffähig.

0. **Baseline:** `npm test`, `npm run test:mcp`, `npm run test:gateway`, `npm run test:vs`, `npm run test:rust`, `npm run check:docs`, `npm run check:compatibility` grün festhalten.
1. **Bestandsaufnahme:** Alle grenzüberschreitenden Importe und alle aus V1 genutzten Module (`src/shared`, `src/offscreen/ner`) als Liste erfassen; sie definieren den Core-Umfang.
2. **Paket anlegen:** `packages/core/package.json` (`private`), Module verschieben, `index.ts` exportieren. In `mcp-server/src` einzeilige Re-Export-Stubs belassen; alle Tests müssen unverändert grün bleiben.
3. **Workspace verdrahten:** `workspaces` im Root, Abhängigkeit `@privacy-guardrail/core` in `mcp-server`, `vs-plugin` und Gateway; `tsconfig.mcp.json`, `tsconfig.vs.json`, `tsconfig.gateway.json` auf das Paket umstellen; `npm --prefix vs-plugin install` (`package.json:66`) durch workspace-fähiges Packaging ersetzen.
4. **Konsumenten umstellen:** V3/V4/Tests importieren aus dem Paket-Einstieg; Stubs entfernen; Import-Boundary-Check aktivieren.
5. **Versionen generieren:** `scripts/version.js` erweitern (`scripts/version.js:22-46`), Literale `SERVER_VERSION`/`VERSION` ersetzen, Chart und `compatibility/manifest.json` generieren; `version:check` in CI.
6. **`pgscan` konsolidieren (umgesetzt 2026-12-14):** Node-Shim und `bin`-Eintrag löschen, Hook auf `PGSCAN_PATH` mit Fail-closed-Meldung, README/Tests anpassen; binäre Verteilung dokumentieren.
7. **Packaging prüfen:** MCP-Tarball-E2E (`scripts/mcp-tarball-e2e.mjs`), VSIX-Bau und -Smoke (`npm run package:vs`), Gateway-Dist und Helm-Chart; erst dann die Kopierschritte aus `vs-plugin/scripts/sync-runtime.js` vereinfachen.
8. **Doku nachziehen:** `vs-plugin/README.md:123`, `docs/status/gateway-evidence-ledger.md:11` und die Modul-Reuse-Aussagen in ADR 0015 aktualisieren.

## Konsequenzen

- **Positiv:** Eine Kern-Wahrheit, eine deklarierte Abhängigkeit, eine Versionsquelle pro Konzept, ein Gate-Binary, eine technisch prüfbare Grenze.
- **Negativ:** Komplexere Build-Topologie (Workspace plus bestehende Kopierschritte); VSIX und MCP-Tarball müssen den Kern bündeln; ein Release-Train koppelt die Varianten; die Migration berührt viele Dateien.
- **Neutral:** `mcp-server` bleibt das V2-Produkt; der Kern wohnt nur nicht mehr dort.
- **Wiederaufnehmen, wenn:** ein externer Konsument den Kern braucht (dann Option C), eine Variante einen eigenen Release-Takt braucht (dann eine explizite Varianten-Versionsmap im Generator, weiterhin eine Quelle pro Konzept), oder die Workspace-Migration den Extension-Build übermäßig verteuert (dann Rückfall auf Option A plus Grenzregel, während Versions- und `pgscan`-Entscheidung bestehen bleiben).

## Alternativen

- **A) Monorepo-Pfadimporte beibehalten:** Kleinster heutiger Aufwand, aber die Grenze bleibt Konvention. `tsconfig.vs.json:17` kompiliert fremde Interna, und die bidirektionale Kopplung (`mcp-server/src/engine.ts:13` → `src/shared`) bleibt unsichtbar. Löst weder Versions- noch `pgscan`-Problem strukturell. Nur als Rückfall mit Grenzregel vertretbar.
- **B) Internes Workspace-Paket:** Empfohlen. Entfernt die Pfadkopplung ohne öffentlichen Vertrag und ist inkrementell migrierbar.
- **C) Getrennt veröffentlichtes npm-Paket:** Verworfen für jetzt. Erst sinnvoll mit einem externen Konsumenten; bis dahin zusätzlicher Publish-, Semver- und Supply-Chain-Aufwand ohne Nutzen.

## Risiken

| Risiko | Wirkung | Mitigation |
|---|---|---|
| Build-Pipeline bricht (webpack, tsc-Projekte, VSIX, Tarball) | Varianten liefern nicht mehr | Schrittweise Migration mit Re-Export-Stubs; jede Stufe grün; Packaging-Tests vor dem Entfernen der Kopierschritte |
| Versteckte Rückabhängigkeiten (V1-Module im Kern) | Grenze bleibt löchrig | Schritt 1 inventarisiert `src/shared` und `src/offscreen/ner`; Boundary-Check in CI |
| Versionsdrift während der Umstellung | Zwei Wahrheiten bleiben | Generator plus `version:check`; `compatibility.md` generiert |
| Entfernen des Node-`pgscan` bricht Hook-Nutzer ohne Binary | Hook schlägt fehl oder wird umgangen | Fail-closed-Meldung; signierte Binary-Verteilung; Übergangs-Wrapper nur als `exec`-Shim |
| Workspace-Abhängigkeit landet nicht im VSIX/Tarball | Laufzeitfehler beim Kunden | `package:vs` und Tarball-E2E als Pflicht-Gate; WASM-Pfad `PG_MCP_WASM_DIR` in beiden Artefakten testen |
| Lockstep-Releases | Unnötige Versionen für unbeteiligte Varianten | Revisit-Kriterium; Variantenmap im Generator, falls nötig |
| Core-Major bricht Company-Secret-Bundles | Kundenregeln laden nicht | `bundleCoreRange` im selben PR anpassen und mit Beispielbundle prüfen |

## Offene Punkte

1. **CTO-Gegenzeichnung:** Die ADR-Nummernvorlage ist noch nicht unterschrieben (`docs/plans/cto-decision-file-ownership-and-adr-numbers.md:91-99`).
2. **Binärverteilung:** Signierung und Plattform-Pakete für `pgscan` sind offen (`docs/status/mcp-server-weiterentwicklung-maintenance.md:59`).
3. **Core-Umfang:** Ob die Transformers.js-NER-Provider vollständig in den Kern wandern oder nur das Interface, entscheidet die Umsetzung anhand der V2/V4-Importe (`gateway-service/src/ner.ts:5-9`).
4. **Paketname:** `@privacy-guardrail/core` ist ein Vorschlag; bei einer späteren Veröffentlichung muss der Scope gehören.
5. **JetBrains:** Ein künftiger Kanal würde denselben Kern konsumieren; die Grenzregel ist darauf ausgelegt, aber nicht dagegen getestet.

## Was diese ADR nicht entscheidet

- Den Kanal-Slot oder die Reihenfolge V2→V3→V4 (ADR 0023).
- Die tatsächliche Code-Migration; diese ADR entscheidet die Struktur, die Schritte sind Umsetzungsplan.
- Datei-Eigentum an der Paste-/Overlay-Kette (`docs/plans/cto-decision-file-ownership-and-adr-numbers.md:22-39`).
- Lizenz-, Claim- oder Distributionsfragen der Varianten.

## Addendum 2026-12-22

Schritt 5 teilweise umgesetzt am 2026-12-22 im W1-Scope: nur das Handshake-Literal wurde manuell auf die Familienversion 0.7.0 angeglichen; der Generator bleibt offen. Evidence (2026-12-22, Branch `feat/w1-distribution`):
- `node -p "require('./package.json').version"` → `0.7.0` (exit 0).
- `node -p "require('./mcp-server/package.json').version"` → `0.1.0` (exit 0).
- `sed -n '34p' mcp-server/src/server.ts` → `const SERVER_VERSION = '0.7.0';` (exit 0).
- `node scripts/check-compatibility.mjs --write` → `[compatibility] wrote docs/status/compatibility.md` (exit 0; Artefakt `docs/status/compatibility.md:18` mit `handshake 0.7.0`).
- `npm run check:compatibility` → `[compatibility] manifest and generated matrix are consistent` (exit 0; Artefakt `compatibility/manifest.json:32`).
- `npm run test:mcp` → exit 0 (6 Suiten, 52 Tests bestanden; nach `npm run build:wasm`; ohne Build 51 bestanden, 1 übersprungen).
- `node scripts/mcp-tarball-e2e.mjs` → exit 0 (`mcp tarball e2e: ok`; Handshake-Banner `0.7.0`, 4 Tools, metadata-only `scan_text`, Hook-Deny, Installer).
- `node scripts/checks/check-capability-claims.js` → `22 claims, 0 drifted, 0 audit needed` (exit 0).
- `npm run check:docs` → `Documentation checks passed` (exit 0; Artefakt `docs/status/compatibility.md`).
- `git diff --no-index --exit-code docs/status/capability-claims.json skills/capability-truth-pass/examples/privacy-guardrail-claim-probe-map.json` → exit 0 (Maps byte-identisch).

Angleichung: `SERVER_VERSION` (MCP-Handshake) = Familienversion `0.7.0`;
paketlokale Versionen (`mcp-server/package.json` `0.1.0`, `vs-plugin/package.json`
`0.1.0`) bleiben eigene Paketversionen. Rework 2026-12-22 (Gate-Runde 1):
Statusflächen nachgezogen — `compatibility/manifest.json:32`,
`docs/status/compatibility.md:18`, `mcp-server/README.md:33-39`,
`docs/status/plan-family-sheet.md:12`,
`docs/status/mcp-server-weiterentwicklung-maintenance.md:20,109`,
`docs/management/CTO-Bericht-Privacy-Guardrail.md:82` (Stand 2026-12-22, W1).
Außerhalb des W1-Scopes weiter offen: `scripts/version.js`-Generator,
`VERSION` im Gateway (`gateway-service/src/server.ts:50`, `0.1.0-spike`),
Chart-`appVersion` (`gateway-service/helm/Chart.yaml:6`, `0.6.0`).
