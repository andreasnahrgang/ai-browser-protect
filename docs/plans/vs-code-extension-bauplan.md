<!-- doc-face: internal -->
> Interner Arbeitsplan (ADR 0013) — keine externen Claims. Beschreibt Ziele und Schritte, nicht den Ist-Zustand. Begriffe wie „blockt" beziehen sich ausschließlich auf konfigurierte Gates.

# VS-Code-Extension („VS Plugin", Stream B) — Schritt-für-Schritt-Bauplan

Stand: 2026-12-10 · Kanal-Definition: Masterplan §8 (docs/management/master-weiterentwicklungsplan.md) · Detail-Quelle: Evaluierung §3.3 (docs/strategy/mcp-server-vs-plugin-evaluierung.md) · Zurückstellung: [ADR 0014](../adr/0014-mcp-server-stream.md) (B bleibt zurückgestellt, solange der MCP-Stream läuft) · A1-Status: [docs/status/mcp-server-a1-status.md](../status/mcp-server-a1-status.md)

> **Update 2026-12-10 (nachtragend zum Stand oben):** Der Eigentümer hat die Umsetzung angeordnet — die Rückstellung aus ADR 0014 ist aufgehoben (ADR 0015, docs/adr/0015-stream-b-aktivierung-architektur.md). B0/B1 laufen seit heute; der Plan bleibt sonst unverändert gültig, GB-Tore und Kill-Kalender unverändert.

> **Umsetzungsstand (2026-12-10):** B0–B1–B2 umgesetzt am 2026-12-10 (ADR 0015/0016); B2-E2E (Editor) offen; B3 zurückgestellt bis Konversion; Kill-Kalender gemäß ADR 0016 aufgehoben.

## 0. Rahmen und Reihenfolge

