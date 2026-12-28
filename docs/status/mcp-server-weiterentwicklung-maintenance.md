<!-- doc-face: evidence -->
# MCP-Server (Kanal A) — Weiterentwicklung & Maintenance

Stand: 2026-12-10 · Kanal-Entscheid: `docs/adr/0014-mcp-server-stream.md` (angenommen 2026-12-10) · Parallelkanal B aktiv seit 2026-12-10: `docs/adr/0015-stream-b-aktivierung-architektur.md` · Kanal-B-Dokument: [vs-plugin-weiterentwicklung-maintenance.md](vs-plugin-weiterentwicklung-maintenance.md)

Zweck dieses Dokuments: beschreiben, **wie der MCP-Server weiterentwickelt und instand gehalten wird** — Meilenstein-Kette (GA1 → A2 → GA2 → A3/A4 konditional), Kill-Kalender und die verbindliche Maintenance-Routine. Die **verifizierte Ist-Evidenz** (Befehl → Exit → Ergebnis) steht in [mcp-server-a1-status.md](mcp-server-a1-status.md) und wird hier bewusst **nicht dupliziert**. Betrieb, Registrierung, Env-Variablen und Latenzprotokoll: [mcp-server/README.md](../../mcp-server/README.md). Claim-Bezug: [claim-matrix.md](claim-matrix.md).

## 1. Produkt-Steckbrief

| Feld | Wert |
|---|---|
| Produkt | Lokaler stdio-MCP-Server „privacy-guardrail“ (Kanal A / Stream A) |
| Zweck | Macht die Rust/WASM-Engine für CLI-Agenten erreichbar: erkennt personenbezogene Daten in Text und Dateien, ersetzt sie durch typisierte Platzhalter, liefert Policy-Entscheidungen (assistive/warn/block → allow/review/confirm/block) |
| Reifegrad | **A1 lauffähig** (Stand 2026-12-10) — Evidenz: [mcp-server-a1-status.md](mcp-server-a1-status.md) |
| Rolle | **Assistenz, kein Gate.** Der Server wirkt, wenn der Agent ihn ruft; deterministische Gates (Hooks, `pgscan`) folgen ab GA2 |
| Runtime | Node-stdio mit der offiziellen MCP-SDK; Engine aus `crate/pkg-node` wird direkt von der Platte geladen — kein fetch, kein Netz-Egress |
| Tools | `scan_text` · `scan_files` (≤ 50 Pfade, 1-MiB-/5-s-Budget) · `redact` (typisierte, wertkonsistente Platzhalter) · `policy_check` |
| Ausgabe-Disziplin | metadata-only — Originalwerte erscheinen in keinem Response-Feld; `PG_MCP_POLICY` wird fail-closed gelesen (zod; Fehler echoen nie Inhalte) |
| Engine-Vertrag | [schemas/engine.contract.md](../../schemas/engine.contract.md) — eine Engine, ein Vertrag, geteilt mit Kanal B |
| Versionierung | `SERVER_VERSION` in `mcp-server/src/server.ts` (derzeit `0.7.0`); im MCP-Handshake und im stderr-Banner sichtbar |
| Gate-Binary | `pgscan` (Rust-CLI, S0.2b-MVP im Crate; Exit-Konvention 0/2/1) — Signierung/Distributables bis GA2 offen |

## 2. Weiterentwicklung — Meilenstein-Kette

Reihenfolge und Kriterien folgen ADR 0014 und dem Masterplan (`docs/management/master-weiterentwicklungsplan.md`, §8 „Neue Kanäle“). Alles nach GA1 ist **geplant** und wird erst mit Evidenz (Befehl + Exit + Artefakt) zum Ist-Zustand.

### 2.1 GA1 — Pilot-Betrieb (aktuelle Phase)

GA1 ist der Pilot-Betrieb des A1-Servers. Drei Owner-Aktionen, kein Code:

1. **Client-Registrierung beim Piloten.** Das Registrierungs-JSON steht in [mcp-server/README.md](../../mcp-server/README.md); Eintragung in Claude Code und weiteren MCP-fähigen Clients beim Pilot-Onboarding.
2. **p95-Felddaten sammeln.** Nach den ersten Pilot-Sessions optional `PG_MCP_LOG_FILE` setzen (fail-open — ein nicht beschreibbares Log bricht den Server nicht) und auswerten:

   ```bash
   node scripts/latency-report.js <log-datei|->
   ```

   Der Report liefert p50/p95/max je Tool (warm); der erste Aufruf nach dem Start (warm=false, inkl. Engine-Init) wird separat ausgewiesen, nicht in die Perzentile gemischt.

   **Budgets — Akzeptanzkriterien, keine Marketing-Zahlen:**

   | Tool | Budget p95 warm |
   |---|---|
   | `scan_text` | ≤ 50 ms |
   | `redact` | ≤ 80 ms |
   | `policy_check` | ≤ 20 ms |

