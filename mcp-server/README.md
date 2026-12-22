# Privacy Guardrail — MCP-Server (A1, stdio)

Lokaler stdio-MCP-Server, der die Engine der Extension (Rust/WASM, kein
Netz-Egress) für CLI-Agenten erreichbar macht: erkennt personenbezogene Daten
in Text und Dateien, ersetzt sie durch typisierte Platzhalter und liefert
Policy-Entscheidungen (assistive/warn/block → review/confirm/block).

**Assistenz, kein Gate.** Der Server wirkt, wenn der Agent ihn ruft. Er
erzwingt nichts; deterministische Gates (Hooks, `pgscan`) folgen ab GA2
(ADR 0014). Offsets in den Fundstellen sind UTF-8-Bytes
(`schemas/engine.contract.md`).

## Installation (Tarball)

Kein npm-Registry-Publish: das Paket ist `"private": true` und wird als Tarball
an Partner verteilt. Voraussetzung ist Node.js ≥ 20 (`engines.node`).

```bash
cd mcp-server
npm pack --pack-destination ../release   # prepack baut dist-mcp/ und bündelt engine/ + install/
npm install -g ./privacy-guardrail-mcp-<version>.tgz
privacy-guardrail-mcp                    # stdio-Server (bin)
cargo build --release --bin pgscan       # Gate-CLI (Rust); nicht im Tarball
PGSCAN_PATH=../crate/target/release/pgscan pgscan --stdin
```

Ohne globale Installation in ein Projekt installieren und
`node_modules/.bin/privacy-guardrail-mcp` im Client eintragen. Der Launcher
setzt `PG_MCP_WASM_DIR` selbst auf das gebündelte `engine/`; weitere Dateien
braucht der Server nicht.

Version: `mcp-server/package.json` führt `0.1.0`, das Familienrelease
(Root-`package.json`) `0.7.0`, der MCP-Handshake meldet `SERVER_VERSION` 0.6.0
(Literal in `src/server.ts`). ADR 0024 (angenommen am 2026-12-14, Schritt 5
noch offen) sieht eine einzige Versionsquelle vor; bis zu ihrer Umsetzung
bleibt die Abweichung bewusst stehen statt durch einen erfundenen Bump
„geglättet“ zu werden. Dieselbe Abweichung steht als `note` an der Variante
`v2-mcp` in `compatibility/manifest.json`, damit die Kompatibilitätsmatrix
keine Einheitlichkeit suggeriert, die es nicht gibt.

### `pgscan`: Rust-Binary, `PGSCAN_PATH` erforderlich

Das Paket bringt **kein** `pgscan` mehr mit (ADR 0024, angenommen am
2026-12-14). Einzige Gate-CLI ist die Rust-Binärdatei `crate/src/bin/pgscan.rs`
(Exit 0 = sauber, 2 = Findings, 1 = Fehler; `--stdin` und Dateien;
metadata-only Allowlist-Projektion). Bauen:

```bash
cargo build --release --bin pgscan   # → crate/target/release/pgscan
```

Hook und Pre-Commit-Gate rufen sie ausschließlich über `PGSCAN_PATH` auf. Ist
die Variable nicht gesetzt oder zeigt sie nicht auf eine ausführbare Datei,
antwortet der Hook **fail-closed** mit einer Meldung, die den fehlenden Pfad
benennt; es gibt keinen PATH-Fallback (`pgscan` aus dem PATH wäre eine andere,
womöglich exit-invertierte Implementierung) und keinen stillen `allow`.

Die signierte Verteilung der Binärdatei ist noch offen (Voraussetzung für
GA2, `docs/status/mcp-server-weiterentwicklung-maintenance.md`); bis dahin wird
sie aus dem Repo gebaut und per `PGSCAN_PATH` verdrahtet.

## Tools

