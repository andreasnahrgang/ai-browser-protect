<!-- doc-face: internal -->
# Privacy Guardrail — VS-Code-Extension (Stream B, MVP)

Lokale PII-Erkennung im Editor: Funde beim Öffnen und Speichern, typisierte Platzhalter als Quick Fix, `Scan workspace`-Kommando und die Guardrail-MCP-Tools für Copilot. Die Engine läuft in-process (dasselbe WASM wie der MCP-Server), es gibt keinen Netzwerkzugriff.

> Interner Arbeitsstand (ADR 0015, Bauplan B0.2/B1.1–B1.3). Kein Marketplace-Release; Publisher-ID und Name sind Platzhalter.

## Was die Extension tut

- **Scan beim Öffnen und Speichern:** `onDidOpenTextDocument` (debounced, 300 ms) und `onWillSaveTextDocument` + `waitUntil`. NER ist aus, es läuft nur die Regex-Stufe der Engine.
- **Diagnostics:** Meldung enthält nur Metadaten — `PII erkannt: EMAIL (score 0.95)`. Der Fundwert erscheint in keiner Ausgabe (Diagnostics, Logs, Status-Item, Summary).
- **Quick Fix:** `Privacy Guardrail: Ersetze mit [TYP_N]` ersetzt die Fundstelle durch einen typisierten Platzhalter. Gleicher Wert → gleicher Platzhalter, Nummerierung je Typ ab 1 (dieselbe Semantik wie `redact` im MCP-Server).
- **Scan workspace:** `findFiles` (respektiert `.gitignore`), maximal 200 Dateien, je 1 MiB, Gesamtbudget 10 s. Die Zusammenfassung im Output-Channel enthält Zähler, Typverteilung und `partial`/`skipped`.
- **Paste-Edit (best-effort):** `DocumentPasteEditProvider` für `text/plain` bietet im Paste-Widget „Privacy Guardrail: Einfügen mit N Platzhalter(n)" an. Der eingefügte Text wird in-process gescannt und mit denselben typisierten Platzhaltern wie der Quick Fix redigiert. Der Edit rangiert unter dem normalen Paste (`yieldTo`), ersetzt ihn also nicht automatisch. Details und Grenzen unter „Gates (B2)".
- **Consent-Installer:** `Privacy Guardrail: Install Copilot Hook (consent)` und `Privacy Guardrail: Install Pre-Commit Check (consent)` schreiben nach ausdrücklicher Bestätigung Hook-/Pre-Commit-Konfiguration. Bei Activation wird nichts geschrieben.
- **MCP-Registrierung:** registriert den bestehenden stdio-Server (`mcp-dist/server.js`) über `contributes.mcpServerDefinitionProviders` + `vscode.lm.registerMcpServerDefinitionProvider`. Copilot erhält damit `scan_text`, `scan_files`, `redact`, `policy_check`. Schlägt die Registrierung fehl, läuft die Extension ohne MCP weiter.

## Grenzen (bewusst)

- **Assistiv im Editor.** Im Editor wird nichts blockiert: keine Änderung wird verhindert, Speichern wird nur verzögert, solange der Scan läuft. Gates (B2) sind opt-in per Consent und liegen außerhalb des Editor-Pfads.
- **NER aus.** Die Erkennung ist die Regex-Stufe der Engine (kein Modell, kein Download). NER im Editor ist ein Folgeschritt.
- **Quick Fix ersetzt nur die eine Fundstelle** durch einen Platzhalter; er ist kein vollständiger Redaktionslauf über die Datei.
- **Paste ist best-effort, kein Gate.** Das Paste-Widget bietet die redigierte Variante an; „blockt Paste" ist kein Claim. `Ctrl+Shift+V`/Paste-without-formatting-Pfade, Terminal-Paste und die System-Zwischenablage liegen außerhalb der API. Ob der Editor-Provider in der Praxis greift, klärt erst die Eigentümer-E2E-Testanleitung (B2.3).
- **Nur Copilot-MCP und Copilot-Hooks.** Die Auto-Registrierung gilt für VS Code mit der MCP-API (GA seit 1.102). Die B2-Hooks gelten nur im Copilot-Harness; andere Editoren nutzen die Server-Konfiguration selbst, Agent-Modi dort sind nicht Teil dieses MVPs.
- **Grenze zu DLP/SAST/Secrets-Scannern:** Das ist kein Ersatz für DLP-, SAST- oder Secrets-Scanner.
- **Laufzeit (gemessen, ADR 0015 §Messwerte):** ~3 ms bei 5 KB, ~170 ms bei knapp 50 KB mit wenigen Funden, über 1 s bei 50 KB mit vielen Funden. Die 1-MiB-Grenze schützt vor Riesen-Dateien, sie ist kein Zeitbudget: bei großen Dateien ist der Save-Scan spürbar. Der Save-Scan läuft inkrementell (p95 ~4 ms gemessen, `vs-plugin/bench/scan-latency-result.json`); der Kalt-/Vollscan bleibt bei ~0,13–1 s.

