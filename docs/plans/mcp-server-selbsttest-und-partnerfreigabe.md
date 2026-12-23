<!-- doc-face: internal -->

# Privacy Guardrail selbst testen und Geschäftspartnern freigeben (MCP-Server und VS-Code-Extension) — Schritt-für-Schritt-Plan

Stand: 20. Dezember 2026 · Bezug: Monorepo `privacy-guardrail-enterprise`, Pakete
`privacy-guardrail-mcp` v0.1.0 und `privacy-guardrail-vs` 0.1.0 (ADR 0024,
`docs/adr/0024-shared-core-packaging.md`: Paketversion, Familienversion und
Server-Banner nutzen bewusst unterschiedliche Nummern), Lizenz Apache-2.0.

## 0. Kurzfassung

Der MCP-Server und die VS-Code-Extension werden vor der Weitergabe an
Geschäftspartner auf der eigenen Maschine vollständig erprobt (Dogfooding in
OpenCode bzw. im eigenen VS Code) und danach als Tarball bzw. VSIX an Partner
übergeben. Drei Phasen:

| Phase | Inhalt | Status (20. Dezember 2026) |
|---|---|---|
| 1 — Selbsttest | Build, Tests, Tarball-E2E, Einbindung in OpenCode, Smoke-Test aller vier Tools; VS-Extension: Tests, VSIX-Bau, Installation im eigenen VS Code | T1–T12 ausgeführt, nachgewiesen (T12 automatisierter Extension-Host-E2E) |
| 2 — Partnerpaket | Tarball und VSIX bauen, Lizenzen beilegen, prüfen, Prüfsummen | offen (ca. 30 Minuten, sobald Partner feststehen) |
| 3 — Übergabe | NDA, Übergabe mit Prüfsummen und Quittung, Test, Feedback, Update, Widerruf | offen (je Partner ca. 30 Minuten) |

Verteilung ausschließlich als Tarball und VSIX direkt an Partner (kein
npm-Registry-Publish, kein Marketplace-Eintrag, kein Repo-Zugang) — dasselbe
Modell wie beim Vorstandsskill
(`docs/plans/vorstandsskill-partnerfreigabe.md`, dort Variante C).

## 1. Ausgangslage (belegt)

- Paket `privacy-guardrail-mcp` v0.1.0 (`mcp-server/package.json`), bin
  `privacy-guardrail-mcp` → `bin/pge-mcp.js`, `files`-Whitelist: `bin`,
  `dist-mcp`, `engine`, `install`, `src/hook`, `README.md`. `prepack` baut
  `dist-mcp` frisch und kopiert die WASM-Engine (`../crate/pkg-node` →
  `engine/`) sowie `install-claude-hook.mjs` → `install/`.
- Der Server läuft lokal über stdio, ohne Netz-Egress, und ist ausdrücklich
  eine Assistenz, kein Gate. Vier Tools: `scan_text`, `scan_files` (max. 50
  Pfade je Aufruf), `redact`, `policy_check`. Antworten enthalten ausschließlich
  Metadaten: Typ, Byte-Offsets, Score, Quelle, Anzahlen, Laufzeiten — nie
  Originalwerte.
- Der Claude-Code-PreToolUse-Hook (`src/hook/pg-hook-claude.mjs`) ist das
  deterministische Gate. Er ruft `pgscan` ausschließlich über `PGSCAN_PATH`
  auf und verweigert ohne diese Variable (fail-closed). `pgscan` liegt seit
  ADR 0024 nicht mehr im Tarball; der Hook-Test beim Partner ist erst nach
  separater `pgscan`-Übergabe möglich.
- Versionsdivergenz bewusst (ADR 0024): Paket 0.1.0, Produktfamilie 0.7.0,
  Server-Banner 0.6.0. Schritt 5 der ADR (Angleichung) ist offen. Update 2026-12-23: Banner jetzt 0.7.0 (W1, ADR-0024-Addendum); Generator-Schritt bleibt offen.
- Bestehende Partner-Doku: `docs/developer/mcp-server-partner-install.md`
  (extern, englisch, Installation). Referenz im Tarball: `README.md`
  (deutsch). Eine deutschsprachige Testanleitung fehlte bislang.
- `release/` enthielt vor diesem Plan nur Extension-Artefakte (0.6.0-dev),
  noch keinen MCP-Tarball.