| Tool | Input | Output |
|---|---|---|
| `scan_text` | `text`, optional `minConfidence`, `companyRules` | metadata-only Fundstellen: Typ, Byte-Offsets, Score, Source, Counts, Laufzeit — nie Originalwerte |
| `scan_files` | `paths` (≤ 50), Budgets (Env) | pro Datei Fundstellen wie oben; `partial: true` bei abgeschnittener Datei, `truncated: true` bei überschrittenem Zeitbudget |
| `redact` | `text` | redigierter Text mit `[EMAIL_1]`-Platzhaltern (gleicher Wert → gleicher Platzhalter je Aufruf), Ersetzungs-Counts |
| `policy_check` | `text`, optional `enforcementMode`, `minConfidence`, `companyRules`, `companyBundle` | Modus + Entscheidung (`allow\|review\|confirm\|block`), Fundstellen, Schwere-Grad, Begründungen — ohne Originalwerte |

`policy` (Tool-Parameter oder Env-Datei) nutzt die relevanten Felder aus
`schemas/managed-policy.json`: `enforcementMode`, `minConfidence`,
`companyRules` (`WasmCompanyRule[]`, `schemas/engine.contract.md`). Der
Tool-Parameter überschreibt die Env-Datei feldweise.

## Betrieb

```
npm run build:wasm   # einmalig: Engine bauen (crate/pkg für Web, crate/pkg-node für Node)
npm run build:mcp    # TypeScript → dist-mcp
npm run start:mcp    # stdio-Server
npm run test:mcp     # Contract- + Härtungs-Tests
```

Registrierung (Beispiel Claude Code, `mcpServers`):

```json
{
  "mcpServers": {
    "privacy-guardrail": {
      "command": "node",
      "args": ["dist-mcp/mcp-server/src/server.js"],
      "cwd": "<repo>"
    }
  }
}
```

Env: `PG_MCP_WASM_DIR` (Basis-Verzeichnis mit `pkg/` bzw. `pkg-node/`,
Default: Repo-Wurzel; bevorzugt wird `pkg-node/`),
`PG_MCP_POLICY` (Policy als einzeiliges Inline-JSON im Wert — kein
Dateipfad; ungültige Werte lassen den Start scheitern), `PG_MCP_MAX_TEXT_BYTES` (Default 1048576,
Obergrenze für Text-Tools; `scan_files` nutzt denselben Wert pro Datei,
überschreibbar per `PG_MCP_MAX_FILE_BYTES`),
`PG_MCP_SCAN_BUDGET_MS` (Default 5000), `PG_MCP_NER` (`fixture` oder
`transformers`, Default aus) und `PG_MCP_ASSET_ROOT` (Root mit `models/` und
`vendor/onnxruntime-web/` für NER, Default cwd). Der Server schreibt nur auf stderr
und nur metadata-only Meldungen.

## Enterprise-Gates (S9 A3)

Company-Regeln gelten im Enterprise-Kontext nur, wenn eine Ed25519-Signatur sie
abdeckt. Aktivierung: `PG_MCP_COMPANY_TRUST_ROOT=<host-lokales Verzeichnis>`
(oder `PG_MCP_ENTERPRISE=1`). Der Trust Root ist eine Datei pro Key,
`<keyId>.pub` mit PEM SubjectPublicKeyInfo; `keyId` ist der SHA-256-Fingerprint
(erste 16 Bytes, Hex). Der Pfad kommt nie aus Tool-Eingaben.

`policy_check` akzeptiert dann statt `companyRules` ein `companyBundle`
(`pack`: exakter Pack-Inhalt, `signature`: Inhalt der Detached-Signatur
`PG-SIG-1 <keyId> <base64>`). Ohne verifiziertes Bundle antwortet das Tool
fail-closed; direkte oder per Env gelieferte Regeln werden abgelehnt. Fehler
tragen eine stabile Klasse statt Inhalt: `PACK_SIGNATURE_MISSING`,
`PACK_SIGNATURE_INVALID`, `PACK_KEY_UNKNOWN`, `PACK_REVOKED`,
`PACK_MALFORMED`, `PACK_UNSUPPORTED`, `PACK_BUNDLE_MISSING`,
`ENTERPRISE_RULES_UNVERIFIED`.