## Konfiguration

| Einstellung | Werte | Default | Wirkung |
|---|---|---|---|
| `privacyGuardrail.minConfidence` | 0..1 | `0.5` | Mindest-Score, ab dem ein Fund gemeldet wird |
| `privacyGuardrail.enforcementMode` | `assistive` \| `warn` \| `block` | `assistive` | `assistive`/`warn`: Warning; `block`: Error |

`enforcementMode` ändert nur die Diagnostics-Severity. Es blockiert nichts.

## Gates (B2)

„Blockt" bezieht sich hier ausschließlich auf konfigurierte Gates: den Copilot-Hook, den Pre-Commit-Check und CI. Im Editor wird weiterhin nichts blockiert.

### B2.1 Copilot-`preToolUse`-Hook (Preview)

Der Hook läuft im Copilot-Harness (VS Code, Copilot App/CLI) vor jedem Tool-Aufruf. Er liest die Tool-Invocation als JSON von stdin, scannt die serialisierten Argumente mit `pgscan --stdin` und antwortet auf stdout:

```json
{"permissionDecision":"deny","permissionDecisionReason":"Privacy Guardrail: 2 finding(s) at or above \"high\" (EMAIL:1, IBAN:1; max severity high). Metadata only; ..."}
```

Installation (Consent, kein Silent-Write):

1. Command Palette → `Privacy Guardrail: Install Copilot Hook (consent)`.
2. Die Notification nennt die geschriebene Datei; erst nach „Installieren" entsteht `.github/hooks/privacy-guardrail.json`.
3. `PGSCAN_PATH` auf die `pgscan`-Binary setzen (die Binary wird separat verteilt; Bezug: Release-Artefakt oder `cargo build --release --bin pgscan` aus diesem Repo). Entweder VS Code mit gesetzter Variable starten oder in der Hook-Datei `"env": { "PGSCAN_PATH": "/pfad/zu/pgscan" }` im `preToolUse`-Eintrag ergänzen. Der Installer schreibt kein `PGSCAN_PATH` in die Hook-Datei.
4. Neuen Copilot-Agent-Chat in einem vertrauenswürdigen Workspace starten.

Hook-Vertrag und Grenzen:

- **Exit 0 ist Pflicht.** Die Entscheidung steht im JSON, nicht im Exit-Code: `pgscan` nutzt 0/2/1, der Copilot-Harness wertet Exit ≠ 0 als Fehler (fail-closed). `pg-hook.mjs` liefert deshalb immer Exit 0; nur ein katastrophaler Fehler (stdout nicht schreibbar) endet ≠ 0.
- **Timeout = fail-open.** Es gibt keinen fail-closed-Schalter auf Plattformseite. Der Hook hat ein eigenes Budget (`PG_HOOK_TIMEOUT_MS`, Default 4000 ms); das ist bewusst größer als das ≤1-s-Designziel, damit der interne Deny vor dem Plattform-Timeout greift. Die Hook-Definition setzt `timeoutSec: 10`. Wird die Plattform dennoch zuerst ungeduldig, läuft das Tool weiter — dieses Fail-open-Ereignis wird lokal geloggt, soweit der Wrapper noch schreibt.
- **Fail-closed bei fehlender Guardrail.** Ist `pgscan` nicht auffindbar/lauffähig oder liefert es kein gültiges JSON, antwortet der Hook `deny` mit „Guardrail unavailable" bzw. „timed out".
- **Audit-Log:** `PG_HOOK_LOG` (Default `<cwd>/.pg-guardrail/audit.jsonl`) bekommt eine JSONL-Zeile pro Aufruf: `timestamp`, `tool_name`, `decision`, `counts {total, by_type}`, `max_severity`, `error_class`. Metadata-only; Log-Fehler brechen den Hook nie ab.
- **Severity-Fallback:** `pgscan` liefert `max_severity` nur für Company-Rules. Der Hook mappt fehlende Severities über eine Typ-Tabelle (`IBAN`/`CREDIT_CARD`/`BANK_ACCOUNT`/`SSN`/`PASSWORD`/`CUSTOM_SECRET` → high, u. a. `EMAIL`/`PHONE` → medium, sonst low). Diese Tabelle ist **Kalibrierungsthema** (FP-Ermüdung, Bauplan B1.4), keine Feldgarantie.
- **Grenzen:** Hooks sind Preview und Copilot-Harness-only (nicht Cursor/Devin). Sie brauchen einen vertrauenswürdigen Workspace; Extensions können sie nicht per `package.json` contributen. Der Pfad in der Hook-Datei zeigt in das Extension-Installationsverzeichnis — nach einem Extension-Update den Installer erneut ausführen.