- **Ein-Stream-Regel (Masterplan §8):** Stream B startet erst, wenn der MCP-Stream entschieden ist (zahlender Pilot nach GA2 → weiter A3/A4; Kill nach GA2+8 Wochen → B kann aktiviert werden) **oder** der Eigentümer die Priorität explizit umordnet. Dieser Plan ist Vorbereitung, kein Startauftrag für Code.
- **Voraussetzungen für B-Code (Masterplan):** G0 (Pilot-Commits, die VS-Code/Copilot im Alltag nutzen — vgl. Evaluierung Z. 172: „Stream B zuerst, wenn sie mit Copilot im VS Code arbeiten") + G1 (erfolgreicher Pilot des ersten Kanals oder dessen dokumentiertes Ende).
- **Was sich seit der Evaluierung geändert hat (Delta A1):**
  1. Die Engine läuft bewährt in Node: `crate/pkg-node` (CJS-Glue, self-initializing `require`) treibt den MCP-Server (13/13 Tests grün). Der Extension-Host ist derselbe Node-Runtime-Typ → die WASM-Anbindung ist kein Risiko mehr, sondern wiederverwendeter Code.
  2. `pgscan` (Rust-CLI) existiert als MVP (S0.2b) — der Hook-Gate-Pfad für B2 hat seine Binary.
  3. VS-Code-Seitig hat sich die Plattform bewegt: offizielle Agent-Hooks (Preview), MCP-Hosting-GA (1.102), und die Paste-API-Frage ist jetzt beantwortbar (§ 1). Die Coverage-Matrix-Annahme „IDE-Agent-Kontext: warnt, kein Gating" ist überholt — Details unten.

## 1. Faktenbasis Dezember 2026 (Quellen, verifiziert 2026-12-10)

| # | Fakt | Quelle | Konsequenz für den Plan |
|---|---|---|---|
| F1 | Microsofts natives „Sensitive Data Masking" (**vscode#304930**) ist **offen, nicht angenommen, nichts geliefert** (feature-request, seit Okt 2026 unverändert; Copilot-Changelog: 0 Treffer zu mask/redact). Der Request beschreibt allerdings exakt unser B1-Feature-Set (Pre-Send-Masking, `.copilot-sensitive`). | github.com/microsoft/vscode/issues/304930 | Fenster bleibt offen; Commoditizing-Risiko für B1 dokumentieren und monatlich prüfen (§ 7). |
| F2 | **Paste-API:** `DocumentPasteEditProvider` (stabil seit 1.97) **ersetzt** eingefügten Inhalt (Redaktion durchsetzbar), hat aber **keinen Abbruch-/Deny-Pfad**; Terminal-Paste liegt außerhalb; System-Zwischenablage nicht abfangbar. **Korrektur:** Die im Masterplan/Evaluierung zitierte Nummer #312890 ist ein anderes, geschlossenes Issue (Read-only-Dateien für Extensions) — der dortige Name „DocumentPasteEditProvider" ist richtig, die Nummer falsch. | code.visualstudio.com/api/references/vscode-api (DocumentPasteEditProvider); github.com/microsoft/vscode/issues/312890 | „Blockt Paste" ist **nie** claimbar; best-effort „Redigiert beim Einfügen" erst nach Spike (B2.3). Masterplan-Korrektur als Offener Punkt (§ 7.5). |
| F3 | **Copilot-Agent-Hooks (offiziell, Preview):** `preToolUse` mit `permissionDecision: allow/deny/ask`, `permissionDecisionReason` und Argument-Rewriting (`modifiedArgs`); gemeinsames Harness für VS Code, Copilot App und Copilot CLI. Kommando-Hooks: **fail-closed bei Fehler/Exit ≠ 0, fail-open bei Timeout**. Hook-Dateien: `.github/hooks/*.json`, `~/.copilot/hooks/*.json`, inline in Settings; Enterprise: `ChatHooks`, `ChatAllowManagedHooksOnly`. **Extensions können Hooks nicht via package.json contribute** — nur Dateien schreiben. | code.visualstudio.com/docs/agent-customization/hooks; docs/.../hooks-reference (DateApproved 07/2026) | B2 bekommt ein echtes IDE-Agent-Gate (deny bei High-Severity). Zwei Pflichten: Hook-Budget (Timeout = fail-open) und dokumentierte Hook-Dateien statt Silent-Install (Produktentscheidung § 7.3). |
| F4 | **MCP-Hosting:** `contributes.mcpServerDefinitionProviders` + `vscode.lm.registerMcpServerDefinitionProvider` (GA seit 1.102); statische Definitionen (stdio) werden an Copilot-Sessions weitergereicht; `resolveMcpServerDefinition` für Copilot nicht unterstützt. Enterprise-Policies: `ChatMCP`, `ChatAllowedMcpServers` (≥1.130), `ChatAllowManagedMcpServersOnly` (≥1.132). Force-Enable des Servers unbelegt. | code.visualstudio.com/api/extension-guides/ai/mcp; policyData | B1 kann den **bestehenden A1-stdio-Server unverändert** in Copilot registrieren — Werkzeuge `scan_text`/`redact`/`policy_check` ohne neuen Server-Code. |
| F5 | **On-Save:** `workspace.onWillSaveTextDocument` + `waitUntil` blockiert den Save, seriell mit allen anderen Extensions; kein dokumentiertes Latenzlimit — <150 ms ist Design-Budget, jede Millisekunde nutzersichtbar. Autosave/Focus-Out feuern ebenfalls. | vscode.d.ts; API-Referenz | Budget-Test ist GA-Bestandteil (GB1); NER bleibt on-demand, nicht im Save-Pfad. |
| F6 | **.vsix/Marketplace:** Marketplace signiert und VS Code verifiziert Signaturen seit 1.74; aber `extensions.allowed` prüft nur selbst deklarierte IDs, nicht die Herkunft — Sideload-.vsix ist keine Sicherheitsgrenze. | code.visualstudio.com/updates/v1_74; enterprise/extensions | Eigenes Signieren nur bei Kundenanforderung (B3); Doku-Grenze ehrlich benennen. |
| F7 | **Enterprise-Policies:** `AllowedExtensions` (≥1.96, Intune/ADMX/MDM), JSON-Falle: muss single-line string sein (Intune-Reibung dokumentiert: #281840). Durchsetzung lebt **innerhalb der VS-Code-Binary** — Forks ignorieren sie. Schwächer als Chrome Managed Storage, wie der Masterplan vermutet. | code.visualstudio.com/docs/enterprise/policies; github.com/microsoft/vscode/issues/281840 | B3-Rollout-Doku mit Intune-Stolperfallen; Fork-Realität in Claim-Matrix. |
| F8 | **Wettbewerber:** GitGuardian-Extension scannt on-save Secrets via gebündeltem `ggshield`, braucht Account + API-Quota (10k/Monat frei), MIT-Code, kein PII/NER, keine Redaktion; bewegt sich Richtung AI-Hooks/MCP-Inventar (Endpoint Protection). Maskflare vermarktet bereits Copilot-Hook-basiertes Masking. | docs.gitguardian.com/ggshield-docs/integrations/ide-integrations/vscode; gitguardian.com/pricing; maskflare.com/integrations/vscode | Differenzierung: local-only ohne Account/Quota, inhaltsbewusst PII, typisierte Redaktion + EU-Story. Hook-Primitive ist commodity — der Burggraben ist Engine + Nachweis + Begleitung. |
| F9 | **Fork-Matrix:** Cursor installiert via Open-VSX-Proxy, VSIX-Drop funktioniert, MCP via `.cursor/mcp.json`; `mcpServerDefinitionProviders`-Support unbelegt. Devin Desktop (ex-Windsurf): Extensions können dort **keine** MCP-Server registrieren (Drittanbieter-Beleg); MCP via `.devin/mcp_config.json`. **Hooks sind Copilot-Harness-only** (Cursor-Agent nutzt sie nicht). Keine proposed APIs verwenden. | forum.cursor.com/t/109138; docs.devin.ai; Mnemoverse-Doku 2026-11 | Forks bekommen Config-Snippets statt Auto-Registration; Fork-Agent-Modi bleiben assistiv — Claim-Matrix je Editor. |
| F10 | **Kein natives Copilot-PII-Filter heute:** Content-Filterung = Harm-Content-Safety, Content-Exclusion schließt aus (statt zu redigieren), Business/Enterprise-only; Trust-Center-„PII-Filter"-FAQ mehrdeutig und unbelegt. | docs.github.com (Responsible use, content exclusion) | Nicht auf „Microsoft hat nichts" als Dau claim bauen — belegbar ist nur der Stand 2026-12. |

## 2. Architektur-Entscheidungen (ADR 0015, vor jedem B1-Code)

1. **WASM in-process statt CLI im Editor-Pfad (Empfehlung, als Vorschlag zur ADR):** Die Evaluierung empfahl CLI („eine Engine, ein Signaturweg"). Seit A1 ist der Node-In-Prozess-Pfad (pkg-node via `require`) derselbe bewährte Weg wie im MCP-Server — kein Prozess-Spawn pro Save, das <150-ms-Budget bleibt erreichbar. **Beide Wege bleiben im Produkt:** in-process für Editor-UX (B1), `pgscan`-CLI für Hook-/CI-Gates (B2) — eine Engine, ein Vertrag ([schemas/engine.contract.md](../../schemas/engine.contract.md)). Der 30-Minuten-Spike in B1.1 misst beide Pfade nach; das Ergebnis ist die ADR-Evidenz.
2. **Modul-Reuse:** `mcp-server/src` (engine/findings/policy/redact/perf) wird unverändert gebündelt; `vs-plugin` enthält nur Editor-Adapter (Diagnostics, CodeActions, MCP-Registrierung). Keine zweite findings-Implementierung.
3. **MCP-Delivery dreistufig:** a) Auto-Registration via `mcpServerDefinitionProviders` (VS Code + Copilot), b) README-Snippets `.cursor/mcp.json` / `.devin/mcp_config.json` (Forks, F9), c) der bestehende `.mcp.json`-Weg bleibt dokumentiert. Ein Server, alle Clients.
4. **Keine proposed APIs** im `.vsix` (Fork-Kompatibilität, F9); Paste-Provider und On-Save-Listener sind stable APIs.

