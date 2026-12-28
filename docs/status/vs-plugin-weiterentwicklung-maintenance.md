<!-- doc-face: evidence -->
# VS-Code-Extension (Kanal B) — Weiterentwicklung & Maintenance

Stand: 2026-12-10 · Aktivierung und Architektur: `docs/adr/0015-stream-b-aktivierung-architektur.md` (angenommen 2026-12-10 — hebt die B-Rückstellung aus ADR 0014 auf) · Eigentümerentscheidungen 2026-12-10: `docs/adr/0016-eigentuemerentscheidungen-2026-12-10.md` (Kill-Kalender aufgehoben; G0-B erfüllt; Fork-Snippets zurückgestellt; B2-Start umgehend angeordnet) · Verbindlicher Umsetzungsplan: `docs/plans/vs-code-extension-bauplan.md` (B0–B3, GB-Gates) · Kanal A: [mcp-server-weiterentwicklung-maintenance.md](mcp-server-weiterentwicklung-maintenance.md)

> **Reifegrad: B0–B2 umgesetzt; Editor-E2E offen.** B0–B2 sind seit dem 2026-12-10 umgesetzt (Eigentümer-Anordnung: „setze den Bauplan um"; Evidenz siehe § 2.3). Die **E2E-Validierung im laufenden Editor steht aus** und läuft über die Eigentümer-Testanleitung, in die Reseller/Geschäftspartner eingebunden werden. Eine parallele Code-Lane arbeitet zeitgleich an `vs-plugin/`; dieses Dokument beschreibt **Prozess, Roadmap und Maintenance-Disziplin** und verweist für Umsetzungsdetails auf den Bauplan — nicht auf den Live-Zustand der Dateien.

## 1. Produkt-Steckbrief

| Feld | Wert |
|---|---|
| Produkt | VS-Code-Extension „VS Plugin“ (Stream B / Kanal B) |
| Ziel | Editor-nahe Guardrails für VS Code + Copilot: lokale Erkennung beim Öffnen/Speichern, deterministische Quick-Fix-Redaktion, Guardrail-Tools (`scan_text`/`redact`/`policy_check`) für Copilot-Sessions, Gates über Copilot-Hooks, Pre-Commit und CI |
| Status | **im Aufbau** — B0–B2 umgesetzt seit 2026-12-10 (ADR 0015); Editor-E2E offen; Claims erst mit Erreichen der genannten Gates (GB1/GB2) |
| Basis | Dieselbe Rust/WASM-Engine wie Chrome-Extension und MCP-Server; kein Netz-Egress; metadata-only |
| Architektur (verbindlich, ADR 0015 / Bauplan §2) | WASM **in-process** im Extension-Host (`crate/pkg-node` via `require`, Modul-Reuse aus `mcp-server/src`) · Gates über die `pgscan`-CLI (Copilot-Hooks, Pre-Commit, CI), nicht über den Editor-Prozess · MCP-Delivery: der bestehende A1-stdio-Server wird per `mcpServerDefinitionProviders` registriert (GA seit VS Code 1.102); Forks erhalten Config-Snippets (`.cursor/mcp.json`, `.devin/mcp_config.json`) · **keine proposed APIs** · `PG_MCP_WASM_DIR` zeigt im `.vsix` auf das gebündelte WASM-Verzeichnis; `mcp-server/src/engine.ts` wird dafür nicht verändert |
| Engine-Vertrag | [schemas/engine.contract.md](../../schemas/engine.contract.md) — geteilt mit Kanal A; Änderungsprozess identisch (siehe [mcp-server-weiterentwicklung-maintenance.md](mcp-server-weiterentwicklung-maintenance.md) § 3.2) |

## 2. Weiterentwicklung — B0 bis B3

B0–B2 sind seit 2026-12-10 umgesetzt (typgeprüft, Unit-getestet: 39/39 in `test:vs`, 10 Suiten; `.vsix` gebaut); die **E2E-Validierung im laufenden Editor steht aus** und läuft über die Eigentümer-Testanleitung, in die Reseller/Geschäftspartner eingebunden werden (GB1/GB2-Nachweis). B3 bleibt an positive Gates gebunden (zurückgestellt bis Konversion). Schritte, Abnahmen und Faktenbasis stehen verbindlich im Bauplan (`docs/plans/vs-code-extension-bauplan.md`, §3).

### 2.1 B0 — Fundament (1 PW, läuft seit 2026-12-10)

| Schritt | Inhalt | Fertig, wenn |
|---|---|---|
| B0.1 | ADR 0015 „WASM in-process + CLI für Gates“ mit Spike-Messung (Save-Pfad: in-process vs. pgscan-Spawn, p50/p95) | ADR angenommen (2026-12-10); Messwerte werden von der Umsetzung im ADR ergänzt (offen) |
| B0.2 | Gerüst `vs-plugin/` (package.json mit `mcpServerDefinitionProviders`-Contribution, tsconfig analog `tsconfig.mcp.json`, Jest-Konfiguration); `scripts/check-privacy-boundary.js` SOURCE_DIRS um `vs-plugin/src` erweitern | Guards ab Tag 1 grün (Umsetzung: parallele Code-Lane) |
| B0.3 | G0-Klärung für B: zwei Pilot-Commits mit nachweisbarem VS-Code/Copilot-Alltag | **Erfüllt** per Eigentümerdeklaration 2026-12-10 (ADR 0016; Nachweis beim Eigentümer, vertraulich) |

### 2.2 B1 — Extension-MVP (4–6 PW, in Umsetzung)

- **B1.1 Engine-Anbindung:** `require('crate/pkg-node')` im Extension-Host (Reuse `engine.ts`); inkrementeller On-open/On-save-Scan (debounced, gitignore-aware, Size-Caps, `onWillSaveTextDocument` + `waitUntil`); NER aus (on-demand = Folgeschritt); p95-Logging über das perf.ts-Modul.
- **B1.2 Diagnostics + Quick-Fix:** Diagnostics, Decorations, Problems-Anzeige; Quick-Fix „Ersetze mit `[TYP_N]`“ über das redact.ts-Modul (deterministisch, wertkonsistent); `Scan workspace`-Kommando + Status-Item.
- **B1.3 MCP-Registrierung + Packaging:** bestehenden stdio-Server registrieren; Config-Snippets für Cursor/Devin ins README; `.vsix`-Paketung; Marketplace-Publisher-Konto + Naming/Legal **vor** jedem Publish.
- **B1.4 FP-Ernstnahme:** Severity-Tuning (assistive → warn) gegen FP-Ermüdung auf dem S0.3-Korpus; SAST-Scope-Creep-Verbot dokumentiert (kein Secrets-/Bug-Scanner-Ausbau — GitGuardian-/Semgrep-Territorium).

**GB1 (Reviewer-Gate):**

- **On-save p95 < 150 ms** auf dem Referenz-Repo (inkrementell, ohne NER) — Messung als Budget, Befehl + Exit + Artefakt.
- **Quick-Fix deterministisch** (Test-Beleg); kein Originalwert in Diagnostics/Logs (metadata-only-Test analog GA1).
- **E2E-Smoke in sauberer VM:** VSIX installiert → Copilot listet `scan_text`/`redact`/`policy_check`.
- **Guard-Kette grün** (check:privacy-boundary auf `vs-plugin/src`, check:docs, eslint, Jest).

**Aktiv zu managende Gefahren (Bauplan):** Performance in Riesen-Repos (Erst-Demo-Killer), FP-Flut (stille Deinstallation), Marketplace-Review-Delays (früh einreichen).

### 2.3 B2 — Gates (umgesetzt am 2026-12-10)

**B2.1–B2.3 sind umgesetzt.** Artefakte und Verhalten:

- **B2.1 Copilot-Agent-Gate:** Hook `vs-plugin/src/hook/pg-hook.mjs` + Hook-Konfiguration; `preToolUse` → `permissionDecision: allow/deny`, deny bei High-Severity per Default, Grund metadata-only (`permissionDecisionReason`), **immer Exit 0**; internes 4-s-Deny vor dem Plattform-Timeout (`timeoutSec: 10`). Fail-open-Events als JSONL-Audit metadata-only in `.pg-guardrail/audit.jsonl`. Auslieferung: dokumentierte Hook-Datei + Consent-Installer-Kommando, **kein Silent-Install** (Produktentscheidung Bauplan §7.3).
- **B2.2 Pre-Commit + CI:** Consent-Installer mit QuickPick für lefthook/husky, Team-Consent, kein Fremd-`.git/hooks`; Templates: `pre-commit.mjs` (Exit 1 bei High-Severity), `github-workflow.yml`, `gitlab-ci.yml` (fail-on-severity). Terminal-Commits umgehen lokale Hooks — CI bleibt zweite Schicht (Bypass-Doku).
- **B2.3 Paste-Redaktion:** `DocumentPasteEditProvider` bietet „Einfügen mit Privacy Guardrail" an — **angeboten, nie erzwungen**; die API ersetzt eingefügten Inhalt und hat **keinen Deny-/Abbruch-Pfad** (Nie „blockt Paste"; Terminal-Paste liegt außerhalb).

