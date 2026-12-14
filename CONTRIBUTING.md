# Contributing

Thank you for helping improve Privacy Guardrail.

This project is in public beta. Contributions should keep the extension's local-first privacy posture intact.

## Contribution Model

- Start with an issue before opening a pull request.
- Keep pull requests small and scoped.
- Use design discussion for large changes, broad refactors, new detection strategies, or changes that affect extension permissions.
- Expect extra review for privacy-sensitive or security-sensitive changes.
- Use synthetic or sanitized examples in issues, tests, screenshots, and documentation.

## Out Of Scope By Policy

The following feature categories are out of scope for this project:

- telemetry
- analytics
- automatic remote feedback collection
- automatic upload of clipboard content, prompts, responses, detected entities, identity maps, vault data, feedback logs, or model input
- training on user content or local feedback logs unless a user separately creates and contributes a sanitized sample outside the extension

## Development Basics

Install dependencies and run the main checks:

```bash
npm install
npm test
npm run check:svelte
npm run test:rust
```

Some full local AI workflows require prepared model assets that are not committed to the repository. A model-free build path is acceptable for routine development, but release validation must use the strict release process once it exists.

## Pull Request Expectations

Pull requests should include:

- a clear description of the user-facing or maintainer-facing change
- focused tests or a clear explanation when tests are not practical
- documentation updates when behavior, permissions, privacy posture, or release workflow changes
- no private planning documents, generated local artifacts, benchmark corpora, local model sources, or raw release archives

Do not include real user content in commits, tests, fixtures, screenshots, or issue discussions.

## Good First Issues

The `good-first-issue` label is reserved for genuinely small, low-risk, well-scoped work.

## Dokumentationssprache

- Interne Dokumentation wird auf Deutsch gepflegt. Ausnahmen: Code-Kommentare, Bezeichner und Zitate aus Code oder Fremdsystemen bleiben in ihrer Originalsprache.
- Externe Partnerdokumente werden auf Deutsch erstellt, wenn die Zielgruppe deutschsprachig ist; englische Fassungen nur, wenn ein Partner sie ausdrücklich braucht.
- Es gibt keine dauerhaften DE/EN-Spiegel: Eine Sprache ist kanonisch, Übersetzungen ersetzen das Original oder werden bei Bedarf neu erzeugt.

## Dokument-Konsolidierungen (Merge-Review-Protokoll)

Jede Zusammenführung mehrerer Dokumente wird nach dieser Checkliste geprüft:

1. **Mapping vollständig:** Quelle → Ziel für jede Datei, inklusive Abschnitten.
2. **Einzigartige Aussagen übernommen:** Zahlen, Tabellen, IDs, Beispiele, Grenzen.
3. **Widersprüche markiert, nicht stillschweigend aufgelöst:** abweichende Zahlen werden gegen die Quelle verifiziert oder als offen dokumentiert.
4. **IDs eindeutig:** `npm run check:docs` (Duplicate-ID-Check).
5. **Metriken aus einer Quelle:** `npm run docs:metrics`, danach `npm run check:docs`.
6. **Sprache kanonisch:** nach der Sprachpolitik oben, keine dauerhaften Spiegel.
7. **Quellen kurzfristig als Redirect-Stub:** erst nach Review löschen, danach alle Links nachziehen und `npm run check:docs`.
8. **Diff-Review:** pro Zieldokument `git diff` prüfen; bei großen Merges eine Stichprobe der Quellen gegenlesen.
9. **Keine Löschung ohne Abnahme:** Archivierung (verschieben) statt Löschen, wenn Evidenz enthalten sein könnte.

## Dokumentanzahl

`npm run check:docs` gibt die Anzahl der Markdown-Dateien aus. Richtwert: projekt-eigene Dokumente (ohne gebündelte Fremdpakete und `docs/archive/`) unter 150 halten. Wird der Richtwert überschritten, prüfen, ob zusammengeführt oder archiviert werden kann. Ein neues Dokument braucht einen Eintrag im passenden Index und keinen DE/EN-Spiegel.
