<!-- doc-face: evidence -->
# Nachweisindex – KRITIS-/NIS2-/CRA-Paket

Stand: 2026-12-31. Pfade sind relativ zum Repository-Root.

| Bereich | Nachweis / Quelle | Belegt |
| --- | --- | --- |
| Produktumfang/Architektur | `docs/ARCHITECTURE.md`, `README.md` | Komponenten, MV3, Offscreen/WASM, Native Host, Speicher, Grenzen |
| Bedrohungsmodell | `docs/security/threat-model-v2.md` | Assets, Trust Boundaries, STRIDE-/Missbrauchsszenarien (Entwurf für Review) |
| Datenschutz/DPIA | `docs/security/dpia-draft.md`, `docs/security/data-inventory.json`, `docs/security/betriebsrat-briefing.md` | Datenkategorien, Verarbeitung, DPIA-/Mitbestimmungsgrundlage |
| Datenschutzerklärung/Nutzungsbedingungen | `PRIVACY.md`, `TERMS.md`, `IMPRESSUM.md`, `SUPPORT.md`, Live-Website DE/EN | Öffentliche Zusagen, Anbieter, Limited-Use-Wortlaut |
| Berechtigungen | `docs/release/chrome-permissions.md`, `manifest.enterprise.json`, `src/background/custom-sites.ts` | Least Privilege, Host-Origins, Custom-Host-Freigabe |
| Verschlüsselung | `docs/security/vault-encryption.md`, `src/shared/crypto/vault-crypto.ts`, `tests/shared/vault-crypto.test.ts` | AES-256-GCM, PBKDF2, IV/Salt, OS-Keystore-Pfad |
| Audit/SIEM | `docs/security/audit-log.md`, `docs/security/siem-pilot.md`, `docs/adr/0007-audit-telemetry.md`, `docs/adr/0021-siem-mtls.md` | Hashkette, HMAC, Anker, Retention, opt-in SIEM/mTLS |
| Schlüssel/Signierung | `docs/release/signing-key-custody.md`, `docs/release/verifying-artifacts.md`, `native-messaging-host/trusted-keys/README.md` | Ed25519-Rules/Policy-Schlüssel, Trennung, Key IDs, Sigstore/Cosign |
| Native Host/Microsoft | `docs/release/company-secrets-deployment.md`, `docs/security/enterprise-deployment-and-abuse-prevention.md`, `docs/release/Microsoft-KRITIS-rollout-findings.md` | Installation, Intune/MSI, Registry, Rollout-Empfehlungen |
| SBOM (Mensch) | `docs/release/sbom.md`, `scripts/generate-sbom-report.js`, `.github/workflows/sbom-report.yml` | Regelmäßige, Git-versionierte Komponentenliste; wöchentliche und Event-getriggerte Aktualisierung |
| SBOM (Maschine) | `scripts/generate-sbom.js`, `.github/workflows/ci.yml` Artifact `ai-browser-protect-sbom`, `docs/release/verifying-artifacts.md` | CycloneDX per Syft, SHA-256, Cosign-Signatur, Download/Prüfung |
| Tests/CI | `package.json` Skripte (`validate:ci`, `test`, `test:rust`, `test:e2e:harness`, `check:*`), `.github/workflows/ci.yml`, `docs/security/sast-dast.md` | Jest/Go/Rust/Playwright, Semgrep SAST, Release-Packaging-Gates |
| Release-Artefakt/Manifest | `scripts/package-release.js`, `scripts/build-manifest.js`, `scripts/extension-id.js`, `tests/scripts/release-packaging.test.js` | Dirty-Tree-Guard, Keyless-Release-ZIP, Key-Gate, Extension-ID-Prüfung |
| Website | `website/public/`, `scripts/check-site-claims.js` | DE/EN-Seiten, 3 Apps/4 Host-Origins, positive Apache-2.0-Upstream-Attribution, interne Links |
| Website-Live-Nachweis | `https://ai-browser-protect.com/` DE/EN-Seiten und Assets | 2026-12-30/31 geprüft: 15 Dateien HTTP 200, 0 defekte interne Links, keine Altformulierungen |
| CWS/Listing | `docs/release/chrome-web-store-submission/FINAL-PUBLICATION-REVIEW-DE.md`, `CWS-REGISTRATION-1TO1.md`, `FINAL-PRE-SUBMISSION-REVIEW.md` | Einreichungsfelder, Datenschutz-/Berechtigungsnachweise, offene Betreiber-Gates |
| Releases/Prüfsummen | `release/STORE_UPLOAD_ONLY/README.txt` (lokal), `release/STORE_UPLOAD_ONLY/AI-BROWSER-PROTECT-0.7.0-STORE-UPLOAD.zip` SHA-256 `939944cf…` | Keyless-Store-Upload-Artefakt; Checksumme vor Upload geprüft |

## Reproduzierbare Prüfkommandos

```bash
npm ci
npm run sbom:report:check       # docs/release/sbom.md aktuell?
npm run check:docs              # Dokumenten-, Claim-, Link- und SBOM-Prüfungen
npm run check:permissions
npm run check:extension-id
npm run check:privacy-boundary
npm run version:check
npm run check:keys
npm run validate:ci             # lokaler CI-Einstieg (langlaufend)
cd native-messaging-host && go test ./...
```

Hinweis: Das KRITIS-Paket ersetzt keine externe Prüfung. Ein Nachweis ist nur so gut wie
der aktuelle Commit, das konkrete Release-Artefakt und die beim Kunden eingesetzte
Konfiguration.
