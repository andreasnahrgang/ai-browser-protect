<!-- doc-face: internal -->

# Upgrade-Test-Matrix (K7)

Stand: 2026-12-13. Zeigt je Variante, welcher Upgrade-/Rollback-Pfad automatisiert belegt ist und wo noch Lücken bestehen. Keine Aussage ohne Evidenz.

| Variante | Upgrade-Weg | Automatisierte Evidenz | Lücke |
| --- | --- | --- | --- |
| V1 Browser-Extension | Chrome Web Store bzw. Enterprise-Policy (`update_url`, Force-Install); Rollback per Versions-Pin | Playwright-Harness lädt die unpacked Extension aus `dist/` und friert die Detektionsausgabe ein (`npm run test:e2e:harness`) | Kein Upgrade E2E auf einer installierten Version; der Policy-Pin-Rollback ist dokumentiert, nicht getestet |
| V2 MCP-Server | Signiertes Tarball über Partner, Reinstall über die bestehende Installation | `scripts/mcp-tarball-e2e.mjs` installiert das Tarball, prüft Handshake/Tools/`scan_text`, installiert es erneut darüber und prüft dieselben Punkte; danach Hook-Deny und Installer | Nur N→N (gleiche Version). N→N+1 und N→N−1 brauchen zwei veröffentlichte Tarballs |
| V3 VS-Code-Extension | VSIX-Installation bzw. Marketplace (Publisher offen) | VSIX einmal erfolgreich in VS Code installiert (`code --install-extension …`); `npm run package:vs` | Kein automatisiertes Upgrade-/Rollback-Script, keine Prüfung auf frischem VS Code |
| V4 AI-Gateway-Plugin | Container/Helm mit Image-Digest-Pinning, Helm-Revision; Bifrost-Shim je Bifrost-Version | Gateway- und Konformitäts-Tests, LiteLLM-E2E, Bifrost-Verifier und Host-E2E | Kein automatisiertes `helm upgrade`/`rollback` E2E; Bifrost-Shim-Rebuild ist manuell |
| Company Secrets | Signierte Bundles (Schema v2) über NMH, Policy-Datei oder Policy-Compiler; Rollback auf Last-Known-Good; Kill-Switch | 10 Suiten/124 Tests für Schema, Bundle, SIEM, Policy, Sync, Packs; Rollback- und Kill-Switch-Tests; Rollback-Admin-Pfad (Router 17/17) | Bundle-Kompatibilität über zwei Core-Versionen hinweg nicht getestet |
| Audit-Log | Schema-/Key-Migration | Test: Legacy-Rohkey wird beim Laden in den OS-Keystore umgewrappt; Verifier nutzt denselben Loader | Keine Migration über eine echte ältere Installation |
| Einstellungen/Vault | 0.5.0-Migration ist als unreleased geführt | – | Nicht verifiziert |

## Regeln

- Ein Eintrag „automatisiert" heißt: ein Kommando im Repo prüft den Pfad. Ein dokumentierter manueller Pfad ist keine Evidenz.
- Vor einem Upgrade-Claim muss die Tabelle einen Lauf für die konkrete Versionskombination enthalten.
- Rollback-Runbooks: `docs/release/rollout-rings-and-rollback-runbooks.md`.