SIEM: Der Prozess öffnet keine Verbindung. Ein Host injiziert einen Emitter
(`setSiemEmitter` aus `mcp-server/src/siem.ts`); Block- und Redact-Entscheidungen
liefern nur Tool-Name, Entscheidung, Zähler und Dauer. Der Emitter ist
In-Process, ein Fehler darin bricht keinen Tool-Aufruf. Getestet in
`tests/mcp-server/enterprise.test.ts` (signiert akzeptiert, manipuliert,
unbekannter Key, fail-closed ohne Bundle, keine Inhalte im Emitter).

## Latenzprotokoll (p95, GA1)

Jeder Tool-Aufruf schreibt eine metadata-only Perf-Zeile auf stderr
(`[pg-mcp] perf {"tool":"scan_text","ms":12,"ok":true,"warm":true}`), der
einmalige Engine-Start eine Zeile mit `event":"engine_init"`. Werte dazu:
nur Tool, Laufzeit, ok, warm — keine Texte, keine Pfade.

Für den Pilot-Betrieb optional `PG_MCP_LOG_FILE` setzen: dieselben Zeilen
werden lokal in diese Datei appended (fail-open — ein nicht beschreibbares
Log bricht den Server nicht). Auswertung:

```
node scripts/latency-report.js <log-datei|->   # p50/p95/max je Tool (warm)
```

Der erste Aufruf nach dem Start (warm=false) enthält den Engine-Init und
wird separat ausgewiesen, nicht in die Perzentile gemischt.

## Gates (A2) — Claude Code

A2 kombiniert zwei Rollen: der stdio-Server oben bleibt **Assistenz** (der
Agent entscheidet, ob er `scan_text`/`policy_check` ruft), der
`PreToolUse`-Hook unten ist das **deterministische Gate**. „Blockt" bezieht
sich ausschließlich auf konfigurierte Gates: den Hook, den Pre-Commit-Check
und CI — nie auf den Editor oder auf Text, den der Agent ohne Tool-Call
schreibt.

### Hook-Vertrag

Der Hook liest das Hook-Event als JSON von stdin und schreibt **genau ein**
JSON-Objekt auf stdout, sonst nichts. Exit ist immer 0.

```json
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"Privacy Guardrail: 2 finding(s) at or above \"high\" in tool \"Bash\" (EMAIL:1, IBAN:1; max severity high). Metadata only; remove or redact the values before handing them to a tool."}}
```

Für Allow dieselbe Hülle mit `"permissionDecision":"allow"`; der Reason ist
dort nur Debug. `permissionDecisionReason` ist bei Deny der einzige Kanal zum
Modell; stderr ist ein menschenlesbarer Spiegel und wird dem Modell bei
Exit 0 nicht gezeigt. Die Ausgabe enthält nur Typ-Zähler, Max-Severity und
den Tool-Namen — nie einen Fundwert, nie einen Snippet.

Zwei Konventionen, bewusst getrennt:

- **Kanonisch (implementiert):** Exit 0 plus JSON-Deny wie oben. Mehrere
  Entscheidungen werden restriktiv aufgelöst (deny > defer > ask > allow),
  ein Deny setzt sich also durch — auch in `bypassPermissions`.
- **Legacy (nicht genutzt):** Exit 2 blockt und schlägt jedes JSON auf
  stdout. Wer diesen Weg wählt, muss ihn konsequent gehen und darf dann kein
  Allow per JSON zurückgeben. Der Hook hier nutzt ausschließlich Exit 0.

### Installation

Zwei Wege, beide ohne Silent-Write. Die maßgebliche Quelle ist
`mcp-server/install-claude-hook.mjs`; `prepack` kopiert sie als
`install/install-claude-hook.mjs` ins Tarball. Der Repo-Einstieg
`scripts/install-claude-hook.mjs` ist nur ein Wrapper (`import
'../mcp-server/install-claude-hook.mjs'`) mit identischem CLI-Verhalten — so
gibt es genau eine Pfadlogik, die das gepackte (`<pkg>/install` +
`<pkg>/src/hook`) und das Repo-Layout (`<repo>/scripts` +
`<repo>/mcp-server/src/hook`) selbst erkennt.

