<!-- doc-face: evidence -->
# MCP-Server A1 — Status, offene Punkte, nächste Schritte

Stand: 2026-12-10 · Kanal-Entscheid: ADR 0014 (docs/adr/0014-mcp-server-stream.md) · Konzept: MCP-Server-Konzept-Report (docs/strategy/mcp-server-konzept-report.md)

## Status: A1 lauffähig

Der lokale MCP-Server (Node-stdio, offizielle MCP-SDK) nutzt dieselbe Rust/WASM-Engine wie die Extension. Vier Tools: `scan_text`, `scan_files` (≤ 50 Pfade, 1-MiB-/5-s-Budget), `redact` (typisierte Platzhalter, wertkonsistent), `policy_check`. Ausgaben sind metadata-only: Originalwerte erscheinen in keinem Response-Feld; `PG_MCP_POLICY` wird fail-closed gelesen (zod, Fehler echoen nie Inhalte). Engine-Vertrag: [`schemas/engine.contract.md`](../../schemas/engine.contract.md).

Ergänzt in dieser Phase:

- **Perf-Logging (p95, GA1-Basis):** Server misst `engine_init` separat plus pro Tool (Kalt/Warm-Trennung), Ausgabe auf stderr und optional `PG_MCP_LOG_FILE` (fail-open). Auswertung: `node scripts/latency-report.js <log>`.
- **S0.2b `pgscan` (Rust-CLI, vor A2):** MVP im bestehenden Crate, std-only, `--stdin`/Dateien/`--min-confidence`, metadata-only JSON, exit 0/2/1. Integrationstests decken Exit-Codes, Company-Rules (apply/reject/clear) und Leak-Freiheit ab. Signierung/Distributables bewusst noch offen (erst vor GA2 nötig).
- **Codex-Sandbox-Spike (vor GA2): GO konditional.** Codex CLI 0.175.0 hat offizielle PreToolUse-Hooks (exit 2 + stderr = block, Enterprise managed via requirements.toml). Zwei belegte Grenzen: Hooks laufen außerhalb der Sandbox und verhalten sich bei Crash/Timeout fail-open. Konsequenz für A2: `pgscan` blockt deterministisch (immer exit 2 bei Verstoß), Hook-Timeout 5–10 s, Signatur/Update-Kanal Pflicht.

### Evidenz (Befehl → Exit → Ergebnis)

| Befehl | Exit | Ergebnis |
| --- | --- | --- |
| `npx tsc -p tsconfig.mcp.json` | 0 | dist-mcp inkl. perf.ts |
| `npm run test:mcp` | 0 | 13/13 PASS (3 Suiten, inkl. stdio-Protocol-Smoke ohne Leak) |
| `cargo test` (crate) | 0 | 97 lib + 3 bin + 4 Integrationstests, 0 failed |
| `npm run check:privacy-boundary` | 0 | `mcp-server/src` gescannt, kein Network-Egress |
| `npm run check:docs` | 0 | grün (119 Dateien) |
| `npx eslint mcp-server/src tests/mcp-server scripts/latency-report.js` | 0 | 0 Funde |
| Spot-Check `pgscan --stdin` (E-Mail-Sample) | — | JSON ohne `text`-Feld, grep auf Originalwert: 0 Treffer |

## Offene Punkte

**Für den Pilot-Betrieb (GA1) — Owner-Aktionen, kein Code:**

1. **Client-Registrierung beim Piloten:** Registrierungs-JSON steht in [`mcp-server/README.md`](../../mcp-server/README.md); Eintragung in Claude Code / weiteren MCP-fähigen Clients beim Pilot-Onboarding.
2. **p95-Felddaten sammeln:** nach ersten Pilot-Sessions `node scripts/latency-report.js <log>` ausführen; Budgets: scan_text p95 warm ≤ 50 ms, redact ≤ 80 ms, policy_check ≤ 20 ms. Budgets sind Akzeptanzkriterien, keine Marketing-Zahlen.
3. **GA1-Deklaration:** nach Feld-Validierung (Pilot-Commits sind beim Eigentümer dokumentiert, vertraulich).

**Bis GA2 (A2-Rampe):**

4. `pgscan`-Signierung + Distributables (macOS/Linux) analog bestehender Artefakt-Verifikation; Update-Kanal.
5. Hook-Ausrollung je Client (PreToolUse), zuerst Claude Code, dann Codex als managed hook (requirements.toml); Fail-Verhalten je Hook schriftlich (Codex: fail-open der Plattform wird durch deterministisches `pgscan`-Blocken kompensiert).
6. Bypass-Doku und Severity-Tuning (assistive → warn → block) je Pilot-Feedback.
7. Offene Plattform-Klärungen: Codex `exec`-Modus lädt Hooks evtl. nicht (openai/codex #24211); Windows/MXC ungeklärt.

**Danach (konditional):** AVV/EU-Hosting vor A3 (Remote-MCP), Naming/Legal vor GA4, DPO/Legal-Klärung #23 für alle Kanäle, DPIA vor Produktivsetzung beim Piloten. Kill-Regel: wenn 8 Wochen nach GA2 kein zahlender Pilot, endet der Stream bei A2 (Fundament bleibt erhalten). **Update 2026-12-10 (ADR 0016, docs/adr/0016-eigentuemerentscheidungen-2026-12-10.md):** Dieser Kill-Kalender ist per Eigentümerentscheidung aufgehoben (bestehende Kundencommitments); die Beweis-Logik der Gates und der `vscode#304930`-Watch (Kanal B) bleiben unverändert.

## Claims

Aktiv: **M4** („reduziert Risiko von PII-Leaks in definierten Flüssen") und **M6** („liefert Art.-32-/DSFA-Nachweis-Artefakte"). **M3** („blockt") erst ab GA2, präzisiert als „PreToolUse-Deny für Shell/Patch/MCP-Tools" — der MCP-Server allein ist Assistenz, kein Gate. Verbotene Überclaims gelten unverändert (siehe [`docs/status/claim-matrix.md`](claim-matrix.md)).