- Zweites freigabefähiges Artefakt: die VS-Code-Extension `privacy-guardrail-vs`
  0.1.0 (`vs-plugin/package.json`, ADR 0015). Sie nutzt dieselbe Engine wie der
  MCP-Server (gebündelt als `wasm-src/`), läuft in-process im Editor und
  bietet: Fundstellen beim Öffnen/Speichern als Diagnostics (metadata-only),
  Quick-Fix-Platzhalter, `Scan Workspace`, best-effort-Paste-Redaktion sowie die
  MCP-Registrierung der vier Tools für Copilot. Referenz: `vs-plugin/README.md`
  (deutsch, intern).
- Laut `docs/developer/vscode-extension-limitations.md` war die VSIX bislang
  nie auf einer echten VS-Code-Instanz installiert; diese Lücke schließt T11
  auf der Eigentümer-Maschine.

## 2. Entscheidungen vor dem ersten Schritt

| Nr. | Frage | Vorgabe |
|---|---|---|
| D1 | Freigabeform | Tarball an Partner; kein Registry-Publish, kein Repo-Zugang (Vorstandsskill-Variante C) |
| D2 | Sprache und Plattform-Abdeckung der Partner-Doku | Deutsch; MCP-Standard generisch beschreiben, Client-Beispiele als Tabelle |
| D3 | Selbsttest-Umfang | volle Live-Verifikation auf der eigenen Maschine, bevor eine Aussage in die Doku kommt |
| D4 | Übergabe und Widerruf | NDA je Partner, Übergabe mit Prüfsumme und Quittung, Freigabeliste, Widerruf organisatorisch (Vorstandsskill-Muster) |
| D5 | Zweites Partner-Artefakt | VS-Code-Extension ergänzend als VSIX per Übergabe freigeben (Sideload; kein Marketplace — Publisher-Konto offen, siehe offene Punkte) |

## 3. Phase 1 — Selbsttest (T1–T12; vollständig am 20. Dezember 2026 ausgeführt)

**T1 Preflight.** Node v22.22.3; `dist-mcp/mcp-server/src/server.js` vorhanden;
`crate/pkg` und `crate/pkg-node` gebaut; `crate/target/release/pgscan` gebaut
(14. Dezember 2026, ca. 1,7 MB); `mcp-server/engine` gebündelt; `.gitignore`
ohne OpenCode-Einträge.

**T2 Build.** `npm run build:mcp` — TypeScript-Kompilierung ohne Fehler
(Exit 0).

**T3 Tests.** `npm run test:mcp` — 6 Suiten (claude-hook, tools, perf,
enterprise, ner-detector, engine.contract), 52 Tests, alle bestanden, 2,078 s
(Stand: 20. Dezember 2026). Perf-Zeilen: `engine_init` 1–3 ms, `scan_text` kalt
16–17 ms. Server-Banner: „privacy-guardrail MCP server 0.6.0 (stdio)“.

**T4 Tarball-E2E.** `node scripts/mcp-tarball-e2e.mjs` — bestanden: Handshake,
vier Tools, `scan_text` ohne Wert-Leak, Hook-Deny auf IBAN im Bash-Tool-Input
ohne Leak, Installer schreibt korrekten Hook-Pfad, Reinstall
(Upgrade-Pfad) funktioniert.

