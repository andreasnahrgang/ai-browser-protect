<!-- doc-face: internal -->
# Plan: PDF-Redaktion in `pgscan` (Option C)

- **Status:** Entwurf – beschlossen mit erstem Kundencommitment, noch nicht umgesetzt
- **Rolle:** Principal-Review-Plan (Architektur, Scope, Test- und Releasepfad)
- **Datum:** 2026-12-19
- **Vorgänger-Entscheidung:** Integrationsoptionen A–D aus der Darkline-Evaluierung; Option A (MCP-Komposition) läuft, Option C (dieses Dokument) ist freigegeben, Option D bleibt zurückgestellt.

---

## 1. Kontext

Ein Kunde benötigt eine **deterministische, prüfbare PII-Redaktion für PDF-Dateien** vor der Weiterverarbeitung (Eingangspost, CI-Gate, PreToolUse-Hook). Privacy Guardrail Enterprise (PGE) bleibt dabei der **Detektor of Record** (Recognizer, optionales NER, Company Rules), Darkline ist der **Vollstrecker** (echte Entfernung aus Text, Vektoren, Bildpixeln und Annotationen inkl. Rewrite und Verifikationspass).

Das ist bewusst **kein** Einbau eines PDF-Parsers in die PGE-Engine. Die README-Grenze („no PDF parsing, no file redaction") bleibt für die Engine wahr; `pgscan` erhält einen begrenzten, dokumentierten Übergang an die externale Darkline-CLI.

## 2. Zielbild

`pgscan` als PDF-fähiges Gate:

1. PDF erkennen (Magic Bytes, nicht nur Endung).
2. Text seitenweise über `darkline text --json` gewinnen.
3. PGE-`detect` darauf anwenden (gleiche Config wie im Textpfad: `--min-confidence`, Company Rules).
4. Erkannte Werte über `darkline redact --text … --remove-hidden` entfernen.
5. Ergebnis **unabhängig** gegenprüfen (Re-Extraktion, normalisierte Suche).
6. Metadata-only JSON ausgeben, Exit-Code 0/2/1, keine PII-Werte in Ausgaben oder Logs.

### Nicht-Ziele

- Keine Garantie-Claims: assistiv (M4/M6), nicht „blockt" (M3) – M3 erst ab GA2.
- Kein PDF-Parser in der Engine, kein WASM-PDF.
- Keine Cloud-Verarbeitung, kein Upload – beide Werkzeuge sind lokal.
- Keine Flächen-Redaktion (Option D) im MVP.
- Keine verschlüsselten PDFs im MVP (Phase v2).

## 3. Belegte Grundlagen

### Darkline (verifiziert in dieser Session, v1.1.1)

- `redact` ist als **EXPERIMENTAL** deklariert und warnt zusätzlich zur Laufzeit.
- `--pattern` ist wiederholbar; **Komma-Listen funktionieren nicht** (`--pattern email,iban` → `invalid value`).
- `find` akzeptiert nur **ein** `--pattern` pro Lauf (für Review-Workflows pro Pattern ein Lauf).
- `redact` unterstützt `--text`, `--regex`, `--area`, `--id`, `--pages`, `--fill`, `--allow-incomplete`, `--remove-hidden`, `--password-file/--password-stdin`, `-o` (auch `-`), `--in-place`, `--dry-run`, `--rewrite/--incremental`, `--json`, `--threads`.
- `words`/`chars` liefern Quads je Seite – Basis für ein späteres exaktes Offset→Koordinaten-Mapping (Option D).
- Empirischer Nachweis: Test-PDF (E-Mail + IBAN) → `redact --pattern email --pattern iban --remove-hidden` → Exit 0; E-Mail per `strings` 0-mal in den Rohbytes, IBAN-Ziffern entfernt, Labels bleiben.
- Darkline-interne Verifikation: Re-Extraktion je Fläche; ohne `--allow-incomplete` wird nichts Unvollständiges geschrieben.

### PGE (Ist-Zustand)

- `pgscan` ist die Rust-CLI im bestehenden Crate: `cargo build --release --bin pgscan` → `crate/target/release/pgscan`; std-only, `--stdin`/Dateien/`--min-confidence`, metadata-only JSON, Exit 0/2/1.
- Hook-Installer (`install-claude-hook.mjs`): PreToolUse-Matcher `Bash|PowerShell|Edit|Write|NotebookEdit|WebFetch|Task|mcp__.*`, Timeout 10 s, `onFailure: block`, `PGSCAN_PATH`-Env, ohne Binary fail-closed.
- MCP-Server (Kanal A) mit `scan_text`, `scan_files`, `redact`, `policy_check`; Engine-Vertrag `schemas/engine.contract.md`; `redactText` ersetzt Spans durch typisierte Platzhalter (Detect → Byte-Span→UTF-16-Mapping → Platzhalter → metadata-only Findings).
- Managed Policy, Identity Vault, hash-chained Audit-Log (HMAC), Kill Switch, Native Messaging Host, Signed Company Rule Bundles sind vorhanden und werden für die Verdrahtung wiederverwendet.

### Vor der Umsetzung zu verifizieren

- Exakter Quellpfad der `pgscan`-Binary und Modullayout im Crate.
- Crate-Policy zu externen Dependencies (std-only-Zusage) – entscheidet JSON-Parsing-Ansatz.
- Exaktes `--json`-Format von `darkline text`, `darkline info` und `darkline redact` (Feldnamen, JSON Lines vs. Objekt) inkl. Exit-Codes.
- Verhalten bei verschlüsselten PDFs ohne Passwort und bei sehr großen Dateien.

## 4. Architekturentscheidungen (ADR-Entwurf)

| # | Entscheidung | Empfehlung |
|---|---|---|
| E1 | Detektor vs. Vollstrecker | PGE entscheidet *was*, Darkline *wie*. Kein zweiter Detektor-Stack. |
| E2 | MVP-Redaktionsstrategie | Literal-`--text` je erkanntem, dedupliziertem Wert. Über-Redaktion ist bewusst und dokumentiert. |
| E3 | PDF-Parsing | Ausschließlich über Darkline-CLI. Kein PDF-Code in der Engine. |
| E4 | Verschlüsselte PDFs | v1 ablehnen (Exit 1, klare Meldung); v2 `--password-file` (0600) aus Vault/Keystore. |
| E5 | Darkline fehlt/Version zu alt | Exit 1, fail-closed. Kein stiller Skip. |
| E6 | Exit-Codes | 0 = clean oder erfolgreich redigiert; 2 = PII gefunden; 1 = Fehler (Timeout, Parse, Verifikation fehlgeschlagen). |
| E7 | Metadaten | Bei Redaktion standardmäßig `--remove-hidden`; `--keep-hidden` als Opt-out, dokumentiert (entfernt Bookmarks/Properties/XMP). |
| E8 | In-place | Verboten. Nur explizites `-o`, atomares Rename, Modus 0600. |
| E9 | Mindestversion | `darkline >= 1.1.1`, geprüft und dokumentiert. |
| E10 | Ausgabe | Metadata-only JSON, Schema-Version `pgscan.pdf/1`; keine Werte, kein Text, kein stderr-Durchreichen im Erfolgsfall. |

Neue ADR-Datei unter `docs/adr/` mit der nächsten freien Nummer anlegen und E1–E10 dort festhalten.

## 5. Umsetzungsphasen

### Phase 0 – ADR & Scope fixieren (1 Tag)

- ADR (E1–E10) schreiben.
- Threat Model (`docs/security/threat-model-v2.md`) ergänzen: untrusted PDF-Inhalt, Subprozess-Grenze, Pfad-Handling, Ressourcen-Limits, PII in stderr/JSON, Temp-Dateien.
- Claim-Matrix-Eintrag vorbereiten (assistiv, PDF-Redaktion definierter Fluss), aber erst mit Evidenz aktivieren.
- Kundenfluss konkretisieren: Hook-Gate (blocken), CI-Batch (redigierte Kopie), manueller Review-Workflow (`find --id` → `redact --id`).

**Akzeptanz:** ADR gemergt, Threat-Model-Abschnitt reviewt, offene Fragen aus § 14 entschieden.

### Phase 1 – PDF-Erkennung & Textgewinnung (2–3 Tage)

- Neues Rust-Modul im Crate (Arbeitsname `crate/src/pdf.rs`), nur von `pgscan` verwendet.
- Datei-Erkennung über Magic Bytes `%PDF-`; Endung nur als Hinweis.
- Darkline-Lokalisierung: `DARKLINE_PATH` → `PATH`-Suche; absoluter Pfad; niemals Shell-Interpolation.
- Spawn-Härtung:
  - stdin null, stdout gepuffert, stderr gepuffert und nur sanitisiert bei Fehler,
  - Timeout (Default 15 s, konfigurierbar) mit Kill,
  - Output-Cap (Default 5 MiB),
  - keine Vererbung sensibler Env-Variablen (`env_clear` + minimale Whitelist).
- `darkline text <file> --json -q` auswerten; Seitenzuordnung erhalten.
- **JSON-Parsing:** Wenn die std-only-Zusage der Crate gilt, minimalen JSON-Lines-Parser für die benötigten Felder schreiben; sonst `serde_json` nur für die Binary und im ADR begründen.

**Akzeptanz:** Unit-Tests für Magic Bytes, Timeout/Kill, fehlende Binary, Output-Cap; kein Panik bei kaputtem JSON.

### Phase 2 – Detection & Mapping (2 Tage)

- Seitentext in den bestehenden Pfad `crate/src/lib.rs::detect_pii` geben; Config wie im Textmodus (`--min-confidence`, Company Rules).
- Spans → exakte Treffer-Teilstrings aus dem Quelltext; Sortierung deterministisch (Start, Ende, Typ).
- Dedupe case-insensitiv; Caps: max. 200 Werte, je ≤ 256 Zeichen, Gesamt-argv-Budget beachten.
- Werte ausschließlich als separate argv-Elemente übergeben (je ein `--text <wert>`).
- Mapping-Modul analog zur bestehenden Plattform-Logik (`byteSpansToUtf16`) dokumentieren.

**Akzeptanz:** Golden-Tests: gleiche Werte bei gleichem PDF stabil; keine Werte im Report; leere Menge → Exit 0 ohne Redaktion.

### Phase 3 – Redaktion & unabhängige Verifikation (2 Tage)

- `darkline redact <in> --text … --remove-hidden -o <tmp>` (Temp-Datei im Zielordner, danach atomares `rename`).
- Darklines interner Verifikationspass ist Beweislinie 1.
- **PGE-Gegenprüfung als Beweislinie 2:** erneut `darkline text` auf das Ergebnis, normalisierte Suche (case-insensitiv, Whitespace-flexibel) für jeden erkannten Wert; bei Resttreffer → Exit 1, Output löschen, Temp aufräumen.
- Metadata-Check über `darkline info --json` (Bookmarks/Properties/XMP), wenn `--remove-hidden` aktiv war.
- Fehlerpfade: Darkline-Exit ≠ 0, Timeout, unvollständige Verifikation → Exit 1, keine Teilresultate.

**Akzeptanz:** Integrationstest mit Fixture-PDF: Werte nicht mehr per Bytesuche findbar, Exit-Codes korrekt, kein Output bei Fehlern.

### Phase 4 – CLI & Ausgabevertrag (1–2 Tage)

Flags (Vorschlag):

```
pgscan --pdf <file> [-o <out>] [--dry-run] [--min-confidence <f>]
       [--keep-hidden] [--password-file <path>]   # v2
```

Alternativ Auto-Erkennung über Magic Bytes im bestehenden Dateipfad; für ein Gate explizit bevorzugt.

JSON-Vertrag `pgscan.pdf/1` (metadata-only):

```json
{
  "schema": "pgscan.pdf/1",
  "file_sha256_in": "…",
  "file_sha256_out": "…",
  "pages": 3,
  "findings_by_type": { "EMAIL": 2, "IBAN": 1 },
  "values_redacted": 3,
  "darkline_version": "1.1.1",
  "ms": 812,
  "exit": 2
}
```

Leak-Regel: Kein Wert, kein Seitentext, kein Pfadinhalt außer dem übergebenen Dateipfad; stderr nur sanitisiert.

**Akzeptanz:** Schema-Test und Leak-Test (JSON/stderr enthalten keinen Originalwert).

### Phase 5 – Teststrategie (3 Tage)

| Ebene | Inhalt |
|---|---|
| Unit | Magic Bytes, JSON-Parser, Timeout/Kill, argv-Aufbau, Dedupe/Caps, Fehlerklassen |
| Integration | Eingechecktes kleines PII-Fixture-PDF; voller Lauf; Exit-Codes; Bytesuche nach Redaktion; Metadaten-Fall (PDF-Titel = E-Mail) |
| Fail-closed | Fake-`darkline`: Exit 1, hängt, Müll-JSON, leeres PDF → `pgscan` Exit 1, keine Output-Datei |
| Leak | Kein Wert in JSON, stderr, Logs, Audit-Event |
| Hook-E2E | `PGSCAN_PATH` gesetzt, PreToolUse auf Bash-Befehl mit PDF → blockt |
| Plattform | macOS + Linux CI; Windows v1 dokumentiert außen vor |

Fixture-Erzeugung ist reproduzierbar dokumentiert (siehe Anhang A). Fixture wird eingecheckt, nicht zur Laufzeit erzeugt, damit Tests ohne Darkline-Installation laufen – die echten Darkline-Aufrufe sind als `#[ignore]`-E2E markiert, wenn Darkline fehlt.

### Phase 6 – Enterprise-Verdrahtung (2 Tage)

1. **Managed Policy:** neuer Key `pdfRedaction`: `off | assistive | enforce` (Default `off`), Schema `schemas/managed-policy.json`, UI-Lock, Dokumentation.
2. **Audit-Log:** Event `pdf.redacted` metadata-only (SHA-256 vor/nach, Counts je Typ, Darkline-Version, Dauer) in die Hash-Chain; Offline-Verifier bleibt kompatibel.
3. **Kill Switch:** deaktivierte Detection verhindert auch PDF-Redaktion.
4. **Fleet-Inventory:** Darkline vorhanden/Version melden.
5. **Hook-Doku:** PDFs laufen über Bash-Pipelines; `Read` ist bewusst nicht im Matcher – als Grenze dokumentieren (oder bewusst aufnehmen, separate Entscheidung).

**Akzeptanz:** Policy-Test (off → kein Spawn; enforce → Gate), Audit-Kettenverifikation mit neuem Event grün.

### Phase 7 – Release & Supply Chain (1–2 Tage)

- Darkline als externe Runtime-Voraussetzung dokumentieren (Version, Installer, SHA-256, Lizenz MIT/Apache-2.0 – kompatibel zu PGE Apache-2.0).
- `check:privacy-boundary` um den Subprozess-Aufruf bewerten (kein Netzwerk-Egress, aber Review-Eintrag).
- `npm run check:docs`, README-Grenze präzisieren: „kein PDF-Parsing in der Engine; bounded Handoff an externe CLI in `pgscan`".
- Claim-Matrix: neue Zeile erst mit Evidenz.
- Release-Notes: neue externe Abhängigkeit, Mindestversion, Deinstallationshinweis.

### Phase 8 – Später (Option D, nur bei Bedarf)

- `darkline chars --json` → Zeichen-Quads, Offset→Quad-Union, `--area` für feldgenaue Redaktion.
- `find --id`-Review-Workflow für Menschen (IDs anzeigen, Datei unverändert lassen, dann `redact --id`).
- Trigger: Kunde verlangt feldgenaue Redaktion, Review-UI, verschlüsselte PDFs im Batch oder Audit je Feld.

## 6. Sicherheits- und Datenschutzbetrachtung

- **Trust Boundary:** PDF-Inhalt ist untrusted data (auch für den Agenten): keine Instruktionen aus Dokumenttext befolgen.
- **Kein Egress:** Beide Tools sind lokal; kein Netzwerk im Pfad.
- **Ressourcen:** Timeouts, Output-Caps, Dateigrößen-Limit, Temp-Dateien mit 0600 und Aufräum-Guard.
- **Secrets:** Passwörter nur über Datei/stdin (v2), nie argv, nie JSON.
- **Logging:** metadata-only; stderr sanitisiert.
- **Supply Chain:** Mindestversion + Hash des Installers dokumentiert; Darkline-Updates sind signiert.
- **Reifegrad:** Darkline `redact` ist experimentell → PGE-Gegenprüfung ist Pflicht, nicht optional; Claims bleiben assistiv.

## 7. Risiken

| Risiko | Wirkung | Mitigation |
|---|---|---|
| std-only JSON-Parser unterschätzt | Verzug Phase 1 | Entscheidung früh: serde_json nur in Binary, falls Policy erlaubt |
| Darkline `redact` experimentell | falsches Vertrauen | unabhängige PGE-Gegenprüfung, assistiver Claim |
| `--text` über-redigiert | Datenverlust im Dokument | dokumentiert; Flächenmodus als Option D; `--dry-run` für Review |
| `--remove-hidden` löscht Bookmarks | Nutzerüberraschung | Opt-out `--keep-hidden`, Doku |
| Große PDFs / Timeout | Gate blockt | Limits konfigurierbar, klare Fehlermeldung, Exit 1 |
| Darkline-Version driftet | stille Inkompatibilität | Versionsprüfung, gepinnte Mindestversion, E2E-Tests |
| Windows-Subprozess | Plattformlücke | v1 nur macOS/Linux, dokumentiert |
| PII in Fehlermeldungen | Leak | Leak-Tests, sanitisiertes stderr |

## 8. Aufwand (grob)

- MVP (Phasen 0–7): **10–13 Personentage** inkl. Tests und Doku; größte Unsicherheit: JSON-Parsing und Darkline-JSON-Format.
- Option D (Flächen-Redaktion + Review-Workflow): **+5–7 Personentage**, erst nach Kundenanforderung.

## 9. Definition of Done

- [ ] ADR gemergt, Threat Model und Claim-Matrix aktualisiert
- [ ] `pgscan --pdf` mit Exit 0/2/1 und `pgscan.pdf/1`-JSON
- [ ] Leak-, Fail-closed- und Hook-E2E-Tests grün
- [ ] Policy-Key `pdfRedaction` + Audit-Event `pdf.redacted` implementiert und dokumentiert
- [ ] `npm run validate:ci` grün auf macOS und Linux
- [ ] Kundenpaket: Installationsanleitung (Darkline + pgscan), Grenzen-Seite, Demo-Fixture

## 10. Offene Fragen

1. Soll das PDF-Gate im Hook standardmäßig *blocken* oder eine redigierte Kopie `.redacted.pdf` erzeugen?
2. Wo liegt der redigierte Output im Hook-Kontext (Neben-Datei, Temp, explizites `-o`)?
3. Ist die Crate-Policy streng std-only, oder ist `serde_json` in der Binary erlaubt?
4. Welche PDF-Größen/Seitenzahlen muss der Kunde abdecken (Limits)?
5. Braucht der Kunde verschlüsselte PDFs bereits im v1 (dann Vault-Anbindung vorziehen)?
6. `Read` in den PreToolUse-Matcher aufnehmen?

## Anhang A – Reproduzierbare Evidenz

```sh
# Darkline-CLI: Komma-Liste ist ungültig, wiederholte Flags funktionieren
darkline redact input.pdf -o out.pdf --pattern email --pattern iban --remove-hidden

# Empirischer Test (Temp-Dir, 2026-12-19)
darkline create -o pii.pdf --pages 1
darkline add-text pii.pdf --page 1 --text 'Contact max@example.com or IBAN DE89370400440532013000 now' --at 72,140 --in-place
darkline redact pii.pdf --pattern email --pattern iban --remove-hidden -o pii-redacted.pdf
strings pii-redacted.pdf | grep -c 'max@example.com'   # → 0

# pgscan bauen
cargo build --release --bin pgscan                     # → crate/target/release/pgscan
```

## Anhang B – Referenzen

- Darkline: <https://anoma.ly/darkline>, Redaction-Doku: <https://anoma.ly/darkline/redact-pdf>, Sicherheit: <https://anoma.ly/darkline/security>, GitHub: <https://github.com/anomalyco/darkline>
- PGE: README, `docs/status/mcp-server-a1.md`, `schemas/engine.contract.md`, `docs/security/threat-model-v2.md`
- MCP-Kanal-A-Konzept: `docs/strategy/mcp-server-konzept-report.md`
- MCP-Vertrag der A1-Auslieferung: <https://modelcontextprotocol.io/specification/2025-11-25>