```bash
# aus dem Tarball
node node_modules/privacy-guardrail-mcp/install/install-claude-hook.mjs          # <cwd>/.claude/settings.json
node node_modules/privacy-guardrail-mcp/install/install-claude-hook.mjs --user   # ~/.claude/settings.json

# im Repo
node scripts/install-claude-hook.mjs          # <repo>/.claude/settings.json (Projekt, committbar)
node scripts/install-claude-hook.mjs --user   # ~/.claude/settings.json
```

Der Installer fragt einmal nach (`y`), legt vor jeder Änderung ein Backup
`settings.json.bak-<timestamp>` an, hängt den Eintrag idempotent an (gleicher
`command` → nichts zu tun) und bricht bei unparsbarem JSON ab, statt die
Datei zu überschreiben. Findet er `crate/target/release/pgscan`, schreibt er
den Pfad als `env PGSCAN_PATH=… node …` in den `command`; sonst warnt er und
`PGSCAN_PATH` muss beim Start von Claude Code gesetzt sein.

Äquivalent von Hand in `settings.json` (Ebenen user/project/local werden
listenweise gemerged; ein identischer Handler in zwei Dateien läuft nur
einmal):

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|PowerShell|Edit|Write|NotebookEdit|WebFetch|Task|mcp__.*",
        "hooks": [
          {
            "type": "command",
            "command": "env PGSCAN_PATH=/pfad/zu/pgscan node /pfad/zu/mcp-server/src/hook/pg-hook-claude.mjs",
            "timeout": 10,
            "onFailure": "block"
          }
        ]
      }
    ]
  }
}
```

Matcher-Semantik: `|`-Listen gelten als Namensliste nur, solange alle
Einträge alphanumerisch sind. Dieser Matcher enthält `.`, `_` und `*`, wird
deshalb als JavaScript-RegExp **unanchored** ausgewertet — `Edit` matcht damit
auch `NotebookEdit`. Das ist beabsichtigt: NotebookEdit hat kein
dokumentiertes `tool_input`-Schema und läuft im Hook über den generischen
Fallback.

`onFailure: "block"` ist Pflicht: der Plattform-Default ist fail-open bei
Crash oder Timeout. `timeout: 10` (Sekunden, Plattform-Default wäre 600)
lässt dem Hook Luft, selbst zu entscheiden.

### Welche Felder gescannt werden

| Tool | gescannt |
|---|---|
| `Bash`, `PowerShell` | `command`, `description` |
| `Write` | `content` |
| `Edit` | `new_string` — `old_string` bewusst nicht: er steht schon auf der Platte, ein Deny würde das Beheben vorhandener Daten blockieren statt ein Leck zu verhindern |
| `Task` | `prompt`, `description` |
| `WebFetch` | `prompt`, `url` (Query-Strings können personenbezogene Daten tragen) |
| `mcp__*` und unbekannte Shapes | rekursive String-Extraktion aus `tool_input`, Tiefe ≤ 4, max. 20 Strings, 512 KiB Gesamt-Cap; Keys `file_path`/`path` werden ausgelassen (Pfad-False-Positives) |

Jeder extrahierte String geht als eigener `pgscan --stdin`-Aufruf raus
(`--min-confidence` aus `PG_MIN_CONFIDENCE`, falls gesetzt). Nach dem ersten
Fund über der Schwelle bricht der Hook ab (Schnell-Deny) und schreibt
trotzdem die Audit-Zeile. Der Scan-Budget ist über alle Strings **geteilt**,
damit der Hook sein 4-s-Budget nicht mit n Aufrufen überschreitet.

### Fail-closed

Doppelt abgesichert, weil die Plattform selbst fail-open ist:

- `onFailure: "block"` in der Settings-Konfiguration (v2.1.295+) fängt Crash
  und Plattform-Timeout.
- Der Hook antwortet selbst mit `deny` bei unlesbarem stdin, JSON-Parse-Fehler,
  fehlendem, fehlerhaftem oder timeoutendem `pgscan`. Es gibt keinen Pfad,
  der versehentlich `allow` liefert.
- Wurde die Eingabe abgeschnitten (20 Strings / 512 KiB-Cap, siehe oben), ist
  der ungescannte Rest unbekannt: der Hook antwortet `deny`
  (`input_truncated`), auch wenn im gescannten Präfix nichts gefunden wurde.

### Umgebungsvariablen

| Variable | Default | Wirkung |
|---|---|---|
| `PGSCAN_PATH` | — (erforderlich) | Pfad zur Rust-`pgscan`-Binary; fehlt sie oder ist sie nicht ausführbar, deny |
| `PG_HOOK_DENY_ON` | `high` | Schwelle (`critical`/`high`/`medium`/`low`), ab der denied wird |
| `PG_HOOK_TIMEOUT_MS` | `4000` | internes, geteiltes Scan-Budget; danach deny |
| `PG_MIN_CONFIDENCE` | — | `--min-confidence` für pgscan, falls gesetzt |
| `PG_HOOK_LOG` | `<cwd>/.pg-guardrail/audit.jsonl` | metadata-only Audit-JSONL, fail-open |

`pgscan` setzt `max_severity` nur für Company-Rules. Der Hook mappt fehlende
Severities über eine Typ-Tabelle (`IBAN`/`CREDIT_CARD`/`BANK_ACCOUNT`/`SSN`/
`PASSWORD`/`CUSTOM_SECRET` → high, u. a. `EMAIL`/`PHONE` → medium, sonst low).
Diese Tabelle ist Kalibrierungsthema, keine Feldzusage. Mit Default `high`
blockt also eine E-Mail allein nicht — dafür `PG_HOOK_DENY_ON=medium` setzen
und die False-Positive-Rate beobachten.

Audit-Zeile: `timestamp`, `tool_name`, `decision`, `counts {total, by_type}`,
`max_severity`, `error_class` (`pgscan_unavailable`, `pgscan_timeout`,
`scanner_error`, `input_unreadable`, `input_truncated`). Ein Log-Fehler
bricht den Hook nie ab.

### Latenz-Budget

Intern 4 s (`PG_HOOK_TIMEOUT_MS`) vor dem Plattform-Timeout von 10 s. Der
interne Deny kommt damit vor dem Plattform-Timeout; wird die Plattform
trotzdem zuerst ungeduldig, greift `onFailure: "block"`. Gemessen ist der
Regex-Pfad von `pgscan` Millisekunden-Bereich; die 4 s sind Reserve für
kalte Starts und große Eingaben, kein Zielwert.

### Bypass-Matrix

Das Gate deckt Tool-Aufrufe ab, nicht den gesamten Rechner. Ehrliche Liste,
was durchkommt:

| Pfad | Warum das Gate nicht greift | Gegenmaßnahme |
|---|---|---|
| Agent schreibt PII direkt in seine Antwort | `PreToolUse` sieht nur Tool-Aufrufe; der Text bleibt im Transkript | dokumentierter Rest, kein Claim; Transkript-Scan ist Ausbau-Option (Stop-Hook) |
| `@`-Datei-Referenzen | Injektion ohne Tool-Aufruf | CI + Pre-Commit als zweite Schicht |
| Skill-injizierte Shell-Kommandos | laufen je nach Harness nicht als `Bash`-Tool-Aufruf | CI als zweite Schicht; läuft es als Tool-Aufruf, greift der Matcher |
| Bash-Schreibumwege (`printf > datei`, `sed -i`, `tee`) | `Edit`/`Write` sind nicht der einzige Schreibpfad | `Bash`/`PowerShell` stehen im Matcher, der Kommando-Text wird gescannt |
| `settings.json` editierbar, `disableAllHooks` | lokale Umgebung des Nutzers | CI-Gate + Pre-Commit, editor-agnostisch |
| `git commit --no-verify`, Commits im Terminal | umgehen lokale Hooks | CI als zweite Schicht |
| `if`-Filter in der Settings-Konfiguration | best effort der Plattform | nicht als Schutz gezählt |

Zweite Schicht zum Kopieren (beide erwarten `.privacy-guardrail/pre-commit.mjs`
und `PGSCAN_PATH`, siehe `../vs-plugin/templates/`):

- `../vs-plugin/templates/github-workflow.yml` → `.github/workflows/privacy-guardrail.yml`
- `../vs-plugin/templates/pre-commit.mjs` → `.privacy-guardrail/pre-commit.mjs`

Beide funktionieren unabhängig vom Editor, weil sie nur auf `pgscan` setzen.
CI blockt nur, wenn der Job als required check konfiguriert ist.

### Ausbau-Optionen (dokumentiert, nicht implementiert)

- **Stop-Hook:** Scan des Transkripts am Turn-Ende. Vertrag: Exit 0 plus
  `{"decision":"block","reason":"…"}` im Top-Level, alternativ der Legacy-Weg
  Exit 2 mit Reason auf stderr. Deckt den Fall „Agent schreibt PII in die
  Antwort" ab, kostet aber eine zusätzliche Modell-Runde.
- **`updatedInput`:** In-Place-Redaction statt Deny — der Hook gibt einen
  ersetzten `tool_input` zurück, der Aufruf läuft mit Platzhaltern weiter.
  Braucht eine Entscheidung zur Platzhalter-Semantik, bevor es sinnvoll ist.
- **`ask`-Eskalation:** statt Deny ein `"ask"` für mittlere Schwere, damit
  der Nutzer im Dialog entscheidet. Ist nur so gut wie die Aufmerksamkeit
  am Dialog.
- **PreCompact: bewusst nicht aktiviert.** Compaction zu blockieren kann den
  Request fehlschlagen lassen; ein Gate dort schützt nichts, was der
  PreToolUse-Hook nicht schon abdeckt. Das ist ein Nicht-Ziel, kein Versehen.

### Windows

Die Settings-Konfiguration nutzt die Shell-Form `node <script>` (kein
`env`-Präfix, weil `env` auf cmd/PowerShell fehlt — `PGSCAN_PATH` dort in der
Umgebung setzen). Ohne Git Bash interpretiert Claude Code einen Exit ≠ 0/2
als Block. Der Hook endet planmäßig mit 0, ein echter Crash blockt dann
„überraschend" — für dieses Gate ist fail-closed die richtige Richtung.

### Prüfen

```bash
npm run test:mcp   # Hook-Entscheidungen, Fail-closed, Audit, Installer
```

`tests/mcp-server/claude-hook.test.ts` startet den Hook per `child_process`
mit gefüttertem stdin und prüft, dass stdout exakt ein JSON-Objekt ist. Der
Installer-Test läuft in einem Temp-Verzeichnis; echte `settings.json` werden
nicht angefasst.

## Klebe-Texte für Agent-Projektdateien

CLAUDE.md / AGENTS.md:

```md
- Before sending text with potential personal data to any tool or prompt,
  call privacy-guardrail `scan_text` (or `scan_files` for local files).
- Use `redact` to replace detected personal data with typed placeholders
  before including the text in a prompt.
- When unsure, call `policy_check` and follow its decision.
- scan/policy results are metadata-only; original values are never returned.
```

## Grenzen (dokumentiert)

- NER-Provider ist in A1 aus (Regex-Stufe der Engine); NER on-demand ist ein
  Folgeschritt (ADR 0014).
- Falsch-Positiv/Negativ sind ein Kalibrierungsthema (`minConfidence`), kein
  Nachweis-Problem; Laborkorpus-Analysen: `benchmark/`.
- Guard-Abdeckung: `mcp-server/src` läuft ohne Netz-Egress
  (`scripts/check-privacy-boundary.js` deckt das Verzeichnis ab).
- Der Agent entscheidet, ob er die Tools ruft (Assistenz, kein Gate);
  Eingaben des Agenten bleiben in dessen Transkript — das ist der
  dokumentierte Rest, den ab GA2 Hooks adressieren.

## Weiterführende Dokumentation

- [Partner-Installation](../docs/developer/mcp-server-partner-install.md)
- [Varianten-Claim-Matrix (V2)](../docs/status/variant-claim-matrix.md)
- [Detection-Channels](../docs/developer/detection-channels.md)