**R2-Evidenz (Stand 2026-12-10):** `test:vs` 39/39 (10 Suiten) · Hook-Demo: Deny-Ausgabe metadata-only (kein Originalwert) · `check:privacy-boundary` deckt jetzt auch `.mjs` · `check:docs` grün (126 Dateien) · VSIX `privacy-guardrail-vs-0.1.0.vsix` (~5 MB, inkl. Hook + Templates + LICENSE) gebaut — Publikation wartet auf Eigentümer-Schritte (Publisher-Konto + Naming; `repository`-Feld und LICENSE vorbereitet).

**GB2 verbleibend — vier Owner-E2E-Punkte:** (1) echter Copilot-Agent-Deny im vertrauenswürdigen Workspace, (2) echte lefthook/husky-Installation plus `--no-verify`-Dokumentation, (3) Paste-Widget-Verhalten im Editor, (4) CI als Required-Check (Owner-/Reseller-Testschritte). **Ab GB2** darf kanalbezogen „PreToolUse-Deny für Copilot-Agent-Tools" behauptet werden (Preview-Status der Plattform mitgenannt).

- **Owner-E2E-Re-Run je Minor-Release gegen den finalen Stand (Befehl+Exit+Artefakt je Punkt).**

### 2.4 B3 — Enterprise (3–4 PW, nur bei Konversion aus B2)