Umgebungsvariablen des Hooks und des Pre-Commit-Gates:

| Variable | Default | Wirkung |
|---|---|---|
| `PGSCAN_PATH` | `pgscan` (PATH) | Pfad zur `pgscan`-Binary |
| `PG_HOOK_DENY_ON` | `high` | Schwellwert (`critical`/`high`/`medium`/`low`), ab dem der Hook denied |
| `PG_HOOK_TIMEOUT_MS` | `4000` | Internes Scan-Budget des Hooks; danach deny |
| `PG_HOOK_LOG` | `<cwd>/.pg-guardrail/audit.jsonl` | Lokales Audit-Log (metadata-only) |
| `PG_GATE_DENY_ON` | `high` | Schwellwert für Pre-Commit/CI |
| `PG_GATE_TIMEOUT_MS` | `30000` | Scan-Budget des Gates |
| `PG_MIN_CONFIDENCE` | `0.5` | `--min-confidence` des Gates |

### B2.2 Pre-Commit und CI

`Privacy Guardrail: Install Pre-Commit Check (consent)` fragt nach dem Hook-Manager und schreibt nach Bestätigung:

- `.privacy-guardrail/pre-commit.mjs` — das Gate-Skript (Kopie aus `vs-plugin/templates/pre-commit.mjs`);
- **lefthook:** `lefthook.yml` mit `pre-commit.commands.privacy-guardrail`, oder
- **husky:** `.husky/pre-commit` mit `node .privacy-guardrail/pre-commit.mjs`.

Die Extension schreibt **nicht** in `.git/hooks`; die Aktivierung ist Sache des Teams bzw. des Managers. Ein bestehender `pre-commit`-Block in `lefthook.yml` wird nicht überschrieben — der Installer zeigt den zu ergänzenden Block.

Semantik des Skripts: `git diff --cached --name-only --diff-filter=ACM` (bzw. `--diff <range>` in CI), Textdateien bis 1 MiB, `pgscan <dateien> --min-confidence ...`. Findings ab `PG_GATE_DENY_ON` (Default `high`) beenden den Lauf mit Exit 1 und damit den Commit; die Ausgabe nennt nur Typ-Zähler und Max-Severity. Fehlt `pgscan`, schlägt das Gate ebenfalls fehl (fail-closed).

CI-Templates (statisch, kopieren und Pfad setzen):

- `vs-plugin/templates/github-workflow.yml` → `.github/workflows/privacy-guardrail.yml`
- `vs-plugin/templates/gitlab-ci.yml` → Include in `.gitlab-ci.yml`

Beide erwarten `.privacy-guardrail/pre-commit.mjs` im Repo und eine `pgscan`-Binary über `PGSCAN_PATH` (Repository-Variable bzw. Pfad im Image). Terminal-Commits umgehen lokale Hooks, `--no-verify` umgeht sie ebenfalls — die CI bleibt die zweite Schicht. CI blockiert nur, wenn der Job als required check konfiguriert ist.

### B2.3 Paste-Redaktion (Spike)

Die Extension registriert einen `DocumentPasteEditProvider` für `text/plain`. Findet der Scan im eingefügten Text PII, erscheint im Paste-Widget der Edit „Privacy Guardrail: Einfügen mit N Platzhalter(n)"; er ersetzt den Text durch dieselben typisierten Platzhalter wie der Quick Fix. Der Edit ist per `yieldTo` unter dem normalen Paste einsortiert und wird nicht automatisch angewendet.

Grenzen (F2): Die API kann Paste nur **ersetzen**, nicht abbrechen — „blockt Paste" ist kein Claim. `Ctrl+Shift+V`/Paste-without-formatting-Pfade, Terminal-Paste und die System-Zwischenablage liegen außerhalb. Ob der Provider in der Praxis vor dem normalen Paste greift, muss die Eigentümer-E2E-Testanleitung zeigen; erst nach positivem Test darf „redigiert beim Einfügen" als Claim verwendet werden.

## Build, Test, Paket

```bash
npm run build:vs     # baut den MCP-Server, stagt wasm-src/ + mcp-dist/, kompiliert dist-vs/
npm run test:vs      # Jest-Suite tests/vs-plugin
npm run package:vs   # build:vs + Produktions-Dependencies + .vsix (vsce package)
```