**T5 OpenCode einbinden.** `opencode.json` am Repo-Root angelegt (untracked;
Commit-Entscheidung offen):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "privacy-guardrail": {
        "type": "local",
        "command": ["node", "dist-mcp/mcp-server/src/server.js"]
      }
    }
  }
}
```

Der Config-Watcher hat den Server ohne Neustart übernommen; in der laufenden
OpenCode-Sitzung erschien der Namespace `privacy-guardrail` mit allen vier
Tools. Kein `environment`-Block nötig: Ohne `PG_MCP_WASM_DIR` nutzt der Server
die Engine aus der Repo-Wurzel.

**T6 Smoke-Test der vier Tools (live, 20. Dezember 2026).** Aufrufe über den
Code-Mode der laufenden OpenCode-Sitzung mit synthetischen Testdaten (Beispiel-
Name, Beispiel-E-Mail, Beispiel-IBAN, Beispiel-Telefon, Beispiel-Kundennummer):

| Tool | Ergebnis |
|---|---|
| `scan_text` | 3 Fundstellen: EMAIL (Score 1), IBAN (0,95), PHONE (0,7); Byte-Offsets 30–45, 52–79, 89–104; Quelle `regex`; Entscheidung `review` |
| `redact` | `[EMAIL_1]`, `[IBAN_1]`, `[PHONE_1]`; 3 Ersetzungen; 16 ms |
| `policy_check` mit `enforcementMode: block` | Entscheidung `block`; Begründungen nennen nur Typen und Anzahlen |
| `scan_files` (Testdatei) | 132 Bytes gelesen, 3 Fundstellen, `truncated: false`, 16 ms, Budget 5000 ms |

Leak-Prüfung: Keiner der Originalwerte (E-Mail, IBAN, Telefonnummer) kommt in
irgendeiner Tool-Antwort vor.

**T7 Grenzen bestätigt.** NER ist aus: Der Beispiel-Personenname und die
Beispiel-Kundennummer werden nicht erkannt — dokumentiertes Verhalten, im
Smoke-Test sichtbar. `rule_ids` bleibt ohne eigene Regeln leer.

**T8 Doku-Checks.** `npm run check:docs` nach Anlage der beiden Dokumente
(Ergebnis in Abschnitt 10).

**T9 VS-Extension-Tests.** `npm run test:vs` — 11 Suiten (engine.smoke,
hook-config, hook-severity-drift, metadata-only, offsets, paste, pg-hook,
placeholders, pre-commit, scan, severity), 46 Tests, alle bestanden, 1,818 s
(Stand: 20. Dezember 2026). Deckt u. a. Metadata-only-Härtung, Hook-Entscheidung
per `child_process`, Pre-Commit in einem temporären Git-Repo und den
Engine-Smoke gegen das echte WASM ab.

**T10 VSIX bauen.** `npm run package:vs` — frisch gebaut:
`vs-plugin/privacy-guardrail-vs-0.1.0.vsix`, 3249 Dateien, 5,02 MB (`dist-vs/`,
`mcp-dist/`, `wasm-src/`, `templates/`, `node_modules/`, `LICENSE.txt`, `NOTICE`,
Readme). Zwei Nachweise: Die vsce-Bundling-Warnung (roh ausgeliefertes
`node_modules`, 3249 Dateien) ist bekannt und als Vor-Marketplace-Aufgabe in
`docs/developer/vscode-extension-limitations.md` dokumentiert. `NOTICE` fehlte
im VSIX (vsce nimmt nur `LICENSE` automatisch auf) und wurde ergänzt —
dasselbe Muster wie P3 beim Tarball.

**T11 Install-E2E auf der Eigentümer-Maschine.** VSIX über
`code --install-extension` ins eigene VS Code (1.141.1) installiert;
`code --list-extensions` bestätigt `privacy-guardrail-dev.privacy-guardrail-vs@0.1.0`.
Test-Workspace mit drei synthetischen Dateien angelegt (Testdatei mit
Fundstellen, negative Kontrolle, Prüfliste für die Sichtprüfung) und VS Code
darauf geöffnet. Die im Limitations-Dokument notierte Lücke „nie auf einer
echten Instanz installiert" ist damit auf der Eigentümer-Maschine geschlossen;
eine fremde, saubere Maschine bleibt dem Partnertest vorbehalten.

**T12 Sichtprüfung in der echten Instanz (automatisiert erledigt).** Die
Prüfliste wurde statt des manuellen Fenster-Durchlaufs als automatisierter
Extension-Host-E2E ausgeführt: `vs-plugin/scripts/e2e-runner.cjs`, gestartet
über die installierte VS-Code-Binary (1.141.1) mit
`--extensionDevelopmentPath`/`--extensionTestsPath`, isoliertem
`--user-data-dir` und leerem `--extensions-dir`. Ergebnis (Exit 0):
Diagnostics (3 Fundstellen EMAIL/IBAN/PHONE, Warning, Meldung nur mit Typ und
Score), Quick-Fix (`Ersetze mit [EMAIL_1]`, exakte Fundstellen-Range), Modus
`block` (3 Errors, nichts wird blockiert), `Scan Workspace` (3 Fundstellen in
einer nie geöffneten Datei, nur Metadaten), negative Kontrolle (keine
Diagnostics). Bewusst nicht im E2E: Paste-Redaktion (best-effort-UI-Flow, von
der Jest-Paste-Suite abgedeckt) und Copilot-MCP (braucht `pgscan`, ADR 0024).
Befund aus dem ersten Lauf: Im gemeinsamen `~/.vscode/extensions` brach eine
Fremd-Extension den Lauf ab (Canceled im Extension-Host); isoliertes
`--extensions-dir` gehört daher zum reproduzierbaren Ablauf. Der manuelle
Durchlauf nach `PRUEFLISTE.md` bleibt optional (subjektive Nutzererfahrung,
insbesondere Paste).

## 4. Phase 2 — Partnerpaket bauen und prüfen (P1–P5)

**P1 Version benennen.** Für die Freigabe gilt die Paketversion
`privacy-guardrail-mcp` 0.1.0 (`mcp-server/package.json`). Die Divergenz zu
Familie (0.7.0) und Banner (0.6.0) ist ADR 0024 geschuldet und wird Partnern
nicht erklärt — die Anleitung nennt nur die Paketversion.

**P2 Tarball bauen:**

```bash
cd mcp-server && npm pack --pack-destination ../release
shasum -a 256 ../release/privacy-guardrail-mcp-0.1.0.tgz
```

`prepack` baut `dist-mcp` frisch; der Tarball landet in `release/`.

**P3 Lizenz beilegen (erledigt, 20. Dezember 2026).** `LICENSE` und `NOTICE`
lagen nicht im Paketordner. `npm pack` nimmt `LICENSE` automatisch auf,
`NOTICE` aber erst über die `files`-Whitelist. Beides ist erledigt: Die Dateien
sind nach `mcp-server/` kopiert und `"NOTICE"` in die `files`-Whitelist
ergänzt; ein Pack-Durchlauf (Dry-Run) bestätigt beide im Tarball
(101 Dateien, ca. 534 kB).

**P4 Paket prüfen.** Vier Kontrollen:
1. `tar -tzf` zeigt nur die Whitelist: `bin/`, `dist-mcp/`, `engine/`,
   `install/`, `src/hook/`, `README.md`, `package.json`, `LICENSE`, `NOTICE`.
2. Kein Originalwert, kein interner Pfad, kein Kundenname im Tarball
   (entpacken und Stichproben prüfen; die E2E-Beispielwerte sind synthetisch
   und dürfen enthalten sein).
3. `README.md` (deutsch, Referenz) und `LICENSE`/`NOTICE` enthalten; der
   Installer liegt unter `install/`.
4. Probe-Installation in ein leeres Projekt, dann der Verify-Schritt der
   Anleitung: `scan_text` auf `max@example.com` → `EMAIL`-Fundstelle ohne
   Wert.

**P5 Abschlusskontrolle.** `node scripts/mcp-tarball-e2e.mjs` unmittelbar vor
dem Versand erneut ausführen.

**P6 VSIX für Partner.** Frisch bauen, nach `release/` kopieren, Prüfsumme:

```bash
npm run package:vs
cp vs-plugin/privacy-guardrail-vs-0.1.0.vsix release/
shasum -a 256 release/privacy-guardrail-vs-0.1.0.vsix
```

Kontrolle: Die vsce-Ausgabe zeigt `dist-vs/`, `mcp-dist/`, `wasm-src/`,
`templates/`, `LICENSE.txt`, `NOTICE` und die Readme; `NOTICE` liegt seit T10
im Paket, die gebündelte MCP-Runtime (`mcp-dist/`) ist derselbe `build:mcp`-
Stand wie im Tarball. Der Editor-Teil wird beim Partner über die Szenarien
VS1–VS7 der Anleitung geprüft.

## 5. Phase 3 — Übergabe, Test, Feedback, Widerruf (Ü1–Ü5)

**Ü1 Partnerliste und NDA.** Erst anlegen, wenn die Partner feststehen. Je
Partner: Firma, Person, Rolle, E-Mail, NDA-Datum, Version, Prüfsumme,
Übergabedatum, Quittung, Widerruf. Ablage:
`docs/management/mcp-server-partner-freigaben.md` (intern, neue Datei).

**Ü2 Übergabe.** Tarball und VSIX plus Testanleitung
(`docs/developer/mcp-server-partner-testanleitung.md`, extern; deckt beide
Artefakte ab) plus beide Prüfsummen über den vereinbarten Kanal. Empfang mit
Name, Datum und Prüfsummen quittieren lassen; die Quittung gehört in die
Freigabeliste. Partner ohne VS-Code-Interesse erhalten nur den Tarball.

**Ü3 Test beim Partner.** Der Partner installiert nach der Anleitung und
arbeitet die Test-Szenarien ab (synthetische Testdaten, erwartete Ergebnisse,
Feedback-Tabelle). Rückmeldung an die Ansprechperson.

**Ü4 Update.** Neue Version → neuer Tarball mit neuer Prüfsumme; alte
Einträge in der Freigabeliste als „ersetzt“ markieren. Es gibt kein
automatisches Update beim Partner.

**Ü5 Widerruf.** Organisatorisch: Rücknahme vereinbaren, Löschung beim
Partner bestätigen lassen, Freigabeliste aktualisieren. Ein Tarball ist
kopierbar, ein technischer Entzug gibt es nicht — dasselbe Restrisiko wie bei
Variante C des Vorstandsskills.

## 6. Prüfliste vor der ersten Übergabe

- [ ] NDA je Partner unterschrieben.
- [ ] Tarball gebaut (P2) und geprüft (P4, P5).
- [ ] VSIX gebaut (P6) und geprüft; `NOTICE` liegt im VSIX.
- [ ] `LICENSE` und `NOTICE` liegen im Tarball.
- [ ] Prüfsummen (Tarball, VSIX) notiert und in der Übergabenachricht genannt.
- [ ] Partner erhält die Testanleitung (extern), nicht dieses Dokument.
- [ ] Freigabeliste angelegt (Ü1), Quittungsweg vereinbart.
- [ ] Feedbackweg und Widerrufsweg vereinbart.

## 7. Nachweis und Ablage

- Selbsttest-Nachweise: Abschnitt 3 (T1–T8) sowie `opencode.json` am
  Repo-Root (Dogfooding-Config, untracked).
- Partner-Ablage: `docs/management/mcp-server-partner-freigaben.md` ab Ü1.
- Übergabe-Unterlagen je Partner: Tarball, Testanleitung, Prüfsumme,
  Quittung.

## 8. Offene Punkte und Risiken

- ADR 0024 Schritt 5 (Versionsangleichung) offen; die Anleitung kommuniziert
  nur die Paketversion.
- `pgscan` liegt nicht im Tarball: Der Hook-Test beim Partner ist erst nach
  separater, signierter `pgscan`-Übergabe möglich (ADR 0024, offen); bis dahin
  bleibt der Hook in der Partner-Anleitung bewusst optional.
- NER ist aus; False Positives/Negatives sind ein Kalibrierungsthema. Die
  Grenzen stehen in der Anleitung.
- `opencode.json` ist untracked; Commit-Entscheidung offen.
- Widerruf ist organisatorisch, nicht technisch erzwingbar.
- Marketplace-Publish der Extension offen (Publisher-Konto, Naming/Markenklärung,
  vorher Bundling mit esbuild — siehe `docs/developer/vscode-extension-limitations.md`
  und `docs/status/vs-plugin-weiterentwicklung-maintenance.md` §6); Partner
  erhalten die VSIX per Übergabe ohne Auto-Update.
- T12 ist automatisiert erledigt; offen bleibt der manuelle Durchlauf im
  Editor (subjektive Nutzererfahrung, insbesondere der Paste-Flow VS4, den nur
  die Jest-Suite abdeckt).

## 9. Aufwand

| Phase | einmalig | je Partner |
|---|---|---|
| 1 — Selbsttest | ca. 2 Stunden (am 20. Dezember 2026 ausgeführt: MCP-Server und VS-Extension) | — |
| 2 — Partnerpaket | ca. 30 Minuten | — |
| 3 — Übergabe inkl. Betreuung | — | ca. 30 Minuten plus Rückmeldungen |

## 10. Stand der Umsetzung (20. Dezember 2026)

Phase 1 ist für den MCP-Server vollständig ausgeführt (T1–T7 oben
nachgewiesen; T8 mit diesem Dokument erledigt — Ergebnis: `npm run check:docs`
bestanden, 193 Markdown-Dateien geprüft). Ergänzend am selben Tag die
VS-Code-Extension: T9–T11 ausgeführt (46 Tests grün, VSIX frisch gebaut,
Install-E2E auf der Eigentümer-Maschine, `NOTICE` ins VSIX ergänzt); T12 als
automatisierter Extension-Host-E2E erledigt (Diagnostics, Quick-Fix, Modus
`block`, Workspace-Scan, negative Kontrolle — alle grün; Paste nur per Jest
abgedeckt, Copilot-MCP offen).
`opencode.json` liegt am Repo-Root (untracked). `LICENSE` und `NOTICE` sind
nach `mcp-server/` kopiert und `NOTICE` in die `files`-Whitelist aufgenommen;
ein Pack-Durchlauf bestätigt, dass beide in den Tarball aufgenommen werden.
Die Hook-Passage in `docs/developer/mcp-server-partner-install.md` ist auf den
Ist-Stand korrigiert (`pgscan` nicht im Tarball, `PGSCAN_PATH` Pflicht). Die
Testanleitung `docs/developer/mcp-server-partner-testanleitung.md` (extern,
deutsch) ist neu angelegt und deckt seit heute beide Artefakte ab (Teil 1
MCP-Server, Teil 2 VS-Code-Extension). Das Limitations-Dokument
`docs/developer/vscode-extension-limitations.md` ist auf den Stand der
Installation aktualisiert.

Offen: Phase 2 und 3, sobald die Partnerliste steht; die Freigabeliste wird
erst dann angelegt (Ü1); optionaler manueller Paste-Durchlauf (VS4) im Editor.