- **B3.1 Policy-Rollout:** `AllowedExtensions` + AI-Policies (`ChatMCP`, `ChatAllowedMcpServers`, `ChatAllowManagedHooksOnly`) via ADMX/Intune; Intune-JSON-Falle (single-line string) in der Rollout-Doku. Nachweis: MDM-Rollout in einer Design-Partner-Org demonstriert.
- **B3.2 Fork-Matrix:** Open-VSX-Publishing; Tests Cursor (VSIX-Drop, `.cursor/mcp.json`, Agent ohne Copilot-Hooks) und Devin Desktop (`.devin/mcp_config.json`, keine Extension-Registration); ehrliche Claim-Matrix je Editor.
- **B3.3 Fleet-Status + SIEM** analog bestehender Extension-Module (metadata-only); eigenes `.vsix`-Signieren nur auf Kundenanforderung (dokumentierte Grenze: Sideload-`.vsix` ist keine Sicherheitsgrenze).

**GB3:** Rollout + Fork-Matrix demonstriert; Fleet ohne PII.

### 2.5 Aufwand und Verkaufsfenster

B0 1 PW + B1 4–6 PW + B2 3 PW = **8–10 PW bis GB2** (Verkaufsfenster); B3 3–4 PW → **11–14 PW kumuliert** (±30 %).

### 2.6 Kill-Kalender und Watch-Item

- **Kill-Kalender aufgehoben per Eigentümerentscheid 2026-12-10 (ADR 0016):** Es gibt keinen automatischen Investitionsstopp mehr zu festen Terminen (die Regeln „GA2+8 Wochen ohne zahlenden Pilot" aus ADR 0014 und „GB2+8 Wochen" aus ADR 0015 sind aufgehoben; Begründung: Kundenzusagen liegen vor). **Die Gate-Nachweislogik bleibt unberührt:** GA1/GA2, GB1, GB2 verlangen weiterhin Evidenz (Befehl + Exit + Artefakt), bevor kanalbezogene Claims freigegeben werden. Streams enden künftig nur durch explizite Eigentümerentscheidung.
- **Watch-Item `vscode#304930`** (Microsofts natives „Sensitive Data Masking“): **monatlich prüfen**, Ergebnis im Status-Dokument festhalten. Der offene Feature-Request beschreibt exakt das B1-Feature-Set (Pre-Send-Masking) und ist nicht angenommen (Faktenbasis im Bauplan, verifiziert 2026-12-10). **Nimmt Microsoft ihn an oder liefert natives Masking → B3-Freigabe entfällt** (B3-Stopp), Positionierung neu bewerten — Commoditizing-Risiko. (Dieser Watch war nicht Teil der Kill-Kalender-Aufhebung und bleibt aktiv.)

### 2.7 Fork-Markt (Cursor, Devin Desktop) — Snippets zurückgestellt, Umstand dokumentiert

