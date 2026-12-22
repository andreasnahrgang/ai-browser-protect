<!-- doc-face: internal -->

# Beispiel-Tenant AN-Consult (Fantasiekunde)

Stand: 20. Dezember 2026. Alle Daten in diesem Ordner sind synthetisch; es existiert kein realer Kunde AN-Consult und kein reales Fantasie-Patent. Der Tenant dient dem Eigen- und Partnertest der Company-Secrets-Pipeline (Admin-CLI, MCP-Server) und als Vorlage für spätere echte Kundenordner.

## Inhalt

- `policy.json` — Chrome Managed Policy mit Baseline `core10` plus elf Inline-Regeln (zehn Standardregeln aus `examples/company-secrets/concepts-core10.rules.json` plus `an-consult-fantasie-patent`). Vorlage: `examples/sample-tenant/policy.json`.
- `rules.json` — Company Rule Bundle v2 mit denselben elf Regeln für den Lifecycle-Workflow (draft/review/approve/publish, Signatur, Ledger).
- `mcp-policy.json` — MCP-Policy im WasmCompanyRule-Format (snake_case, `source: company-secret`) für `PG_MCP_POLICY`.
- `corpus/an-consult-leaks.txt` — drei synthetische Leak-Sätze (je eine Zeile für Fantasie-Patent, Deckungsbeitrag, Kundenumsatz).
- `corpus/an-consult-clean.txt` — drei synthetische Kontrollsätze ohne erwartete Fundstellen.
- `policy.json.sig` — Ed25519-Signatur der `policy.json` (Testschlüssel).
- `rules.json.lifecycle.json` — Ledger des Regel-Lifecycles (entsteht beim ersten `rules`-Aufruf).
- `rules.json.lifecycle.v1.json` — Archiv-Ledger der ersetzten ersten Regelkette; das Haupt-Ledger enthält die Kette des aktuellen Bundles.

## Regel-Set

Die zehn Standardregeln (IDs `cs-*`, Prioritäten 152–192) sind unverändert aus dem Konzept-Set übernommen. Die Kundenregel hat die ID `an-consult-fantasie-patent` (Bewusst ohne `cs-`-Präfix: dieses ist Baseline-Regeln vorbehalten), Priorität 200, Schweregrad `high`, `customEntityType: FANTASIE_PATENT` und das Muster `(?:[Ff]antasie[- ]?[Pp]atent)` — es erkennt die Erwähnung „Fantasie-Patent" in Schreibvarianten. Bewusst ohne anschließende Referenznummer: Bei überlappenden Fundstellen behält die Engine die Basis-Fundstelle (im Beispielsatz erfasst der PHONE-Detektor die Nummer), deshalb matcht die Regel nur den Namen.

## Kommandos (aus der Repo-Wurzel)

Validieren und simulieren:

```sh
npm run build:admin
npm run admin -- validate examples/tenants/an-consult/policy.json
npm run admin -- simulate examples/tenants/an-consult/policy.json --corpus examples/tenants/an-consult/corpus/an-consult-leaks.txt
npm run admin -- simulate examples/tenants/an-consult/policy.json --corpus examples/tenants/an-consult/corpus/an-consult-clean.txt
```

Signieren (Schlüssel liegt außerhalb des Repos unter `~/.config/privacy-guardrail/an-consult/`):

```sh
source ~/.config/privacy-guardrail/an-consult/env.sh
npm run admin -- sign examples/tenants/an-consult/policy.json
npm run admin -- verify examples/tenants/an-consult/policy.json --sig examples/tenants/an-consult/policy.json.sig
```

Regel-Lifecycle (Vier-Augen, Akteure alice/bob/carol/dave):

```sh
npm run admin -- rules draft examples/tenants/an-consult/rules.json --actor alice
npm run admin -- rules review examples/tenants/an-consult/rules.json --actor bob
npm run admin -- rules approve examples/tenants/an-consult/rules.json --actor carol
npm run admin -- rules publish examples/tenants/an-consult/rules.json --actor dave
npm run admin -- rules verify-ledger examples/tenants/an-consult/rules.json
```

## MCP-Server mit AN-Consult-Policy

`PG_MCP_POLICY` erwartet die Policy als einzeiliges Inline-JSON im Wert — nicht als Dateipfad. Inline-String erzeugen (aus der Repo-Wurzel):

```sh
node -e "process.stdout.write(JSON.stringify(require('./examples/tenants/an-consult/mcp-policy.json')))"
```

Diesen String als Wert von `PG_MCP_POLICY` in die MCP-Client-Konfiguration eintragen (z. B. OpenCode `mcp.servers` unter `environment` oder Claude Desktop unter `env`).

## Grenzen

- Die VS-Code-Extension unterstützt keine Company Rules; der Fantasie-Patent-Test läuft über den MCP-Server bzw. das Admin-Tool.
- Signierte Enterprise-Bundles (`PG_MCP_COMPANY_TRUST_ROOT`) sind hier bewusst nicht eingespielt; die MCP-Policy wird unsigniert über `PG_MCP_POLICY` geladen.
