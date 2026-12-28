<!-- doc-face: internal -->

# Repo-Audit: potenzielle Verbesserungen (Code, Doku, Logik)

Stand: 2026-12-10, Basis-HEAD `8ec5055`. Internes Arbeitsdokument, keine öffentliche Aussage.
Ergänzt `docs/status/claim-matrix.md` (Claims) und `docs/strategy/ai-gateway-plugin-evaluierung.md` (Gateway-Strategie).

## Kurzfazit

Das Repo ist in gutem Zustand: keine TODO/FIXME/HACK-Marker im eigenen Code, keine leeren
catch-Blöcke, 0 Coverage-Lücken im Gortex-Graph, `npm run check:docs` und
`npm run version:check` laufen grün. Die relevanten Verbesserungen liegen weniger in
offensichtlich kaputtem Code als in vier Zonen:

1. **Sicherheits-Härtung an wenigen Stellen** (schwacher Zufall für IDs, `innerHTML` mit
   Options-Interpolation, Rust-`unwrap` in Produktionspfaden, nicht triagierte SAST-Funde).
2. **Offset-Pipeline**: Die Byte↔Character-Konvertierung ist O(n) pro Aufruf und wird pro
   Span zweimal ausgeführt; das ist ein Perf- und ein Randfall-Thema.
3. **Wartbarkeit** großer Dateien und eines großen Test-Klon-Anteils.
4. **Doku-/Logik-Konsistenz** rund um NER (Rust-Stub vs. TS-Implementierung) und den
   unfertigen MCP-Hook-Arbeitsstand.

## Positiv bestätigt