**Eigentümerentscheid (ADR 0016, 2026-12-10, wörtlich):** „Eine spezielle Cursor-Devins-Snippets-Entwicklung ist per heute nicht notwendig, da dazu Kunden und Verkaufspartner fehlen. Dokumentiere diesen Umstand und die Entwicklung der Snippets ausdrücklich und ausführlich oder entwickle die Snippets, wenn der Aufwand weniger als eine Woche beträgt."

**Umstand:** Es gibt aktuell weder Kunden noch Verkaufspartner, die Cursor oder Devin Desktop als Ziel-Editor nachfragen. Die Kernzielgruppe (EU/DACH-regulierte Unternehmen) arbeitet laut Piloten im VS Code/Copilot-Kontext; Forks sind Bonus-Markt (Enterprise-Stufe B3).

**Ist-Zustand:** `vs-plugin/README.md` enthält generische, **ungetestete** Config-Snippets (`.cursor/mcp.json`, `.devin/mcp_config.json`), die den bestehenden stdio-Server einbinden. Sie wurden in keiner echten Cursor-/Devin-Installation gelaufen; Pfade, Verhalten und ob der Agent-Modus die Tools tatsächlich nutzt, sind unbestätigt. Nach der Claim-Disziplin tragen sie deshalb einen Ungetestet-Hinweis.