3. **GA1-Deklaration.** Nach Feld-Validierung; die Pilot-Commits sind beim Eigentümer dokumentiert (vertraulich).

### 2.2 A2 — Rampe zu GA2 (A2.1 umgesetzt 2026-12-10)

Die A2-Rampe macht aus der Assistenz deterministische Gates. Bausteine bis GA2:

1. **`pgscan`-Signierung + Distributables (macOS/Linux)** analog der bestehenden Artefakt-Verifikation, plus Update-Kanal. Bewusst erst vor GA2 nötig — das MVP (`--stdin`/Dateien/`--min-confidence`, metadata-only JSON, Exit-Konvention 0/2/1) und seine Integrationstests (Exit-Codes, Company-Rules apply/reject/clear, Leak-Freiheit) existieren bereits.
2. **Hook-Ausrollung je Client (PreToolUse): zuerst Claude Code, dann Codex als managed hook** (`requirements.toml`). Das Fail-Verhalten jedes Hooks wird schriftlich dokumentiert. Codex-Sandbox-Spike (GO konditional, vor GA2): Codex CLI 0.175.0 hat offizielle PreToolUse-Hooks (exit 2 + stderr = block); belegte Grenzen — Hooks laufen außerhalb der Sandbox und verhalten sich bei Crash/Timeout fail-open. **Fail-open-Kompensation:** `pgscan` blockt deterministisch (immer exit 2 bei Verstoß), Hook-Timeout 5–10 s, Signatur/Update-Kanal Pflicht.
3. **Bypass-Doku und Severity-Tuning** (assistive → warn → block) je Pilot-Feedback.
4. **Offene Plattform-Klärungen:** Codex `exec`-Modus lädt Hooks evtl. nicht (openai/codex #24211); Windows/MXC ungeklärt.

**Stand 2026-12-10:** `pgscan` ist vorhanden und verifiziert — cargo test ohne Fehlschläge (97 lib + 3 bin + 4 Integrationstests); die Hook-Demo bestätigt den Gate-Pfad mit metadata-only Deny-Output. **A2.1 (Claude-Code-Hook) ist umgesetzt:** `mcp-server/src/hook/pg-hook-claude.mjs` (standalone, kanonisches `hookSpecificOutput`-Deny-JSON, deterministisch fail-closed bei unlesbarem Input/Scanner-Timeout/Scanner-fehlt, JSONL-Audit metadata-only) plus Consent-Installer `scripts/install-claude-hook.mjs` (idempotent, Backup, `onFailure:block`, Timeout 10 s > internes 4-s-Budget); Tests 26/26 (13 neue Hook-/Installer-Fälle), README-Abschnitt „Gates (A2) — Claude Code" mit Bypass-Matrix und Ausbaustufen (Stop/updatedInput/ask dokumentiert, PreCompact bewusst Nicht-Ziel). **GA2 bleibt offen:** Owner-E2E im echten Claude Code (Deny im Dialog, Permission-Modi inkl. bypassPermissions), Kalibrierung der Deny-Schwelle (interne Typ-Map stuft EMAIL/PHONE als medium ein — Default-Deny-Schwelle ist high), `pgscan`-Signierung/Distributables (Schritt 1 oben) sowie Codex-Hook (Schritt 2 oben) stehen aus.

### 2.3 GA2 — Gate-Nachweis (geplant)

GA2 schließt die A2-Rampe ab: Hooks ausgerollt, E2E-Verhalten belegt (R2-Regel: Befehl + Exit + Artefakt). **Erst ab GA2** ist der Claim „blockt“ (M3) erlaubt, präzisiert als „PreToolUse-Deny für Shell/Patch/MCP-Tools“. Der Server allein bleibt Assistenz, kein Gate.

- **Owner-E2E-Re-Run je Minor-Release gegen den finalen Stand (Befehl+Exit+Artefakt je Punkt).**

### 2.4 A3/A4 — konditional (nur bei Konversion)

| Phase | Inhalt | Aufwand |
|---|---|---|
| A3 — Enterprise | Remote-MCP (OAuth 2.1), EU-Hosting/AVV, signierte Bundles, SIEM | 4–6 PW |
| A4 — Distribution | Distribution des Kanals | 1 PW |

Vorbedingungen aus den Quellen: **AVV/EU-Hosting vor A3** (Remote-MCP) · **Naming/Legal (`pgscan`) vor GA4** · **DPO/Legal-Klärung #23** (LLM-basierte Klassifikation, gilt für alle Kanäle) · **DPIA vor Produktivsetzung** beim Piloten. „Konditional“ heißt: nur bei externer Nachfrage/Partner-Commit bzw. zahlendem Pilot (Statusvokabular im Masterplan §1).

### 2.5 Kill-Kalender

**Kill-Regel: 8 Wochen nach GA2 ohne zahlenden Pilot endet der Stream bei A2.** Das Fundament bleibt erhalten — Engine-Vertrag, Contract-Tests, Guards (ADR 0014; Masterplan §8: „Kein zahlender Pilot nach GA2+8 Wo → kein A3/A4“). Die Parallelaktivierung von Kanal B (ADR 0015) ändert daran nichts: „Zwei Kanäle teilen sich Engine, Vertrag und Guard-Kette; das ist eine bewusste Parallelführung, keine Aussetzung der Kill-Disziplin."

**Update 2026-12-10 (ADR 0016, `docs/adr/0016-eigentuemerentscheidungen-2026-12-10.md`):** Dieser Kill-Kalender ist per Eigentümerentscheidung aufgehoben — bestehende Kundencommitments liegen vor; es gibt keinen automatischen Investitionsstopp mehr zu festen Terminen. Die Beweis-Logik der Gates (Befehl + Exit + Artefakt) bleibt unverändert; Streams enden künftig nur durch explizite Eigentümerentscheidung.

## 3. Maintenance-Routine

### 3.1 Guard-Kette — bei jeder Änderung grün

| Befehl | Prüft |
|---|---|
| `npm run check:docs` | Dokument-Guard: tote Links, doc-face-Deklarationen (ADR 0013), README-Skript-Referenzen, Claim-Worte auf externer Fläche, generiertes `TEST_REPORT.md`. Nach jeder Markdown-Änderung. |
| `npm run check:privacy-boundary` | `mcp-server/src` ohne Netz-Egress: kein fetch/XMLHttpRequest/sendBeacon/WebSocket/EventSource/Remote-Import; keine Analytics-/Telemetry-Dependencies. Lokale Verarbeitung ist der Kern-Claim des Produkts. |
| `npm run test:mcp` | 13 Tests in 3 Suiten: Engine-Contract-Tests (Node-seitig), Härtung, stdio-Protocol-Smoke ohne Leak. |
| `npm run test:rust` | Rust-Suite des Crates inkl. Rust-seitiger Contract-Tests (`crate/src/types.rs`) und `pgscan`-Integrationstests. |
| `npm run lint` | ESLint; Evidenz-Form im A-Status: `npx eslint mcp-server/src tests/mcp-server scripts/latency-report.js` → 0 Funde. |

**R2-Regel: kein Gate ohne Befehl + Exit-Status + Artefakt.** Gate-Behauptungen werden erst mit diesen drei Belegen gültig; das Format der Evidenz-Tabelle in [mcp-server-a1-status.md](mcp-server-a1-status.md) ist die Vorlage.

### 3.2 Engine-Vertrag-Disziplin

Der Vertrag [schemas/engine.contract.md](../../schemas/engine.contract.md) ist das Grenzmodul Rust/WASM ↔ Konsumenten (Extension-Offscreen, MCP-Server — und ab B0 der Editor-Pfad von Kanal B).

- **Nur additive Änderungen:** neue optionale Felder sind erlaubt; Felder werden nicht entfernt und nicht umbenannt.
- **Bruch = Version-Bump** in `crate/Cargo.toml`, **beide Contract-Testsuiten** in derselben Änderung angepasst (Rust: `crate/src/types.rs`; Node: `tests/mcp-server/engine.contract.test.ts`) und [schemas/engine.contract.md](../../schemas/engine.contract.md) aktualisiert.
- **Neue `entity_type`-Werte sind additiv;** Konsumenten reichen unbekannte Typen durch, sie verwerfen sie nicht.
- **Offsets sind UTF-8-Byte-Offsets**, keine UTF-16-Indizes; die Konvertierung läuft über `byteSpansToUtf16` (`mcp-server/src/findings.ts`).

### 3.3 metadata-only-Kernbeweis — Pflicht-Regression

Der Kernbeweis von GA1 ist ein Test, der bei jeder Änderung laufen muss: **kein Originalwert in irgendeinem Response-Feld von `scan_text`/`scan_files`/`policy_check`** (`tests/mcp-server/tools.test.ts`). Vertragsregel dazu: `PiiSpan.text` verlässt die Engine-Grenze nur Richtung Redaktion. Weitere Pfade derselben Disziplin: `PG_MCP_POLICY` fail-closed (zod; Fehler echoen nie Inhalte), stderr- und Perf-Log metadata-only (nur Tool, Laufzeit, ok, warm), stdio-Protocol-Smoke ohne Leak in `test:mcp`.

### 3.4 Versionierung

`SERVER_VERSION` (`mcp-server/src/server.ts`, derzeit `0.7.0`) wird im MCP-Handshake (`name: 'privacy-guardrail'`) und im stderr-Banner gemeldet. Bei Weiterentwicklung synchron mit der Paketversion halten, damit Piloten die laufende Server-Version identifizieren können.

### 3.5 Known Limitations — bewusst und dokumentiert

1. **NER ist in A1 aus** (`ner_provider: 'off'`, Regex-Stufe der Engine) — bewusste Entscheidung aus ADR 0014; NER on-demand ist ein Folgeschritt.
2. **FP/FN sind ein Kalibrierungsthema** (`minConfidence`), kein Nachweis-Problem; Laborkorpus-Analysen liegen unter `benchmark/`.
3. **Transkript-Rest:** der Agent entscheidet, ob er die Tools ruft; seine Eingaben bleiben im Transkript des Agenten. Das ist der dokumentierte Rest, den **ab GA2 Hooks adressieren** — nicht der Server allein.

## 4. Claim-Disziplin

- **Aktiv:** M4 („reduziert Risiko von PII-Leaks in definierten Flüssen“) und M6 („liefert Art.-32-/DSFA-Nachweis-Artefakte“).
- **M3 („blockt“) erst ab GA2**, präzisiert als „PreToolUse-Deny für Shell/Patch/MCP-Tools“.
- Verbotene Überclaims ohne Beleg-Artefakt: konform, zertifiziert, garantiert, non-bypassable, 100 %, unveränderlich, absolutes „sicher“ — Wortliste und Regeln: [claim-matrix.md](claim-matrix.md) („Rules for new documentation“) und [marketing-claim-matrix.md](marketing-claim-matrix.md) (§4).
- Erlaubte Verben ohne Beleg-Link: erkennt, unterstützt, ersetzt, redigiert, reduziert Risiko, dokumentiert. „Blockt“ nur für die konfigurierten Gates ab GA2.
- Latenz-Budgets sind Akzeptanzkriterien, keine Marketing-Zahlen.

## 5. Quellen und Pflege

- **Ist-Evidenz (Befehl → Exit → Ergebnis):** [mcp-server-a1-status.md](mcp-server-a1-status.md) — dort geführt, hier nicht dupliziert.
- **Betrieb/Env/Latenzprotokoll:** [mcp-server/README.md](../../mcp-server/README.md) · **Engine-Vertrag:** [schemas/engine.contract.md](../../schemas/engine.contract.md) · **Claims:** [claim-matrix.md](claim-matrix.md), [marketing-claim-matrix.md](marketing-claim-matrix.md) · **Kanal B:** [vs-plugin-weiterentwicklung-maintenance.md](vs-plugin-weiterentwicklung-maintenance.md)
- **Intern (Textpfade, per ADR 0013 nicht als Markdown-Link):** `docs/adr/0014-mcp-server-stream.md` · `docs/adr/0015-stream-b-aktivierung-architektur.md` · `docs/management/master-weiterentwicklungsplan.md` (§8 Kanäle, Kill-Regeln) · `docs/plans/vs-code-extension-bauplan.md` (§6 Verifikations-Disziplin)
- **Pflege dieses Dokuments:** aktualisieren bei Meilenstein-Übergängen (GA1-Deklaration, GA2) sowie bei Änderungen an Guard-Kette, Engine-Vertrag oder Kill-Kalender. Neue Ist-Aussagen nur mit Evidenz-Verweis auf das A-Status-Dokument.
