<!-- doc-face: internal -->

# Update-Kanäle und Rollout je Variante (K2)

Stand: 2026-12-13. Versionen und Kanäle je Variante stehen maschinenlesbar in
`compatibility/manifest.json`; die generierte Matrix ist `docs/status/compatibility.md`.

## Grundsätze

- **Ein Kern, vier Hüllen.** Die Core-Semver (Engine, Regel-/Policy-Schema, Audit,
  Entity-Typen) ist die einzige Detektionsquelle. V1–V4 haben eigene Versionen und
  deklarieren einen Core-Bereich.
- **Company Secrets sind eine getrennte Datenebene.** Firmenregeln werden nie in ein
  Produktartefakt eingebettet, sondern separat signiert und verteilt.
- **Jedes Update ist nachvollziehbar:** Signatur, SHA-256, SBOM und Changelog; Anti-Downgrade
  über einen Rollback-Zähler.
- **Ringe statt Big Bang:** Dev → Intern → Design-Partner → Allgemein. Software- und
  Regel-Kill-Switch sind getrennt.

## V1 – Browser-Extension

| Kanal | Verwendung |
| --- | --- |
| Chrome Web Store | Öffentliche Beta, automatische Updates |
| Enterprise Force-Install | `ExtensionSettings` mit `force_installed` + `update_url`, Produkt-Policy `3rdparty.extensions.<id>` |
| Offline/Intune/MSI | Firmen-Deployment über die dokumentierten Vorlagen |

- **Ringe:** getrennte Policy-Gruppen im MDM, nicht mehrere Extension-IDs.
- **Rollback:** Chrome-Policy auf die vorherige Version pinnen, Kill-Switch über Managed Policy.
- **Prüfen:** `chrome://policy` und die Extension-Version in der Verwaltung.

## V2 – MCP-Server und Claude-Hook

- **Kanal:** signiertes Tarball über Partner, **keine npm-Registry** (Eigentümerentscheidung).
  Updates sind manuell: neue Tarball-Version installieren, Changelog lesen, SHA-256 prüfen.
- **Installation:** `npm install -g privacy-guardrail-mcp-<version>.tgz`; Hook nur per Consent-Installer.
- **Rollback:** vorherige Tarball-Version installieren; Konfiguration bleibt unverändert.
- **Enterprise:** zentrale MCP-Client-Config, `PG_MCP_POLICY`, read-only Settings.

## V3 – VS Code Extension

- **Kanal heute:** VSIX-Datei (`vs-plugin/privacy-guardrail-vs-<version>.vsix`) für Kunden- und
  Partnertests; Anleitung in `docs/release/vscode-plugin-partner-test-guide.md`.
- **Später:** Marketplace – Publisher-Account ist eine Eigentümeraufgabe.
- **Enterprise:** VSIX über MDM/Intune, Extension-Allowlist, Workspace Trust.
- **Rollback:** vorherige VSIX installieren; Einstellungen bleiben erhalten.

## V4 – AI Gateway Plugin

- **Gateway-Dienst:** Container/Helm. Images werden per **Digest** gepinnt; Rollback über die
  vorherige Helm-Revision. Values steuern Limits, Audit-Datei, Vault und NER.
- **LiteLLM:** YAML wird aus der PGE-Policy erzeugt (`policy-compiler`), nie doppelt gepflegt;
  Analyzer-/Anonymizer-URLs zeigen auf den Gateway-Dienst.
- **Bifrost:** Go-Shim je Bifrost-Version und Architektur (N/N−1), HTTP-/Presidio-Adapter als
  Fallback für nicht unterstützte Versionen.
- **Rollback:** `helm rollback`, vorheriges `.so`, vorherige Policy-Version.
- **Kill-Switch:** Circuit Breaker/Degraded Mode, dazu `killSwitch` aus der Managed Policy.

## Company Secrets (getrennte Datenebene)

- **Transporte:** Native Messaging (V1–V3), Policy-Datei (V1/V2), Policy-Compiler (V4) –
  ein Bundle-Format, mehrere Wege.
- **Lebenszyklus:** Entwurf → Vier-Augen → Signatur → Canary-Tenant → Rollout → Rollback →
  Kill-Switch.
- **Schlüssel:** pro Kunde, KMS/HSM, Rotationsüberlappung, Revocation. Release-Schlüssel und
  Kundenschlüssel sind strikt getrennt.

## Kompatibilität und Support

- Support-Fenster N/N−1 je Variante; Deprecation mindestens zwei Minor-Releases oder 90 Tage.
- Upgrade-Tests N→N+1 und N→N−1 mit vorherigem Bundle sind Teil von K7.
- Kundenaussagen nur mit Eintrag in der Kompatibilitätsmatrix.

## Belegt / nicht belegt

- **Belegt:** V1 Public Beta; V2 Tarball-E2E; V3 VSIX gebaut und lokal installiert; V4 Gateway
  und Bifrost-Plugin im echten Host (Fail-closed verifiziert).
- **Nicht belegt:** Marketplace-Veröffentlichung, Multi-OS-Tests, echte Ring-Rollouts,
  automatisches Rollback. Keine Zertifizierungsaussage.

## C3 Entscheidungsvorlage: Marketplace und npm-Scope

- **npm:** entschieden – keine Registry-Veröffentlichung; V2 wird als signiertes Tarball über Partner verteilt (manuelle Updates).
- **VS Code Marketplace:** Der Publisher-Account ist eine Eigentümerentscheidung. Empfehlung: eigenen Publisher (`privacy-guardrail-dev`) anlegen und das VSIX nach dem V3-Gate veröffentlichen; Alternative bleibt die direkte VSIX-Verteilung über Partner/MDM.
- Bis zur Entscheidung: keine Marketplace-Aussage in Claims (siehe V3-Claim-Matrix).