## 3. Bauplan — B0 bis B3

### B0 — Fundament (1 PW, nach Stream-Freigabe)

| Schritt | Inhalt | Fertig, wenn |
|---|---|---|
| B0.1 | ADR 0015 „WASM in-process + CLI für Gates" mit Spike-Messung (Save-Pfad: in-process vs. pgscan-Spawn, p50/p95) | ADR angenommen, Messwerte im ADR |
| B0.2 | Gerüst `vs-plugin/` (package.json mit `mcpServerDefinitionProviders`-Contribution, tsconfig analog `tsconfig.mcp.json`, Jest-Konfiguration); `scripts/check-privacy-boundary.js` SOURCE_DIRS um `vs-plugin/src` erweitern | Guards ab Tag 1 grün |
| B0.3 | G0-Klärung für B: Pilot-Commits, die nachweislich mit Copilot im VS Code arbeiten (Owner-Aktion; Fixierung analog ADR-0014-Muster) | 2 Commits dokumentiert |

### B1 — Extension-MVP (4–6 PW)

| Schritt | Inhalt | Abnahme |
|---|---|---|
| B1.1 | Engine-Anbindung: `require('crate/pkg-node')` im Extension-Host (Reuse engine.ts); inkrementeller On-open/On-save-Scan (debounced, gitignore-aware, Size-Caps, `onWillSaveTextDocument` + `waitUntil`); NER aus (on-demand = Folgeschritt); p95-Logging via perf.ts-Modul | Contract-Tests gespiegelt; Save-Pfad p95 <150 ms auf Referenz-Repo (inkrementell, ohne NER) |
| B1.2 | Diagnostics + Decorations + Problems-Anzeige; Quick-Fix „Ersetze mit `[TYP_N]`" über redact.ts-Modul (deterministisch, wertkonsistent); `Scan workspace`-Kommando + Status-Item | Quick-Fix deterministisch (Test-Beleg); kein Originalwert in Diagnostics/Logs (metadata-only-Test analog GA1) |
| B1.3 | MCP-Registrierung des bestehenden stdio-Servers (`mcpServerDefinitionProviders`); Config-Snippets Cursor/Devin in README; `.vsix`-Paketierung; Marketplace-Publisher-Konto + Naming/Legal-Klärung **vor** Publish | Smoke in sauberer VM: VSIX install → Copilot listet `scan_text`/`redact`/`policy_check`; Guard-Kette grün |
| B1.4 | FP-Ernstnahme: Severity-Tuning (assistive → warn) gegen FP-Ermüdung auf S0.3-Korpus; SAST-Scope-Creep-Verbot dokumentiert (kein Secrets/Bug-Scanner-Ausbau — GitGuardian/Semgrep-Territorium) | FP-Rate unter dokumentierter Schwelle auf Korpus |

