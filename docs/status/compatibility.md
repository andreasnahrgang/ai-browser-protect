<!-- doc-face: external -->

# Kompatibilitätsmatrix

Generated from `compatibility/manifest.json` by
`node scripts/check-compatibility.mjs --write`. Do not edit by hand.

| Variante | Version | Status | Kanäle | Evidenz |
| --- | --- | --- | --- | --- |
| Browser extension | 0.7.0 | public-beta | chrome-web-store, managed-policy | npm run test:e2e:harness<br>npm test |
| MCP server | 0.1.0 | pre-release | partner-tarball | npm run test:mcp<br>node scripts/mcp-tarball-e2e.mjs |
| VS Code extension | 0.1.0 | pre-release | vsix | npm run package:vs |
| AI gateway plugin | 0.1.0-spike | spike | container, helm | npm run test:gateway<br>npm run conformance:gateway<br>npm run bench:gateway-ner<br>npm run test:litellm<br>go run ./verify <plugin.so> |

Evidenz verlinkt Tests oder Artefakte je Eintrag. Sie belegt nicht, dass jede
gelistete Version jeden Lauf wiederholt hat.

- MCP server: package 0.1.0, handshake 0.7.0, family 0.7.0 – Versionsstrategie nach ADR 0024 (Shared-Core-Paketierung, angenommen 2026-12-14): ein Release-Train, eine Quelle pro Konzept; Angleichung der Literale folgt mit Migrationsschritt 5

## Core und Company Secrets

- Core-Engine (`crate/`): 0.1.0, unterstützter Bereich >=0.1.0 <0.2.0
- Company-Secrets-Bundle-Schema: v2, Core-Bereich >=0.1.0 <0.2.0
- Support-Fenster: N and N-1; Deprecation at least 2 minor releases or 90 days

## Externe Plattformen

| Plattform | Minimum | Getestete Versionen | Evidenz |
| --- | --- | --- | --- |
| chrome | 111 | – | npm run test:e2e:harness |
| vscode | 1.102.0 | – | npm run package:vs |
| litellm | – | 1.112.4, 1.113.0, 1.113.2 | npm run test:litellm<br>manual matrix |
| bifrost | – | 1b9b36db030e7370cf0964d67373746f4c9c95d2 | go run ./verify <plugin.so><br>host E2E notes |
