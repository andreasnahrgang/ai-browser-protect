<!-- doc-face: internal -->

# VS Code extension – Einschränkungen und künftige Lösungen

Stand 2026-12-20, Paketversion 0.1.0. Dieses Dokument beschreibt, was die
VS Code-Extension heute behaupten kann und was nicht, und wie jede Lücke
geschlossen wird.

## Was heute funktioniert

`npm run package:vs` baut `vs-plugin/privacy-guardrail-vs-0.1.0.vsix`
(3249 Dateien, 5,02 MB) mit dem Extension-Code (`dist-vs`), der gebündelten
MCP-Runtime (`mcp-dist`), der WASM-Engine (`wasm-src`), Templates, Lizenz
(`LICENSE`), `NOTICE` und Readme. Die Extension ist nicht veröffentlicht. Am
20. Dezember 2026 wurde die VSIX auf der Eigentümer-Maschine (VS Code 1.141.1)
installiert und gestartet. Ein automatisierter Extension-Host-E2E
(`vs-plugin/scripts/e2e-runner.cjs`, echter VS-Code-Prozess über
`--extensionTestsPath`) bestätigt Diagnostics (nur Metadaten),
Quick-Fix-Platzhalter, Modus `block` (Error-Severity), Workspace-Scan und
negative Kontrolle — alle grün.
Install-E2E auf fremden, sauberen Maschinen bleibt dem Partnertest vorbehalten.

## Einschränkungen

| Bereich | Heute | Einschränkung | Künftige Lösung | Auslöser |
| --- | --- | --- | --- | --- |
| Packaging | `node_modules` (3156 Dateien, 1196 JS) wird roh ausgeliefert; vsce warnt | Großes VSIX, Risiko langsamer Aktivierung | Mit esbuild bündeln und `.vscodeignore` ergänzen; eine JS-Datei plus WASM ausliefern | Vor Marketplace-Veröffentlichung |
| Integrationstests | Extension-Host-E2E (`vs-plugin/scripts/e2e-runner.cjs`) lief am 2026-12-20 in VS Code 1.141.1/macOS; kein `@vscode/test-electron`, Paste-Flow nicht im E2E | Nur eine Version/Plattform, kein CI-Wrapper | Electron-Testmatrix: VS Code stable/insiders × macOS/Linux/Windows | Vor Pre-Release |
| Install-E2E | Am 2026-12-20 auf der Eigentümer-Maschine installiert und gestartet (VS Code 1.141.1, `code --install-extension`); Host-E2E am 2026-12-20 grün | Fremde, saubere Maschine noch nicht geprüft | VSIX auf Partnertest-Maschinen installieren, Workspace-Scan ausführen, Ergebnis aufzeichnen | Vor Veröffentlichung |
| Marketplace | Kein Publisher-Konto | Extension kann nicht gefunden oder aktualisiert werden | Microsoft-Publisher-Konto; zuerst Pre-Release-Kanal | Eigentümerentscheidung |
| NER | Gebündelte MCP-Engine ist nur Regex/Company-Rules | Keine Personen- oder Organisationserkennung | Den Transformers.js-NER-Provider in die MCP-Engine verdrahten (A1), dann erbt die Extension ihn | NER-in-A1-Arbeit |
| Netzwerk/Datenschutz | Kein In-Host-Netzwerk-Audit | „Kein Egress“ ist eine Design-Eigenschaft, in VS Code nicht gemessen | Proxy oder Netzwerk-Capture während E2E; VS Code-Telemetrie-Einstellungen dokumentieren | Vor Datenschutz-Aussage |
| Workspace Trust | Verhalten im Restricted Mode unverifiziert | Unbekanntes Verhalten für nicht vertrauenswürdige Workspaces | VS Code Workspace-Trust-API nutzen und beide Modi testen | Vor Veröffentlichung |
| Plattformen | Nur macOS verifiziert | Windows-/Linux-Verhalten unbekannt | Plattformmatrix in CI | Vor Veröffentlichung |
| Engine-Sharing | `package:vs` kopiert `crate/pkg-node` und `dist-mcp` zur Paketzeit | Stille Versionsdrift zwischen Extension, MCP und VS Code-Varianten | Versionen im Readme/CHANGELOG pinnen und einen Packaging-Drift-Check ergänzen | Nächste Packaging-Änderung |
| Updates/Telemetrie | Kein Update-Pfad, keine Telemetrie-Policy | Partner müssen manuell neu installieren | Marketplace-Auto-Update nach Veröffentlichung; Telemetrie standardmäßig aus mit expliziter Doku | Veröffentlichungsentscheidung |
| Signing/SBOM | Kein signiertes VSIX oder SBOM-Artefakt | Supply-Chain-Evidenz fehlt | SBOM erzeugen und an das Release hängen; Marketplace-Signierung | Release-Gate |

## Hinweise

- Die Extension nutzt dieselbe Engine wie die Browser-Extension und der MCP-Server;
  eine Aussage zur Detektionsqualität muss das Detektor-Set nennen (Regex/Company-
  Rules, kein NER).
- Nicht behaupten „funktioniert mit jeder VS Code-Version“: Nur der Engine-Bereich in
  `package.json` ist definiert, nicht getestet.
- Die Einschränkungen der MCP-Runtime (assistiv, kein Gate, metadata-only) gelten
  auch innerhalb von VS Code.