- `crate/src/ner.rs`: `detect_ner()` liefert bewusst leer, `is_model_loaded()` ist false
  („Phase 2 mit tract ONNX"). Echte NER läuft in TypeScript über Transformers.js.
- `src/shared/de-anonymizer.ts`: strikter kanonischer Pass, tolerante Varianten nur gated
  über die EntityMap.
- mcp-server liefert metadata-only Fundstellen (Typ, Byte-Offsets, Score, Source), nie
  Originalwerte.
- Keine einzige `eslint-disable` in `src/` außer einem begründeten CJS-`require` in
  `mcp-server/src/engine.ts`.

## Priorisierte Liste

| Prio | Bereich | Fund | Ort | Warum |
|---|---|---|---|---|
| P0 | Security | IDs aus `Math.random()` | `src/shared/identity-vault-records.ts:14` (`makeId`) | Kein kryptografischer Zufall für Vault-Record-IDs (CWE-338) |
| P0 | Security | `innerHTML` mit Options-Interpolation | `src/ui/cancel-decision-dialog/cancel-decision-dialog.ts:83` | `title/body/confirmLabel/cancelLabel` werden unescaped eingesetzt; XSS-Quelle, falls je dynamisch befüllt |
| P0 | Security | `innerHTML` mit Template-Interpolation | `src/ui/banner/de-anon-banner.ts:124` | `theme` ist typisiert, aber zur Laufzeit nicht validiert; gleiche Härtung anwenden |
| P0 | Robustheit | `text.find(matched_text).unwrap()` | `crate/src/pipeline.rs:188/224/225` | Panic bei NER-Spans, die nicht exakt im Text liegen |
| P0 | Robustheit | `Mutex::lock().unwrap()` | `crate/src/regex_recognizers.rs:191/204` | Mutex-Vergiftung panict den WASM-Pfad |
| P0 | Security | CWE-22-Pfadfunde (12) nicht triagiert | Gortex-SA STAST | Nutzer-/Policy-gesteuerte Pfade sind vertrauensgrenzennah |
| P1 | Datenschutz | 29 `console.log` in `src/` | u. a. `company-secrets-sync.ts`, offscreen, content-script | Prüfen, dass keine Klartextwerte/PII geloggt werden; Debug-Logger gaten |
| P1 | Performance | O(n)-Offset-Konvertierung, 2× pro Span | `src/shared/text-offsets.ts` | 19 Dependents, Multi-Span-Pipelines; zusätzlich Mid-Char-Rundung |
| P1 | Security | `eval`/`new Function` | `mcp-server/src/engine.ts:57`, `src/offscreen/ner/assets.ts:34`, `benchmark/detection-harness.ts:224` | Teilweise beabsichtigt (dynamischer Import, Test-Harness); Begründung dokumentieren und aus dem Shipped-Pfad halten, wo möglich |
| P1 | Security | CWE-915 Prototype Pollution (2) | Gortex-SAST | Triagieren |
| P1 | Wartbarkeit | Große Dateien | content-script.ts 839, regex_recognizers.rs 817, pipeline.rs 773, audit-log.ts 679, company-secrets-sync.ts 603, message-types.ts 588, paste-interceptor.ts 566 | Module schneiden entlang klarer Seams |
| P1 | Doku/Logik | NER-Zustand inkonsistent dargestellt | `crate/src/ner.rs`, `mcp-server` (NER aus), README | Eine Aussage pro Kanal: Wo läuft NER, wo nur Regex? |
| P1 | Prozess | Unfertiger Hook-Arbeitsstand | `mcp-server/src/hook/`, `scripts/install-claude-hook.mjs`, `tests/mcp-server/claude-hook.test.ts` (untracked) | Abschließen und committen oder bewusst parken |
| P2 | Wartbarkeit | 154 Klon-Cluster / 504 Paare | Gortex-Clones, überwiegend Tests | Gemeinsame Test-Fixtures/Helper extrahieren |
| P2 | Log-Hygiene | Debug-Logs ohne einheitliches Gate | `src/` | Zentraler, env-gesteuerter Logger |
| P2 | Doku | Interne Strategiedokumente im Repo | `docs/strategy/` | Prüfen, dass sie nicht in Public-Artefakte (npx-Paket, Marketplace-Bundle) gelangen |

## Umsetzungsstand und Triage (2026-12-10)

### Umgesetzt
- `makeId`: Web Crypto (`getRandomValues`) statt `Math.random`; Fallback nur für Runtimes ohne Web Crypto.
- `CancelDecisionDialog.show`: statisches Markup; `title/body/confirmLabel/cancelLabel` per `textContent`; `data-theme` per `dataset`. Regressionstest: Options mit `<img onerror>` erzeugen kein Element.
- `attachDeAnonBanner`: `data-theme` wird nach dem Rendern gesetzt statt ins Template interpoliert.
- `sliceTextByByteOffsets`: eine Vorwärts-Konvertierung für beide Offsets; Property-Test gegen die bisherige Per-Offset-Referenz über alle Byte-Grenzen (Emoji, Umlaute, CRLF, start > end).
- `regex_recognizers.rs`: `COMPANY_RULES.lock()` nutzt `unwrap_or_else(|e| e.into_inner())` in `update_company_rules` und `detect_company_secrets`.
- `pipeline.rs`: verbleibende `find(...).unwrap()` in Test-Helfern durch `expect` mit Message ersetzt.

### Triage-Ergebnisse (korrigierend)
- **pipeline.rs-Unwraps sind Test-only**: `external_span` und `assert_structured_regex_wins_over_same_range_ner` liegen im `#[cfg(test)] mod tests` (ab Zeile 141). Kein Produktions-Panic; die frühere P0-Einstufung war zu hoch.
- **Mutex**: in WASM typischerweise single-threaded; Poisoning ist vor allem in nativen Tests relevant. Härtung sinnvoll, Impact niedriger als P0.
- **CWE-22 (12)**: alle `filepath.Join` mit `ProgramData`-Env, konstanten Pfaden oder `fs.ReadDir`-Einträgen (`entry.Name()` kann kein `..` sein). Keine untrusted Traversal; dokumentierte Suppression statt Code-Fix.
- **CWE-915 (2)**: Detector `js-require-with-variable` (mislabeled) in `mcp-server/src/engine.ts:71` und `vs-plugin/spike/latency-spike.mjs:61` – beabsichtigte dynamische Requires. Dokumentieren, nicht umbauen.
- **CWE-338 (2)**: `makeId` erledigt; `src/options/rules-model.ts:68` ist eine UI-Request-ID im Testpfad → akzeptabel.
- **CWE-95 (3)**: `eval('require')` in `src/offscreen/ner/assets.ts:34` ist ein Node/Browser-Shim (nur für Nicht-http(s)/Extension-URLs, try/catch, privacy-boundary-pinned); Harness beabsichtigt; `engine.ts` dynamischer Import. Empfehlung: begründete Suppression.
- **CWE-79 (6)**: zwei Stellen gehärtet; vier weitere UI-Templates (`clipboard-toast`, `critical-local-ai-modal`, `page-status-chip`, `scanning-indicator`) interpolieren interne Enums (`theme`, `level`, …). Folge-Härtung, niedrige Priorität.
- **console.log (29 in src)**: Spot-Check zeigt Status-/Zähler-Meldungen (CompanySecrets-Regelanzahl, NER-Modell/Device/LoadMs, Vault-Reload) – keine Texte, Matches oder Vault-Werte sichtbar. Vollständige Zeilenprüfung + Logger-Gate bleiben offen.

## Details

### 1. Schwacher Zufall für Vault-IDs (P0)

`src/shared/identity-vault-records.ts:14`:

```ts
const rand = Math.random().toString(36).slice(2, 10);
```

IDs identifizieren Vault-Records, die Reidentifikationsdaten tragen. `Math.random()` ist
nicht kryptografisch und in manchen Umgebungen vorhersagbar. Fix: `crypto.randomUUID()`
oder `crypto.getRandomValues()`. Prüfen, ob IDs irgendwo als Capability gelten (dann auch
Länge/Format anpassen) oder nur als Map-Key dienen (dann reicht randomUUID).

### 2. `innerHTML` mit interpolierter API-Oberfläche (P0)

`cancel-decision-dialog.ts:83` setzt `this.options.title`, `body`, `confirmLabel`,
`cancelLabel` unescaped in HTML. Heute vermutlich nur mit statischen Strings aufgerufen,
aber die Options sind ein öffentliches Interface. Zwei Wege:

- minimal: `escapeHtml()` für jeden interpolierten Wert,
- sauberer: Markup statisch einsetzen und die Texte per `textContent` setzen.

`de-anon-banner.ts:124` interpoliert `${theme}` und `${BANNER_STYLES}`. `theme` ist ein
Union-Typ, zur Laufzeit aber ungeprüft. Gleiche Behandlung oder explizite Whitelist.

Die übrigen `innerHTML`-Treffer sind statisches Markup in Tests und UI-Skeletten; dort ist
kein Handlungsbedarf.

### 3. Rust-Panics (P0, nach Triage korrigiert)

**Korrektur:** Die `pipeline.rs`-Unwraps liegen im Test-Modul (ab Zeile 141), nicht im
Produktionspfad. Sie wurden nur durch `expect` mit klarer Message ersetzt. Der Mutex in
`regex_recognizers.rs` ist Produktionscode, aber in WASM single-threaded; die Härtung ist
trotzdem umgesetzt.

- `pipeline.rs:188/224/225`: `text.find(matched_text)` in Test-Helfern. Erledigt: `expect`.
- `regex_recognizers.rs:191/204`: `COMPANY_RULES.lock()` in `update_company_rules` und
  `detect_company_secrets`. Erledigt: `unwrap_or_else(|e| e.into_inner())`.

### 4. Byte↔Character-Offsets (P1)

`src/shared/text-offsets.ts` (35 Zeilen, 19 Dependents):

- `byteOffsetToStringIndex` läuft pro Aufruf O(n) durch den String und rundet einen
  Byte-Offset mitten im Zeichen auf das Zeichenende.
- `sliceTextByByteOffsets` ruft die Konvertierung zweimal pro Span auf, also O(2n) je Span.

Bei vielen Spans auf langen Pastes summiert sich das. Zwei Verbesserungen:

1. Eine einzige Vorwärts-Konvertierung pro Scan (Span-Liste sortiert, ein Durchlauf).
2. Mid-Char-Policy explizit definieren (abrunden vs. aufrunden) und mit Tests für
   Umlaute, Emoji, Surrogate-Paare und CRLF absichern.

### 5. Logging und Datenschutz (P1)

29 `console.log` in `src/`. Für jeden Fund prüfen: Wird ein Text, ein Match oder ein
Vault-Wert geloggt? Falls ja, ist das ein Datenschutz-Leak in DevTools/Logs. Danach:
zentraler Logger mit Level-Gate, keine Inhalte auf Info-Level.

### 6. Dynamischer Code (P1, teils beabsichtigt)

- `mcp-server/src/engine.ts:57` nutzt `new Function` für dynamischen Import mit
  begründeter eslint-disable.
- `src/offscreen/ner/assets.ts:34` und `benchmark/detection-harness.ts:224` nutzen
  `eval('require')`.

Für das Test-Harness ist das akzeptabel. Für `assets.ts` prüfen, ob ein statischer Import
möglich ist; sonst kurz begründen und im SAST-Suppression-File dokumentieren, statt es
stillschweigend zu lassen.

### 7. Große Dateien (P1)

Reihenfolge nach Nutzen:

1. `src/content/content-script.ts` (839) – Orchestrierung von Adaptern, Scan, Overlay.
2. `crate/src/regex_recognizers.rs` (817) – Regeldefinitionen von Matching trennen.
3. `crate/src/pipeline.rs` (773) – Detektion, Merge, Offset-Slicing.
4. `src/background/audit-log.ts` (679) – Event-Schema, Persistenz, HMAC/Kette.

Jeweils vorher Tests sichern; die Dateien haben hohe Komplexitätswerte im Health-Score und
sind damit die besten Kandidaten für kleine, verhaltenserhaltende Schnitte.

### 8. Doku/Logik: NER

Drei Kanäle mit unterschiedlichem NER-Stand: Extension (Transformers.js), Rust/WASM
(Stub), mcp-server (NER aus, nur Regex). Das ist in Ordnung, solange jede Doku es
kanalgenau sagt. Zu prüfen: README, `docs/ARCHITECTURE.md` (internes, nicht versioniertes Dokument), `mcp-server/README.md`,
Claim-Matrix. Eine Matrix „Kanal × Detektor × NER" würde Widersprüche verhindern.

### 9. Prozess: unfertiger Hook-Arbeitsstand

`git status` zeigt untracked: `mcp-server/src/hook/`,
`scripts/install-claude-hook.mjs`, `tests/mcp-server/claude-hook.test.ts`, dazu geänderte
`CHANGELOG.md`, `docs/status/mcp-server-weiterentwicklung-maintenance.md`,
`mcp-server/README.md`. Vor dem nächsten Release entweder fertigstellen und testen oder
explizit parken, damit kein halb dokumentierter Kanal entsteht.

## Empfohlene Umsetzung

Reihenfolge nach Impact × Wahrscheinlichkeit × Aufwand. Jeder PR: ein Fund, ein Test, ein Satz Begründung. Security-Fixes getrennt von Refactorings.

### Block 1 – sofort (P0, je ein kleiner PR)

| Fix | Warum | Umsetzung | Verifikation |
|---|---|---|---|
| `makeId` ohne kryptografischen Zufall | Vault-IDs identifizieren Reidentifikationsdaten; vorhersagbare IDs ermöglichen Korrelation/Enumeration | `crypto.randomUUID()` bzw. `getRandomValues`, Format prüfen | Test: Format und Kollisionsfreiheit |
| `innerHTML` mit Options-Interpolation | XSS im Content-Script-Kontext kann Originals/Restore-Daten extrahieren | Markup statisch, Texte per `textContent`, `theme` whitelisten | Test: Option mit `<img onerror>` wird escaped |
| `pipeline.rs` `find(...).unwrap()` | Panic im WASM-Scan = kompletter Scan-Ausfall, im schlechtesten Fall fail-open | Span verwerfen + Telemetrie statt Panic | Test: NER-Span, der nicht im Text liegt |
| `Mutex::lock().unwrap()` | Vergifteter Mutex lässt jeden weiteren Scan panicken | `unwrap_or_else(|e| e.into_inner())` + Log | Test: Mutex vergiften, dann aufrufen |

### Block 2 – Triage (Analyse vor Fix)

- **CWE-22 (12 Pfadfunde):** pro Fund drei Fragen – erreicht untrusted Input den Pfad, Lese- oder Schreibzugriff, Konsequenz? Ergebnis: Fix, dokumentierte Suppression oder False Positive.
- **29 `console.log`:** jede Zeile klassifizieren (Inhalt/Match/Vault-Wert vs. statisch), dann zentraler level-gesteuerter Logger. Logs sind kein vorgesehener Datenspeicher und widersprechen dem metadata-only-Audit.
- **`eval`/`new Function`:** `assets.ts` prüfen; beabsichtigte Fälle begründet supprimieren, damit echte Fundstellen nicht in Alert-Fatigue untergehen.
- **CWE-915:** gleiche Triage-Kriterien.

### Block 3 – Substanz (P1)

- **`text-offsets.ts`:** zuerst Tests für Umlaute, Emoji, Surrogate, CRLF, Mid-Char; dann eine Vorwärts-Konvertierung pro Scan. 19 Dependents: ein Offset-Fehler bedeutet falsche Redaktion (Leak oder Over-Redaction), Performance ist der Bonus.
- **NER-Matrix (Kanal × Detektor × NER):** eine Tabelle in der Doku, abgeglichen mit Code und Claim-Matrix.
- **MCP-Hook-Arbeitsstand:** fertigstellen, testen, committen oder bewusst parken – unreviewter Code plus geänderte Doku ist die schlechteste Kombination.

### Block 4 – opportunistisch (P2)

Dateien schneiden (content-script, regex_recognizers, pipeline) nur mit grünem Testnetz und ohne Verhaltensänderung; Test-Klone zusammenführen. Wartbarkeit, nicht Risiko – kein großer Refactor während der P0-Bearbeitung.

### Bewusst nicht jetzt

Rust-NER implementieren (Stub ist dokumentiert, TS-NER funktioniert); alle statischen `innerHTML`-Skelette umschreiben; Vault oder Gateway-Architektur „nebenbei" härten (gehört in den Gateway-Plan).

## Nicht geprüft

- Keine Zeile-für-Zeile-Review aller 823 Git-Dateien.
- Bifrost-Laufzeitverhalten und Enterprise-Guardrails (nur OSS-Doku/Code).
- Detektionsqualität (Precision/Recall) auf realen Gateway-Korpora.
- Die konkreten CWE-22- und CWE-915-Treffer wurden noch nicht einzeln gesichtet; sie
  stehen als Triage-Punkte, nicht als bestätigte Schwachstellen.
- Kein Rust-Toolchain im Environment, daher kein `cargo test`/Clippy-Lauf.