**Aufwandsschätzung (für die „unter einer Woche"-Bedingung aus ADR 0016):**
- Cursor allein: ~½–1 Tag — VSIX-Drop-Installation (belegt möglich, Bauplan F9), `.cursor/mcp.json` eintragen, Agent-Nutzung der Tools manuell prüfen; Voraussetzung ist eine lokale Cursor-Installation.
- Devin Desktop: **nicht ohne Zugang verifizierbar** (Account-gebunden; Extensions können dort ohnehin keine MCP-Server registrieren, nur Config-Datei — Bauplan F9). Der Aufwand ist nicht abgeschlossen schätzbar, solange kein Account/Prospect-Zugang existiert.
- Gesamtwertung: Der Cursor-Teil läge unter der Wochen-Schwelle, aber **ohne Devin-Zugang und ohne Kundenzug wäre das Ergebnis erneut ein teilweise ungetesteter Zustand** — genau der Zustand, den die Rückstellung vermeiden soll. Daher wird gemäß der primären Eigentümer-Anweisung („per heute nicht notwendig") **dokumentiert statt entwickelt**.

**Wiederaufnahme-Trigger:** Der erste Prospect, Reseller oder Pilot, der Cursor oder Devin Desktop produktiv nutzt. Dann läuft der Fork-Spike als Baustein B3.2: Cursor per VSIX-Drop installieren und `.cursor/mcp.json` real testen; Devin `.devin/mcp_config.json` mit Account-Zugang verifizieren; Ergebnis ist eine ehrliche Claim-Matrix je Editor (Fork-Agent-Modi bleiben assistiv — Hooks sind Copilot-Harness-only).

**Pflicht bis dahin:** Snippets im README behalten den Ungetestet-Hinweis; kein Fork-Claim ohne Test-Beleg; Fork-Support-Anfragen verweisen auf diese Dokumentation und den Trigger.

## 3. Risiken (Auswahl; Bauplan §5 mit verankerter Gegenmaßnahme)


| Risiko | Gegenmaßnahme (verankert) |
|---|---|
| Commoditizing durch Microsoft (#304930) | monatlicher Watch; Differenzierung über Rust/WASM-PII-Engine, typisierte Redaktion, metadata-only-Nachweis, EU/DACH-Begleitung statt nur Masking |
| Copilot-Hooks sind Preview; Timeout = fail-open | Hook-Budget ≤ 1 s; Fail-open-Event-Logging als Produktfeature; CI als zweite Schicht |
| Wettbewerb auf derselben Hook-Primitive (Maskflare, GitGuardian) | nicht auf Hook-Masking allein positionieren; Burggraben = Engine + Nachweis + Begleitung |
| FP-Ermüdung → stille Deinstallation | Severity-Tuning-Kalender in B1.4; S0.3-Korpus als objektiver Schiedsrichter |
| Performance in Riesen-Repos (Save-Pfad blockiert die UI) | inkrementell, debounce, Size-Caps, GB1-Messung auf Referenz-Repo, NER strikt on-demand |
| Fork-Support-Last ohne Enterprise-Deal | Fork-Claims assistiv; Support-Grenze im README |
| Marketplace-Review-Delays | früh einreichen; VSIX-Variante für Piloten parallel halten |

## 4. Maintenance-Routine (ab B0 / Tag 1)

### 4.1 Guard-Kette

- **`npm run check:docs`** nach jeder Markdown-Änderung.
- **`npm run check:privacy-boundary`:** `vs-plugin/src` tritt ab B0 in die SOURCE_DIRS von `scripts/check-privacy-boundary.js` ein (B0.2; Erweiterung erfolgt in der parallelen Code-Lane) — dasselbe Egress-Verbot wie für `src/` und `mcp-server/src`.
- **Jest-Suite `test:vs`** (Einrichtung ab B0 durch die Umsetzung; Bauplan §6) plus `npm run test:mcp` für die geteilten Module.
- **eslint** sowie gortex `change(operation:"impact")` vor Mutationen und `detect` danach (Bauplan §6).
- **R2-Regel:** kein Gate ohne Befehl + Exit-Status + Artefakt.

### 4.2 Modul-Reuse-Pflicht — keine zweite Engine-Implementierung

`mcp-server/src` (engine/findings/policy/redact/perf) wird unverändert gebündelt; `vs-plugin/` enthält nur Editor-Adapter (Diagnostics, CodeActions, MCP-Registrierung). **Keine zweite findings-/redact-Implementierung.** Beweisführung des geteilten Pfads: dieselben Module treiben den MCP-Server (13/13 Tests; Evidenz: [mcp-server-a1-status.md](mcp-server-a1-status.md)). **Keine proposed APIs** im `.vsix` (Fork-Kompatibilität); Paste-Provider und On-Save-Listener sind stabile APIs.

### 4.3 Engine-Vertrag geteilt mit Kanal A

Eine Engine, ein Vertrag: [schemas/engine.contract.md](../../schemas/engine.contract.md). Nur additive Änderungen; Bruch = Version-Bump in `crate/Cargo.toml` + beide Contract-Testsuiten + Vertrags-Update, in derselben Änderung. Der Prozess ist in [mcp-server-weiterentwicklung-maintenance.md](mcp-server-weiterentwicklung-maintenance.md) § 3.2 verbindlich beschrieben und gilt für beide Kanäle unmittelbar.

### 4.4 metadata-only-Kernbeweis — analog GA1

Pflicht-Regression: **kein Originalwert in irgendeiner Extension-Ausgabe** — Diagnostics, Logs, Quick-Fix-Metadaten, MCP-Responses. Dasselbe Beweisformat wie im A-Stream (dort § 3.3).

### 4.5 Kill-Kalender-Entscheidung und Watch

Kill-Kalender per ADR 0016 (2026-12-10) aufgehoben — Gate-Nachweislogik unberührt (siehe 2.6); `vscode#304930`-Watch monatlich mit Ergebnis im Status-Dokument.

## 5. Claim-Regeln für Kanal B (Bauplan §4; bis GB2 zu finalisieren)

| Claim | Status | Bedingung |
|---|---|---|
| „Scannt beim Speichern/Öffnen lokal (Budget p95 < 150 ms, inkrementell, ohne NER)“ | ab GB1 | Messung als Budget, keine Feldgarantie; „Laborkorpus“-Formulierung für FP-Raten |
| „Ersetzt erkannte Fundstellen deterministisch per Quick-Fix“ | ab GB1 | Test-Beleg |
| „Stellt Guardrail-Tools für Copilot Chat/Agent bereit (scan/redact/policy_check)“ | ab B1.3 | VS Code + Copilot; Forks via Config-Snippets |
| „PreToolUse-Deny für Copilot-Agent-Tools“ | ab GB2 | **Preview-Status der Plattform nennen; Fail-open bei Timeout dokumentieren** |
| „Redigiert beim Einfügen im Editor“ | nur nach positivem B2.3-Spike | **Nie „blockt Paste“** |
| „Schützt Cursor-/Devin-Agent-Modi“ | **nie** | Hooks sind Copilot-Harness-only; Fork-Agent-Modi bleiben **assistiv** |
| „Ersetzt DLP/SAST/Secrets-Scanner“ | **nie** | Grenze zu GitGuardian/Semgrep dokumentiert |

Konkret für alle B-Texte:

- **Nie „blockt Paste“:** `DocumentPasteEditProvider` **ersetzt** eingefügten Inhalt (Redaktion durchsetzbar), hat aber **keinen Abbruch-/Deny-Pfad**; Terminal-Paste liegt außerhalb, die System-Zwischenablage ist nicht abfangbar. „Blockt“ ist ab GB2 nur für die **konfigurierten Gates** (Copilot-Hook-Deny, Pre-Commit, CI) zulässig.
- **Copilot-Hooks immer mit Preview-Status nennen;** Fail-open bei Timeout gehört in dieselbe Aussage.
- **Fork-Agent-Modi (Cursor/Devin) bleiben assistiv** — keine Schutz-Claims für deren Agent-Modi.
- Verbotene Überclaims (garantiert, 100 %, non-bypassable, zertifiziert, absolutes „sicher“) bleiben verboten: [claim-matrix.md](claim-matrix.md), [marketing-claim-matrix.md](marketing-claim-matrix.md) §4.

## 6. Offene Punkte (Auswahl; Bauplan §7)

1. ~~G0-B-Fixierung~~ **erfüllt** per Eigentümerdeklaration 2026-12-10 (ADR 0016; Nachweis vertraulich beim Eigentümer).
2. **Hook-Delivery-Produktentscheidung vor B2.1:** dokumentierte Hook-Dateien + Consent-Installer (Empfehlung: keine stillen Schreibzugriffe in `.github/hooks/` aus der Extension) vs. Komfort-Installer.
3. **Naming/Publisher (Eigentümer-Aktionen, konkret):**
   - Azure-DevOps-Organisation anlegen (falls noch nicht vorhanden) und persönlichen Zugriffstoken (PAT) mit Marketplace-Berechtigung erzeugen;
   - `vsce login <publisher-id>` mit der endgültigen Publisher-ID (derzeitiger Platzhalter im Manifest: `privacy-guardrail-dev`);
   - Namens-/Markenklärung (betrifft auch `pgscan` und den Extension-Namen `privacy-guardrail-vs`) — Ergebnis in das Manifest und die Claim-Dokumente übernehmen;
   - erst danach `vsce publish`.
   - **Vorbereitet am 2026-12-10:** `repository`-Feld im Extension-Manifest (GitHub-URL des B2B-Remotes) und LICENSE-Datei (Apache-2.0) im Extension-Root — die beiden `vsce`-Warnungen sind damit adressiert.
4. **Masterplan-/Evaluierungskorrektur:** falsch referenzierte Issue-Nummer #312890 (Bauplan F2) — Korrekturvorschlag liegt beim Dokumenten-Owner.
5. **Mini-Spikes (unverifiziert):** Paste-Bypass-Pfade (`Ctrl+Shift+V`, Plain-Text) → **B2.3 läuft jetzt** · Cursor-Support für `mcpServerDefinitionProviders` → B3.2 (zurückgestellt, §2.7) · Force-Enable managed MCP in VS Code → B3.1 · Copilot-Trust-Center-„PII-Filter“ (nur falls kommerziell relevant).
6. **Fork-Snippets (Cursor/Devin):** zurückgestellt per ADR 0016 — Umstand, Aufwandsschätzung, Trigger und Pflichten in §2.7 dokumentiert.

## 7. Quellen und Pflege

- **Umsetzungsplan (verbindlich):** `docs/plans/vs-code-extension-bauplan.md` — B0–B3-Schritte, GB-Gates (§3), Claim-Matrix VS-Plugin (§4), Risiken (§5), Verifikations-Disziplin (§6), Offene Punkte (§7). Intern per ADR 0013, daher Textpfad.
- **Architektur-/Aktivierungsentscheid:** `docs/adr/0015-stream-b-aktivierung-architektur.md` (Textpfad) · **Kanal-Rahmen und Kill-Regeln:** `docs/management/master-weiterentwicklungsplan.md` §8 (Textpfad).
- **Kanal A (Engine, Vertrag, Guard-Kette, geteilte Module):** [mcp-server-weiterentwicklung-maintenance.md](mcp-server-weiterentwicklung-maintenance.md) · Ist-Evidenz A1: [mcp-server-a1-status.md](mcp-server-a1-status.md) · Engine-Vertrag: [schemas/engine.contract.md](../../schemas/engine.contract.md) · Claims: [claim-matrix.md](claim-matrix.md), [marketing-claim-matrix.md](marketing-claim-matrix.md)
- **Pflege dieses Dokuments:** bei GB-Übergängen (GB1/GB2), Kill-/Watch-Entscheidungen und Änderungen an Guard-Kette oder Engine-Vertrag aktualisieren; neue Ist-Aussagen nur mit Evidenz der Umsetzungslane.
