<!-- doc-face: internal -->

# VS Code extension – limitations and future solutions

Status 2026-12-11, package version 0.1.0. This document describes what the
market-ready VS Code extension can and cannot claim today, and how each gap
is closed.

## What works today

`npm run package:vs` builds `vs-plugin/privacy-guardrail-vs-0.1.0.vsix`
(3200 files, 4.95 MB) containing the extension code (`dist-vs`), the bundled
MCP runtime (`mcp-dist`), the WASM engine (`wasm-src`), templates, license and
readme. The extension is not published and has not been installed on a clean
VS Code instance yet.

## Limitations

| Area | Today | Limitation | Future solution | Trigger |
| --- | --- | --- | --- | --- |
| Packaging | `node_modules` (3156 files, 1196 JS) is shipped raw; vsce warns | Large VSIX, slow activation risk | Bundle with esbuild and add `.vscodeignore`; ship one JS file plus WASM | Before Marketplace publish |
| Integration tests | No `@vscode/test-electron` run | Commands, activation and workspace scanning are untested in a real host | Electron test matrix: VS Code stable/insiders × macOS/Linux/Windows | Before pre-release |
| Install E2E | VSIX exists only | No proof it installs and runs on a clean machine | Install VSIX on clean VS Code, run a workspace scan, record the result | Before publish |
| Marketplace | No publisher account | Extension cannot be discovered or updated | Microsoft publisher account; pre-release channel first | Owner decision |
| NER | Bundled MCP engine is regex/company-rule only | No person or organization detection | Wire the Transformers.js NER provider into the MCP engine (A1), then the extension inherits it | NER-in-A1 work |
| Network/privacy | No in-host network audit | "No egress" is a design property, not measured in VS Code | Proxy or network capture during E2E; document VS Code telemetry settings | Before privacy claim |
| Workspace trust | Behavior in restricted mode unverified | Unknown behavior for untrusted workspaces | Use the VS Code workspace-trust API and test both modes | Before publish |
| Platforms | Only macOS verified | Windows/Linux behavior unknown | Platform matrix in CI | Before publish |
| Engine sharing | `package:vs` copies `crate/pkg-node` and `dist-mcp` at package time | Silent version drift between extension, MCP and VS Code variants | Pin versions in the readme/CHANGELOG and add a packaging drift check | Next packaging change |
| Updates/telemetry | No update path, no telemetry policy | Partners must reinstall manually | Marketplace auto-update once published; telemetry off by default with explicit docs | Publish decision |
| Signing/SBOM | No signed VSIX or SBOM artifact | Supply-chain evidence missing | Generate an SBOM and attach it to the release; Marketplace signing | Release gate |

## Notes

- The extension reuses the same engine as the browser extension and MCP server;
  a detection-quality statement must name the detector set (regex/company
  rules, no NER).
- Do not claim "works with every VS Code version": only the engine range in
  `package.json` is defined, not tested.
- Limitations of the MCP runtime (assistive, not a gate, metadata-only) also
  apply inside VS Code.