**GB1 (Reviewer-Gate):** p95-Budget eingehalten (Befehl+Exit+Artefakt); Quick-Fix deterministisch; Audit metadata-only; Guard-Kette (check:privacy-boundary auf `vs-plugin/src`, check:docs, eslint, Jest) grün; E2E-Smoke-VM. **Gefahren aktiv managen:** Performance in Riesen-Repos (Erst-Demo-Killer), FP-Flut (stille Deinstallation), Marketplace-Review-Delays (früh einreichen).

### B2 — Gates (3 PW)

| Schritt | Inhalt | Abnahme |
|---|---|---|
| B2.1 | Copilot-Agent-Gate: Hook-Datei (`.github/hooks/pgscan.json`) mit `preToolUse` → `permissionDecision: deny` bei High-Severity (pgscan-CLI, exit-Konvention des Copilot-Harness); **Hook-Budget ≤1 s dokumentiert** (Timeout = fail-open, F3); Fail-open-Events im lokalen Audit loggen (metadata-only). Auslieferung: dokumentierte Datei + Consent-Installer-Kommando (kein Silent-Install — Produktentscheidung § 7.3) | E2E: High-Severity-PII → deny im Agent-Modus (Befehl+Exit); Timeout-Verhalten getestet (langsamer Hook → Tool läuft weiter, Event geloggt) |
| B2.2 | Pre-Commit: Installer für etablierte Hook-Manager (lefthook/husky), Team-Consent, kein Fremd-`.git/hooks`; CI-Templates (GitHub Action + GitLab) mit fail-on-severity analog Enforcement-Modes | E2E: Commit mit High-Severity blockt lokal; CI-Run blockt (Terminal-Commits umgehen lokale Hooks — CI bleibt, Bypass-Doku R6) |
| B2.3 | Paste-Spike (Faktenlage F2): `DocumentPasteEditProvider` für Redaktion-on-Paste (best-effort); 10-Zeilen-Spike klärt, ob `Ctrl+Shift+V`/Plain-Text-Pfade den Provider passieren; Ergebnis → Claim-Matrix („redigiert beim Einfügen" nur bei positivem Spike, sonst Streichung) | Spike-Ergebnis schriftlich; Claim-Matrix aktualisiert |

**GB2:** E2E-Nachweis IDE-Gate **und** CI-Gate (High-Severity blockt jeweils, Befehl+Exit); Bypass-Pfade dokumentiert (R6: Terminal-Paste, `--no-verify`, Fork-Agent-Modi); Hook-Fail-open schriftlich; Paste-Fähigkeit geklärt. **Ab hier** darf kanalbezogen „PreToolUse-Deny für Copilot-Agent-Tools" behauptet werden (Preview-Status der Plattform mitgenannt).

### B3 — Enterprise (3–4 PW, nur bei Konversion aus B2)

| Schritt | Inhalt | Abnahme |
|---|---|---|
| B3.1 | Policy-Rollout: `AllowedExtensions` + AI-Policies (`ChatMCP`, `ChatAllowedMcpServers`, `ChatAllowManagedHooksOnly`) via ADMX/Intune; Intune-JSON-Falle (single-line string) in Rollout-Doku | MDM-Rollout in einer Design-Partner-Org demonstriert |
| B3.2 | Fork-Matrix: Open-VSX-Publishing; Tests Cursor (VSIX-Drop, `.cursor/mcp.json`, Agent ohne Copilot-Hooks) und Devin Desktop (`.devin/mcp_config.json`, keine Extension-Registration); ehrliche Claim-Matrix je Editor | Fork-Matrix-Report; Claims je Fork korrekt |
| B3.3 | Fleet-Status + SIEM analog bestehender Extension-Module (metadata-only, R5); eigenes .vsix-Signieren nur auf Kundenanforderung (F6-Grenze dokumentiert) | Fleet ohne PII; Grenze schriftlich |

**GB3:** Rollout + Fork-Matrix demonstriert; Fleet ohne PII. **Kill-Bedingungen:** kein (zahlender) Pilot nach GB2+8 Wochen → kein B3; Microsoft nimmt #304930 an/liefert natives Masking → B3 stoppen und Positionierung prüfen (§ 7.6).

### Aufwand gesamt (±30 %)

B0 1 PW + B1 4–6 PW + B2 3 PW = **8–10 PW bis GB2** (Verkaufsfenster); B3 3–4 PW → **11–14 PW kumuliert**. Masterplan nannte 4–6+3+3–4 PW; die einzige Abweichung ist der B0-Split (ADR + Guard-Erweiterung + G0-Fixierung) — als Vorschlag markiert, Masterplan-Entscheidung bleibt beim Eigentümer.

## 4. Claim-Matrix VS-Plugin (Arbeitsblatt, bis GB2 zu finalisieren)

| Claim | Status | Bedingung |
|---|---|---|
| „Scannt beim Speichern/Öffnen lokal (Budget p95 <150 ms, inkrementell, ohne NER)" | ab GB1 | Messung als Budget, nicht Feldgarantie; „Laborkorpus"-Formulierung für FP-Raten |
| „Ersetzt erkannte Fundstellen deterministisch per Quick-Fix" | ab GB1 | Test-Beleg |
| „Stellt Guardrail-Tools für Copilot Chat/Agent bereit (scan/redact/policy_check)" | ab B1.3 | VS Code + Copilot; Forks via Config-Snippets (F9) |
| „PreToolUse-Deny für Copilot-Agent-Tools" | ab GB2 | Preview-Status der Plattform nennen; Fail-open bei Timeout dokumentieren |
| „Redigiert beim Einfügen im Editor" | nur nach positivem B2.3-Spike | Nie „blockt Paste" (F2) |
| „Schützt Cursor-/Devin-Agent-Modi" | **nie** | Hooks Copilot-only (F9); Forks = assistive Tools |
| „Ersetzt DLP/SAST/Secrets-Scanner" | **nie** | Grenze zu GitGuardian/Semgrep dokumentiert |

Verbotene Überclaims („garantiert", „100 %", „non-bypassable", „zertifiziert", absolutes „sicher") bleiben unberührt von dieser Matrix.

## 5. Risiken (mit verankerter Gegenmaßnahme)

1. **Microsoft #304930 (Commoditizing):** Request = unser B1-Feature-Set; seit Mär 2026 unverändert, aber angenommen-werden ist ein B3-Kill. Gegenmaßnahme: monatlicher Watch (§ 7.6), Differenzierung Engine/Redaktion/EU-Begleitung statt nur Masking.
2. **Hook-Preview-Abhängigkeit:** Copilot-Hooks sind Preview („might change"); Timeout = fail-open. Gegenmaßnahme: Hook-Budget ≤1 s, Fail-open-Event-Logging als Produktfeature, CI als zweite Schicht.
3. **Wettbewerb auf derselben Primitive:** Maskflare (Hooks), GitGuardian (installierte Basis + Bewegung in Richtung AI-Hooks). Gegenmaßnahme: nicht auf Hook-Masking allein positionieren; Burggraten = Rust/WASM-PII-Engine, typisierte Redaktion, metadata-only-Nachweis, EU/DACH-Begleitung.
4. **FP-Ermüdung → stille Deinstallation** (Dev-Persona). Gegenmaßnahme: Severity-Tuning-Kalender in B1.4, S0.3-Korpus als objektiver Schiedsrichter.
5. **Performance in Riesen-Repos** (Erst-Demo-Killer; Save-Pfad blockiert UI). Gegenmaßnahme: inkrementell, debounce, Size-Caps, GB1-Messung auf Referenz-Repo, NER strikt on-demand.
6. **Fork-Support-Last ohne Enterprise-Deal** (Cursor/Devin-Nutzer erwarten Support). Gegenmaßnahme: Fork-Claims assistiv, Support-Grenze in README.
7. **Marketplace-Review-Delays.** Gegenmaßnahme: früh einreichen, VSIX-Variante für Piloten parallel halten.

## 6. Verifikations-Disziplin (übernommen aus A-Stream)

- Guards ab Tag 1: `check:privacy-boundary` auf `vs-plugin/src` (B0.2), `check:docs` nach jeder Markdown-Änderung, eslint, Jest-Suite `test:vs`, gortex `change(operation:"impact")` vor Mutationen / `detect` danach.
- R2-Regel: kein Gate ohne Befehl + Exit-Status + Artefakt.
- Metadata-only-Kernbeweis wie GA1: Test „kein Originalwert in irgendeiner Extension-Ausgabe" (Diagnostics, Logs, Quick-Fix-Metadaten, MCP-Responses).
- Kill-Kalender: GB2 + 8 Wochen; #304930-Watch monatlich.

## 7. Offene Punkte und Eigentümer-Entscheidungen

1. **Startzeitpunkt:** B bleibt gemäß ADR 0014 zurückgestellt, bis der MCP-Stream endet oder der Eigentümer umordnet (Ein-Stream-Regel).
2. **G0 für B:** Zwei Pilot-Commits mit nachweisbarem VS-Code/Copilot-Alltag (Owner; schriftliche Fixierung nach ADR-0014-Muster).
3. **Hook-Delivery-Produktentscheidung:** dokumentierte Hook-Dateien + Consent-Installer (Empfehlung: keine stillen Schreibzugriffe in `.github/hooks/` aus der Extension heraus) vs. Komfort-Installer. Entscheidung vor B2.1.
4. **Naming/Publisher:** Marketplace-Publisher-Konto, Markenklärung (bestehender offener Punkt „Naming/Markenschutz") vor jedem Publish (B1.3).
5. **Masterplan-/Evaluierungs-Korrektur:** #312890 falsch referenziert (F2) — Korrektur in Masterplan §8-Zeile und Evaluierung vorschlagen (Dokumenten-Owner entscheidet; dieser Plan zitiert bis dahin die korrekte API mit Quellen).
6. **#304930-Watch:** monatlicher Status-Check, Ergebnis im Status-Dokument; bei Annahme durch Microsoft → B3-Freigabe entfällt, Positionierung neu bewerten.
7. **Nicht verifiziert (brauchen je einen Mini-Spike):** a) Paste-Bypass-Pfade (`Ctrl+Shift+V`, Plain-Text) → B2.3; b) Cursor-Support für `mcpServerDefinitionProviders` → B3.2; c) Force-Enable managed MCP in VS Code → B3.1; d) Copilot-Trust-Center-„PII-Filter" — falls kommerziell relevant, mit Enterprise-Tenant verifizieren, sonst unberücksichtigt lassen.