Ergebnisse:

- `dist-vs/vs-plugin/src/extension.js` — Extension-Einstiegspunkt (`main`).
- `vs-plugin/wasm-src/pkg-node/` — Engine-Glue, wird per `PG_MCP_WASM_DIR` gefunden.
- `vs-plugin/mcp-dist/server.js` — MCP-Server für die Registrierung.
- `privacy-guardrail-vs-<version>.vsix` in `vs-plugin/`.

## Architektur

- `vs-plugin/src/extension.ts` — VS-Code-Adapter (Activation, Listener, Diagnostics, Quick Fix, Paste-Edit, Status-Item, MCP, Consent-Installer).
- `vs-plugin/src/offsets.ts`, `severity.ts`, `scan.ts`, `placeholders.ts`, `paste.ts`, `hook/config.ts` — pure Module, ohne `vscode`-Import, in Jest getestet.
- `vs-plugin/src/hook/pg-hook.mjs` — eigenständiger Copilot-Hook (nur Node-stdlib, wird ins Extension-`dist-vs` kopiert).
- `vs-plugin/templates/` — Pre-Commit-Skript und CI-Vorlagen (statisch, zum Kopieren).
- Engine, Findings, Policy, Perf-Konfiguration und Redaktionssemantik kommen unverändert aus `mcp-server/src`.

Testabdeckung (`tests/vs-plugin/`): Offset→Range inkl. Multibyte, Modus→Severity, Platzhalter-Determinismus, Size-/Pfad-Kapselung und `partial`-Summary, Metadata-only-Härtung (kein Originalwert in serialisierten Ausgaben), Engine-Smoke gegen das echte WASM, Hook-Entscheidung/Timeout/Unavailable/Audit via `child_process`, Paste-Redaktion, Pre-Commit-Gate in einem temporären Git-Repo.

## MCP für andere Editoren (Cursor, Devin Desktop) — Snippets ungetestet, Entwicklung zurückgestellt

Der Server ist derselbe wie im MCP-Stream. Die folgenden Snippets sind **generische Platzhalter und ungetestet**: Sie wurden noch nie in einer echten Cursor- oder Devin-Installation gelaufen. Die Entwicklung der Fork-Snippets ist per Eigentümerentscheid vom 2026-12-10 zurückgestellt (ADR 0016): Es fehlen dafür Kunden und Verkaufspartner. Umstand, Aufwandsschätzung und Wiederaufnahme-Trigger sind ausführlich in `docs/status/vs-plugin-weiterentwicklung-maintenance.md` §2.7 dokumentiert.

Beispiel für einen stdio-Eintrag (Pfad zum Server und zum Engine-Verzeichnis anpassen; für Cursor: `.cursor/mcp.json`, für Devin Desktop: `.devin/mcp_config.json`):

```json
{
  "mcpServers": {
    "privacy-guardrail": {
      "type": "stdio",
      "command": "node",
      "args": ["/pfad/zu/mcp-dist/server.js"],
      "env": { "PG_MCP_WASM_DIR": "/pfad/zu/wasm-src" }
    }
  }
}
```

Bekannte Fakten (Recherche 2026-12-10, Bauplan §1 F9): Cursor installiert Extensions via VSIX-Drop und Open-VSX; Devin Desktop kann MCP-Server nicht aus Extensions beziehen (nur Config-Datei). Agent-Modi in Forks bleiben assistiv — die Copilot-Hook-Gates aus B2 gelten dort nicht.

## Offene Punkte

- **pgscan-Binary-Verteilung** ist offen: `PGSCAN_PATH` muss von Nutzer/Team gesetzt werden; Release-Artefakt oder Build aus diesem Repo (siehe „Gates (B2)").
- **Eigentümer-E2E offen:** echter Copilot-Agent-Deny, Paste-Provider im laufenden Editor, Pre-Commit in einem echten Kunden-Repo und CI-Required-Check.
- Publisher-Konto und Naming/Markenklärung vor jedem Publish (Eigentümer-Aktion; Schritte im Maintenance-Dokument §6). `repository`-Feld und LICENSE im Extension-Root sind vorbereitet (2026-12-10).
- Sideload-`.vsix` ist keine Sicherheitsgrenze; Signierung erst auf Kundenanforderung.
- Severity-Tuning gegen FP-Ermüdung (Bauplan B1.4) ist nicht Teil dieses MVPs.
- Fork-Snippets (Cursor/Devin) ungetestet; Entwicklung zurückgestellt per ADR 0016 — siehe Maintenance-Dokument §2.7.
