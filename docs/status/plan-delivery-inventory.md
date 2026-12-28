<!-- doc-face: evidence -->
# Delivery Inventory — Privacy Guardrail Enterprise (measured 2026-12-22)

Gebaut-aber-nicht-ausgeliefert wird VOR neuen Feature-Wellen abgearbeitet (P5).
Messbasis: Commit `5b1a9e8` (Basis W1); Upstream ist `b2b/main` (Remote `b2b`), nicht `origin`.

## Messung

```sh
node skills/plan-truth-pass/templates/delivery-inventory.mjs --repo .
# upstream: b2b/main (Fallback; @{u} auf dem Feature-Branch nicht konfiguriert)
# commits ahead of b2b/main: 6   (Branch feat/w1-distribution; main = b2b/main = 5b1a9e8)
git log --oneline b2b/main..main | wc -l                  # 0 (Basis 5b1a9e8: b2b/main = main)
git log --oneline b2b/main..feat/w1-distribution | wc -l # 6 (W1-Commits, nicht gepusht)
```

## Inventur

| Gut | Gemessener Zustand | Evidenz | Ampel |
|---|---|---|---|
| 6 Commits auf `feat/w1-distribution` vor `b2b/main` (Basis `5b1a9e8`) | `main` = `b2b/main` = `5b1a9e8` (0 auf `main`); die 6 W1-Commits auf `feat/w1-distribution` sind nicht gepusht | `git log --oneline b2b/main..main` (exit 0, 0 Zeilen); `git log --oneline b2b/main..feat/w1-distribution` (exit 0, 6 Zeilen); `delivery-inventory.mjs` exit 0 | 🔴 |
| Signier-Schlüssel | Erledigt: Ed25519-Schlüsselpaar erzeugt (Key-ID `6d3a6b9cef96244a4b8abd812727aefb`, privater Schlüssel gitignored unter `release/`), Custody-Doku + Signier-/Verify-Beweis (exit 0); CI-Secret/Trust-Root-Eintrag 🧭 Owner-Schritt | `docs/release/signing-key-custody.md:15-23,45-79`; `.github/workflows/build-company-secrets.yml:135-137`; `.gitignore:102` | 🟡 |
| Versionsangleich (ADR 0024 Schritt 5) | Generator umgesetzt: `node scripts/version.js --check` liest Root `0.7.0`, `manifest.json`/Lockfile `0.7.0`, MCP-Handshake `0.7.0` (Familienregel), paketlokale MCP/VS/console-web-Versionen (`0.1.0`/`0.1.0`/`0.0.0`) und Gateway/Chart; restliche Drift bleibt owner-documented: Gateway `0.1.0-spike` vs. Chart `appVersion 0.6.0` und Chart `version 0.1.0` (ADR 0024 Addendum; nicht forciert) | `docs/adr/0024-shared-core-packaging.md:113,158-182`; `scripts/version.js`; `package.json` (`version:check`); `scripts/validate.js:72`; `mcp-server/src/server.ts:34`; `gateway-service/src/server.ts:51`; `gateway-service/helm/Chart.yaml:5-6`; `console-web/package.json:3` | 🟡 |
| pgscan-Handover | Paket-Doku + Build-Rezept + Prüfsumme bereit; physische Übergabe 🧭 Eigentümerentscheid | `docs/release/pgscan-handover.md:27-64,81-111`; `docs/adr/0024-shared-core-packaging.md:90,146`; `docs/status/mcp-server-weiterentwicklung-maintenance.md:59` (GA2) | 🟡 |
| Publish-Entscheide | Entscheid-Vorlagen bereit, Entscheidung 🧭 offen: npm-Publisher, VS-Marketplace-Publisher-Account/Naming, Preis-/Lizenzmodell, Support-Zusage, Zertifizierungsstrategie; MCP GA2 offen | `docs/strategy/publish-decision-templates.md:1-6,12-47,49-101`; `docs/strategy/release-plans-mcp-vscode-gateway.md:24,158-163`; `docs/status/vs-plugin-weiterentwicklung-maintenance.md:55,155-159`; `docs/status/mcp-server-weiterentwicklung-maintenance.md:59` | 🔴 |
| Vorstandsskill 1.0.0 | Partnerpaket gebaut und geprüft, aber **keine Übergabe erfolgt** (wartet auf Partnerliste/NDA-Freigabe) | `docs/management/vorstandsskill-partner-freigaben.md:15,24` | 🟡 |
| capability-truth-pass 0.1.0 | im Repo (Skill + CI-Guard), nicht extern ausgeliefert | `skills/capability-truth-pass/SKILL.md`, `scripts/checks/check-capability-claims.js` | 🟡 |

## Ampel und Empfehlung

**Ampel: 🔴 Distribution-Vollzug hat Vorrang vor den nächsten Feature-Wellen.**

- **🔧 Zuerst (jeweils ≤ Feeder-Budget 3.6 PW):** Signier-Schlüsselpaar,
  Custody-Doku und Signier-/Verify-Rauchtest eines Testartefakts erbracht
  (`docs/release/signing-key-custody.md`); Browserpaket-Rauchtest (Schritt 1)
  bleibt offen; CI-Secret/Trust-Root-Eintrag bleibt 🧭 Owner-Schritt.
  ADR-0024-Schritt-5-Versionsgenerator umsetzen und die gemessene
  Versionsdrift schließen (Generator umgesetzt; Restdrift Gateway/Chart bleibt
  owner-documented); `pgscan`-Signierung/Distributables als
  GA2-Voraussetzung klären; die 6 Commits auf `feat/w1-distribution` nach
  `b2b/main` pushen (Push ist Owner-/CI-Schritt, kein neuer Feature-Bau).
- **🧭 Owner-Entscheid offen:** npm-Publisher, VS-Marketplace-Publisher-Account
  und Namensklärung, Preis-/Lizenzmodell, Zertifizierungsstrategie
  (`docs/strategy/release-plans-mcp-vscode-gateway.md:158-163`). Vorlagen dafür:
  `docs/strategy/publish-decision-templates.md`. Die Inventur beantwortet diese
  Fragen nicht.
- **Regel P5:** keine neue Feature-Welle, solange die 🔴-Zeilen nicht geschlossen
  sind; Ausnahme nur als ausdrücklicher Owner-Entscheid.
