<!-- doc-face: internal -->

# Rollout-Ringe und Rollback-Runbooks (K4)

Stand: 2026-12-13. Gilt für die vier Varianten (V1 Browser-Extension, V2 MCP-Server,
V3 VS Code, V4 AI-Gateway-Plugin) und für Company Secrets als getrennte Datenebene.
Schwellen und Rollen in diesem Dokument sind **Vorschläge**, bis der Eigentümer sie
bestätigt.

## 1. Ringmodell

| Ring | Wer | Eintrittskriterium | Beobachtung | Austritt |
| --- | --- | --- | --- | --- |
| R0 Dev | Entwicklung | Build grün, Tests grün | – | Artefakt signiert und versioniert |
| R1 Intern | Team, eigene Geräte/Tenants | Konformitäts-Goldens grün, SBOM/SHA-256 erzeugt | 3 Werktage | Keine Blocker, ein Rollback geübt |
| R2 Design-Partner | 1–3 Partner | Upgrade-Test N→N+1 und N→N−1 mit vorherigem Bundle bestanden | 5–10 Werktage | Keine P0/P1-Funde, Partnerfreigabe |
| R3 Allgemein | Alle Kunden | Freigabe durch Release-Owner, Claim-Matrix aktuell | fortlaufend | Rollback bei Trigger (Abschnitt 3) |

Regeln:

- Jede Variante durchläuft die Ringe **eigenständig**; ein V4-Rollout erlaubt keinen
  V1-Rollout.
- Company Secrets sind kein Produktartefakt und haben eigene Ringe (Canary-Tenant →
  Pilotgruppe → alle). Ein Software-Rollback rollt Regeln nicht automatisch zurück.
- Ein Ring wird nie übersprungen, außer R0/R1 bei reinen Doku-Änderungen.

## 2. Getrennte Kill-Switches

| Schalter | Wirkung | Ort | Wiederanlauf |
| --- | --- | --- | --- |
| Software-Kill | Deaktiviert die Auslieferung/das Update einer Variante | Chrome-Policy, MDM, Helm/Container, Partner | Neue Version oder Policy-Änderung |
| Regeln-Kill | Stoppt Company-Secrets-Sync und SIEM-Forwarding, Regeln bleiben geladen oder werden entfernt | `managed-policy.json` (`killSwitch`, `applyKillSwitchLock`) | Neues signiertes Bundle oder Policy-Änderung |
| Extension-Disable | Extension komplett aus | Chrome-Policy `installation_mode: blocked` | Policy ändern |
| Gateway-Degraded | HTTP 503 statt Weiterleitung | Circuit Breaker im Dienst | Automatisch nach Cooldown |

Der Regeln-Kill ist im Code belegt (`src/shared/managed-policy.ts`,
`src/background/company-secrets-lifecycle.ts`); der Software-Kill ist Kanal-Policy,
kein Produktcode.

## 3. Rollback-Trigger (Vorschlags-Schwellen)

- Fehlerrate > 1 % über 15 Minuten oder Crash-Loop eines Dienstes.
- Gateway-p95 > 250 ms (Alarm-Schwelle; 300 ms ist das Gate).
- Konformitäts-Goldens weichen ab oder ein Regex-Fund verschwindet.
- Sicherheitsvorfall, PII in Logs, unerwarteter Netzwerk-Egress.
- Partner meldet Blocker in R2.
- Regeln: unerwartete Blockierungen, Audit-Lücke, Signaturfehler.

## 4. Runbooks je Kanal

### V1 Browser-Extension
Deployment: Chrome Web Store (gestaffelter Rollout in Prozent) oder Enterprise
Force-Install mit `update_url` und Produkt-Policy `3rdparty.extensions.<id>`.

- **Kill:** Policy `installation_mode: blocked` (oder `removed`) ausrollen; auf Geräten
  `chrome://policy` verifizieren.
