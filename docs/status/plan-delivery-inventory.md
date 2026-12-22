<!-- doc-face: evidence -->
# Delivery Inventory — Privacy Guardrail Enterprise (measured 2026-12-22)

Gebaut-aber-nicht-ausgeliefert wird VOR neuen Feature-Wellen abgearbeitet (P5).
Messbasis: Commit `da3c688`; Upstream ist `b2b/main` (Remote `b2b`), nicht `origin`.

## Messung

```sh
node skills/plan-truth-pass/templates/delivery-inventory.mjs --repo .
# upstream: b2b/main (Fallback; @{u} auf dem Feature-Branch nicht konfiguriert)
# commits ahead of b2b/main: 3
#   da3c688 docs: adr 0011 integration addendum and w0.5 hygiene fixes
#   597fea6 feat: truth followup w0.2-w0.4 — skill hardening, ci guard wiring, audit verification and propagation
#   f649820 feat: capability-truth-pass skill v0.1.0 + Welle 0.1 Wahrheits-Reset
git log --oneline b2b/main..main | wc -l   # 3
```

## Inventur

| Gut | Gemessener Zustand | Evidenz | Ampel |
|---|---|---|---|
| 3 Commits vor `b2b/main` | `da3c688`, `597fea6`, `f649820` nicht gepusht | `git log --oneline b2b/main..main` (exit 0, 3 Zeilen); `delivery-inventory.mjs` exit 0 | 🔴 |
| Signier-Schlüssel | `PG_RULES_SIGNING_KEY`/`PG_RULES_PUBLIC_KEY` operativ offen; Verteilungswege bewiesen, Signierung nicht | `docs/management/master-weiterentwicklungsplan.md:25,176`; `docs/management/executive-summary.md:109` (Schritt 1) | 🔴 |
| Versionsangleich (ADR 0024 Schritt 5) | offen: Schritt 5 „Versionen generieren“ ohne „umgesetzt“; Schritt 6 dagegen „umgesetzt 2026-12-14“. Gemessene Drift: Root `0.7.0`, MCP-Paket `0.1.0` vs. Handshake `0.6.0`, VS `0.1.0`, Gateway `0.1.0-spike` vs. Chart `0.1.0`/`appVersion 0.6.0`, console-web `0.0.0` | `docs/adr/0024-shared-core-packaging.md:113-114`; `package.json`; `mcp-server/package.json`; `mcp-server/src/server.ts:34`; `vs-plugin/package.json`; `gateway-service/src/server.ts:50`; `gateway-service/helm/Chart.yaml:5-6`; `console-web/package.json` | 🟡 |
| pgscan-Handover | Binärverteilung offen: Signierung/Plattform-Pakete für `pgscan` sind offene Voraussetzung für GA2 | `docs/adr/0024-shared-core-packaging.md:90,146`; `docs/status/mcp-server-weiterentwicklung-maintenance.md:59` (GA2 offen) | 🟡 |
| Publish-Entscheide | Owner-Entscheidungen offen: npm-Publisher, VS-Marketplace-Publisher, Preis-/Lizenzmodell, Zertifizierungsstrategie; Marketplace-Publisher-Konto/Naming offen; MCP GA2 offen | `docs/strategy/release-plans-mcp-vscode-gateway.md:24,158-163`; `docs/status/vs-plugin-weiterentwicklung-maintenance.md:55,155-159`; `docs/status/mcp-server-weiterentwicklung-maintenance.md:59` | 🔴 |
| Vorstandsskill 1.0.0 | Partnerpaket gebaut und geprüft, aber **keine Übergabe erfolgt** (wartet auf Partnerliste/NDA-Freigabe) | `docs/management/vorstandsskill-partner-freigaben.md:15,24` | 🟡 |
| capability-truth-pass 0.1.0 | im Repo (Skill + CI-Guard), nicht extern ausgeliefert | `skills/capability-truth-pass/SKILL.md`, `scripts/checks/check-capability-claims.js` | 🟡 |

## Ampel und Empfehlung

**Ampel: 🔴 Distribution-Vollzug hat Vorrang vor den nächsten Feature-Wellen.**

- **🔧 Zuerst (jeweils ≤ Feeder-Budget 3.6 PW):** Signier-Schlüssel
  konfigurieren und manuellen Rauchtest fahren (Schritt 1 der Exec-Summary);
  ADR-0024-Schritt-5-Versionsgenerator umsetzen und die gemessene Versionsdrift
  schließen; `pgscan`-Signierung/Distributables als GA2-Voraussetzung klären;
  die 3 Commits nach `b2b/main` pushen (Push ist Owner-/CI-Schritt, kein neuer
  Feature-Bau).
- **🧭 Owner-Entscheid offen:** npm-Publisher, VS-Marketplace-Publisher-Account
  und Namensklärung, Preis-/Lizenzmodell, Zertifizierungsstrategie
  (`docs/strategy/release-plans-mcp-vscode-gateway.md:158-163`). Die Inventur
  beantwortet diese Fragen nicht.
- **Regel P5:** keine neue Feature-Welle, solange die 🔴-Zeilen nicht geschlossen
  sind; Ausnahme nur als ausdrücklicher Owner-Entscheid.
