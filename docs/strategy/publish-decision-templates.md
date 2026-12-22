<!-- doc-face: internal -->
# Publish-Entscheid-Vorlagen — MCP (npm) und VS Code (Marketplace)

Stand: 2026-12-22. **Vorlage für den Eigentümerentscheid, keine Entscheidung.**
Keine Veröffentlichung ist durch dieses Dokument freigegeben; alle 🧭-Felder
sind offene Fragen an den Eigentümer und werden hier nicht beantwortet.

## Kanal 1: MCP-Server (V2) — npm-Publish

### Voraussetzungen (Checkliste)

- [ ] **Naming-Freigabe** — Paketname `privacy-guardrail-mcp` bzw. Scope:
      🧭 offen (`mcp-server/package.json:2`; `docs/strategy/release-plans-mcp-vscode-gateway.md:158-163`).
- [ ] **Publisher-Account / Legal** — npm-Publisher und Token in
      Eigentümerhand: 🧭 offen (`docs/strategy/release-plans-mcp-vscode-gateway.md:24,160`).
- [ ] **Paketmetadaten** — `name`, `bin`, `files`, `engines`, `license` sind
      gesetzt (`mcp-server/package.json:2-25`); heute blockiert
      `"private": true` (`mcp-server/package.json:6`) einen Publish, und die
      Version `0.1.0` ist paketlokal (`:3`), ADR-0024-Punkt-5-Generator
      (`scripts/version.js`) außerhalb des W1-Scopes offen.
- [ ] **Versions-/Signier-Anforderungen** — der MCP-Tarball wird heute ohne
      Signatur ausgeliefert; CI-Sigstore signiert ZIP und SBOM, nicht den
      Tarball (`docs/release/verifying-artifacts.md:137-139`; `pgscan` ist
      nicht im Tarball, Übergabe separat in `docs/release/pgscan-handover.md`).
- [ ] **Release-Gates** — GA2 ist offen (Owner-E2E im echten Claude Code,
      `pgscan`-Signierung/Distributables, Codex-Hook):
      `docs/status/mcp-server-weiterentwicklung-maintenance.md:59`.
- [ ] **Claim-/Evidenz-Check** — Claim-Matrix, Evidenzledger, README/CHANGELOG
      und Exit-Kriterien je Release (`docs/strategy/release-plans-mcp-vscode-gateway.md:19-24,32-39`).

### Kurz Pro / Contra

- **Pro:** Paketmetadaten und Tarball-Weg (`npm pack`) sind vorbereitet
  (`mcp-server/package.json:2-25`; `mcp-server/README.md:13-25`).
- **Contra:** `"private": true` (`mcp-server/package.json:6`), Tarball ohne
  Signatur (`docs/release/verifying-artifacts.md:137-139`), GA2 offen
  (`docs/status/mcp-server-weiterentwicklung-maintenance.md:59`), Naming/
  Publisher/Preis sind Eigentümerentscheide.

### Offene 🧭-Felder

- 🧭 **Kanal-Wahl:** öffentlicher npm-Publish oder weiter Partner-Tarball?
- 🧭 **Name/Scope:** `privacy-guardrail-mcp` ohne Scope oder gescopter Name?
- 🧭 **Preis-/Lizenzmodell:** Apache-2.0 bleibt oder anderes Modell?
- 🧭 **Support-Zusage:** welcher Umfang, welche Reaktionszeit, wer antwortet?
- 🧭 **NER im ersten Release:** ja oder nein?
- 🧭 **Zertifizierungsstrategie:** gewünscht oder nicht?

## Kanal 2: VS Code Extension (V3) — Marketplace-Publish

### Voraussetzungen (Checkliste)

- [ ] **Naming-Freigabe** — `displayName` „Privacy Guardrail“, `name`
      `privacy-guardrail-vs`, Publisher-Platzhalter `privacy-guardrail-dev`
      (`vs-plugin/package.json:2-6`); finale Publisher-ID und Namensklärung:
      🧭 offen (`docs/status/vs-plugin-weiterentwicklung-maintenance.md:155-160`).
- [ ] **Publisher-Account / Legal** — Azure-DevOps-Organisation, PAT mit
      Marketplace-Berechtigung, `vsce login <publisher-id>`:
      `docs/status/vs-plugin-weiterentwicklung-maintenance.md:155-159`.
- [ ] **Versions-/Signier-Anforderungen** — Version `0.1.0` ist paketlokal
      (`vs-plugin/package.json:5`), ADR-0024 Schritt 5 (Generator) außerhalb
      W1-Scope; VSIX wird im Partnerkanal heute ohne Signatur verteilt
      (`docs/release/verifying-artifacts.md:137-139`), eigenes VSIX-Signieren
      nur auf Kundenanforderung
      (`docs/status/vs-plugin-weiterentwicklung-maintenance.md:63`).
- [ ] **Release-Gates** — vier Owner-E2E-Punkte vor GB2 offen
      (`docs/status/vs-plugin-weiterentwicklung-maintenance.md:57`);
      Exit-Kriterien (cleaner VS Code, echtes Repo, keine Netzaufrufe, Tests
      grün, Marketplace-Text claim-geprüft)
      (`docs/strategy/release-plans-mcp-vscode-gateway.md:60`).
- [ ] **Claim-/Evidenz-Check** — Claim-Matrix und Marketplace-Text claim-geprüft
      (`docs/strategy/release-plans-mcp-vscode-gateway.md:19-24`;
      `docs/status/vs-plugin-weiterentwicklung-maintenance.md:55`).

### Kurz Pro / Contra

- **Pro:** VSIX-Bauweg existiert (Stand 2026-12-10: `test:vs` 39/39, VSIX
  ~5 MB gebaut; `repository`-Feld und LICENSE vorbereitet)
  (`docs/status/vs-plugin-weiterentwicklung-maintenance.md:55,160`).
- **Contra:** Publisher-Konto/Naming offen
  (`docs/status/vs-plugin-weiterentwicklung-maintenance.md:155-160`),
  Owner-E2E-Punkte offen (`:57`), Marketplace-Review-Delays früh einplanen
  (`:45`), VSIX ohne Signatur im Partnerkanal
  (`docs/release/verifying-artifacts.md:137-139`).

### Offene 🧭-Felder

- 🧭 **Kanal-Wahl:** VS Code Marketplace, zusätzlich Open-VSX/Fork-Matrix
  (B3.2, `docs/status/vs-plugin-weiterentwicklung-maintenance.md:62`), oder
  weiter direkte VSIX-Verteilung?
- 🧭 **Publisher-ID / Name:** welche finale Publisher-ID und welcher Name nach
  Markenklärung?
- 🧭 **Preis-/Lizenzmodell:** Apache-2.0 bleibt oder anderes Modell?
- 🧭 **Support-Zusage:** welcher Umfang, welche Reaktionszeit, wer antwortet?
- 🧭 **Zertifizierungsstrategie:** gewünscht oder nicht?

## Regel

Diese Vorlage beantwortet keine Frage. Ein Publish gilt erst als entschieden,
wenn der Eigentümer die 🧭-Felder beantwortet und die Checkliste belegbar (mit
Befehl + Exit + Artefakt) abgehakt ist.