- **Rollback:** Internen Update-Manifest-Endpunkt auf die vorherige CRX-Version zeigen
  lassen (oder Store-Rollout-Prozentsatz zurücknehmen) und Update erzwingen. Eine
  exakte Versions-Pin-Funktion der Chrome-Policy ist **zu verifizieren**, bevor das
  Runbook sie verspricht.
- **Regeln:** Kill-Switch in der Managed Policy; LKG-Cache bleibt erhalten.

### V2 MCP-Server (Tarball über Partner, keine Registry)
- **Kill:** Partner-Spiegel auf die vorherige Version zeigen lassen; Deinstallation per
  `npm uninstall -g privacy-guardrail-mcp`.
- **Rollback:** Vorheriges Tarball installieren (`npm install -g <altes.tgz>`), SHA-256
  gegen das Release-Manifest prüfen.
- **Regeln:** `PG_MCP_POLICY` auf die letzte freigegebene Policy zurückstellen.

### V3 VS Code
- **Kill:** Extension deaktivieren (`code --disable-extension privacy-guardrail-dev.privacy-guardrail-vs`)
  oder per MDM aus der Allowlist nehmen.
- **Rollback:** `code --install-extension <vorherige>.vsix --force`, danach Reload.
- **Marketplace:** Publisher-Account ist Eigentümeraufgabe; vor einer Marketplace-Aussage
  muss ein Rollback über den Marketplace verifiziert sein.

### V4 AI-Gateway-Plugin
- **Kill:** Deployment skalieren auf 0 oder Traffic am Ingress sperren; Circuit Breaker
  liefert dann 503 (`degraded`).
- **Rollback:** `helm rollback <release> <revision>` oder `kubectl rollout undo
  deployment/<name>`; Image per Digest gepinnt.
- **Bifrost-Plugin:** Shim ist an Bifrost-Version, Go-Toolchain, OS und Arch gebunden –
  bei einem Bifrost-Upgrade Plugin neu bauen, extern verifizieren und erst dann
  ausrollen; sonst `plugin.Open`-Fehler. Bei Dienstausfall greift der
  `LLMPluginShortCircuit` (HTTP 503, kein Upstream-Call) – im echten Host verifiziert.
- **LiteLLM:** YAML wird aus der PGE-Policy erzeugt; Rollback = vorherige YAML und
  Proxy-Neustart.

### Company Secrets
- **Kill:** `killSwitch` in der Managed Policy; stoppt Sync und SIEM.
- **Rollback:** Admin-Pfad `ROLLBACK_COMPANY_RULES` (Kill-Switch-gated, Audit-Event
  `company-rules-rollback`); LKG-Cache wird nicht durch leere Syncs überschrieben.
- **Revocation:** Key in `revoked.json` eintragen, Packs mit neuem Key signieren.

## 5. Upgrade-Tests

| Pfad | Inhalt | Nachweis |
| --- | --- | --- |
| N→N+1 | Vorheriges Bundle installiert, neue Software, Regeln und Audit weiter funktionsfähig | Testbericht + Golden |
| N→N−1 | Downgrade mit bestehendem Bundle, klare Fehlermeldung bei Schema-Mismatch | Testbericht |
| CS-Schema | Bundle-Schema v2 mit core innerhalb `bundleCoreRange` | `compatibility/manifest.json` |

Die Pfade sind als Pflicht beschrieben; automatisiert ausgeführt ist davon noch
nichts.

## 6. Evidenz und Kommunikation

- Jede Ring-Freigabe wird datiert mit Artefakt-Hash, Testergebnis und Verantwortlichem
  festgehalten.
- Kundenaussagen nur mit Eintrag in der Support-Matrix (`docs/status/compatibility.md`).
- Kein „stabil", „production-ready" oder „zertifiziert" vor R3 plus Zertifizierungsnachweis.

## 7. Grenzen

- Keine Ring-Tooling-Automatisierung, keine Statusseite, keine On-Call-Rotation.
- Firefox/Safari, Windows-Go-Plugin und Multi-Tenant-Cloud sind nicht abgedeckt.
- Die Schwellen sind Vorschläge und nicht mit realem Traffic kalibriert.
