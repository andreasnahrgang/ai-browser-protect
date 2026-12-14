<!-- doc-face: external -->

# Privacy Guardrail – Nutzer- und Admin-Leitfaden

Stand 2026-12-12 · Produktversion 0.6.0 · Public Beta

Privacy Guardrail ist eine Produktfamilie mit einem gemeinsamen Erkennungskern.
Die Browser-Extension ist die Leitvariante. MCP-Server, VS-Code-Extension und
das AI-Gateway-Plugin sind weitere Auslieferungsformen mit eigenen Grenzen.
Keine Variante ist als Compliance-Produkt zertifiziert.

## Was das Produkt ist – und was nicht

Es erkennt und markiert personenbezogene Daten lokal, bevor sie an ein Modell
oder einen Dienst gehen, und hilft beim Redigieren.

Es ist **kein** DLP- oder Netzwerk-Sensor, verhindert keine Eingaben außerhalb
der unterstützten Oberflächen und ersetzt keine organisatorischen Maßnahmen.
Die Extension ist assistiv; Gates gibt es nur dort, wo sie ausdrücklich
konfiguriert sind (Claude-Code-Hook, Pre-Commit, CI, Gateway-Guardrail).

## Varianten auf einen Blick

| Variante | Für wen | Läuft wo | Status |
| --- | --- | --- | --- |
| V1 Browser-Extension | Menschen in Chat-Oberflächen | Browser | Public Beta |
| V2 MCP-Server | Entwickler und Agenten | lokal (stdio) | Werkzeug, kein Releaseprodukt |
| V2 Claude-Hook | Claude-Code-Nutzer | lokal | optional im MCP-Tarball |
| V3 VS-Code-Extension | Entwickler | VS Code | in Entwicklung |
| V4 AI-Gateway-Plugin | Plattform-Teams | Tenant/Gateway | Spike, keine Release-Zusage |

## Browser-Extension (V1)

**Alltag**

1. Text mit möglichen personenbezogenen Daten in eine unterstützte Oberfläche
   einfügen (unterstützt: ChatGPT, Claude, Gemini und konfigurierbare Hosts).
2. Das Review-Overlay zeigt Fundstellen nach Typ. Pro Fundstelle entscheiden:
   maskieren, erlauben oder abbrechen.
3. Maskierte Werte werden durch typisierte Platzhalter ersetzt, z. B.
   `[EMAIL_1]`, `[PERSON_1]`.
4. Antworten enthalten ggf. Platzhalter; das Banner bzw. der Copy-Toast bietet
   die lokale Wiederherstellung an.

**Einstellungen**

- Allowlist/Blocklist der erlaubten Seiten.
- Eigene Regeln und Company Packs.
- Managed Policy, wenn das Gerät zentral verwaltet wird.

**Grenzen:** Die Extension erfasst nur das Einfügen (Paste) in unterstützten
Oberflächen. Tippen, Drag-and-Drop, andere Browserseiten, Screenshots und
Nicht-Browser-Tools werden nicht abgefangen.

## MCP-Server (V2)

Der MCP-Server stellt vier Tools über stdio bereit: `scan_text`, `scan_files`
(max. 50 Pfade), `redact` und `policy_check`. Antworten sind metadata-only.

```bash
npm install -g ./privacy-guardrail-mcp-0.1.0.tgz
```

```json
{
  "mcpServers": {
    "privacy-guardrail": {
      "command": "privacy-guardrail-mcp",
      "env": { "PG_MCP_POLICY": "/pfad/zur/managed-policy.json" }
    }
  }
}
```

NER ist standardmäßig aus. Mit `PG_MCP_NER=transformers` und lokalen
Modell-Assets (`PG_MCP_ASSET_ROOT`) werden auch Personen und Organisationen
erkannt. Details: `mcp-server/README.md` und
`docs/developer/mcp-server-partner-install.md`.

## Claude-Code-Hook

Der Hook ist ein deterministisches `PreToolUse`-Gate: Er liest das Hook-Event,
scannt die Tool-Eingaben und antwortet mit genau einem JSON-Objekt
(`permissionDecision` deny/allow). Er ist fail-closed und metadata-only.

```bash
node node_modules/privacy-guardrail-mcp/install/install-claude-hook.mjs
```

Der Installer fragt einmal nach (`y`), legt ein Backup an und überschreibt kein
unparsbares JSON. Ohne explizite Zustimmung ändert er nichts.

## VS Code (V3)

Die Extension wird als VSIX ausgeliefert (`npm run package:vs`). Sie ist noch
nicht im Marketplace veröffentlicht. Einschränkungen und geplante Lösungen:
`docs/developer/vscode-extension-limitations.md`.

## Gateway (V4)

Das Gateway-Plugin ist ein Spike, keine Release-Zusage. Betrieb als
tenant-lokaler HTTP-Dienst mit Presidio-kompatibler Fassade; Integration für
LiteLLM ist erprobt, aber ohne pauschalen Kompatibilitäts-Claim. Plan:
`docs/strategy/gateway-plugin-umsetzungsplan.md`.

## Administration und Enterprise

- **Managed Policy:** zentral verteilt über Windows-Registry/Intune, macOS
  Managed Preferences oder Linux-JSON im Namespace
  `3rdparty.extensions.<extension-id>`.
- **Enforcement-Modi:** siehe `docs/security/operations.md`.
- **Flotteninventar:** siehe `docs/security/operations.md`.
- **Audit und SIEM:** metadata-only Audit mit Hash-Kette und HMAC; SIEM-Versand
  ist opt-in.
- **Company Secrets:** signierte Firmenregeln, zentrale Verteilung, Rotation,
  Vier-Augen-Freigabe, Rollback, Kill-Switch. Leitfaden:
  `docs/security/company-secrets.md`.
- **AI Site Shield (geplant, Enterprise-only):** Ein künftiges Modul soll eine
  signierte, laufend aktualisierte Blockliste von KI-Chat- und KI-Wrapper-Seiten auf
  Navigationsebene über `declarativeNetRequest` durchsetzen (blockieren oder warnen
  per Interstitial); es ergänzt die Paste-Prüfung und ist kein DLP. Dafür ist der
  Managed-Policy-Namespace `aiSiteShield` geplant; er ist heute nicht verfügbar, und
  es gibt noch keinen Code (P0-Machbarkeit). Offen sind unter anderem das
  DNR-Regelbudget, ein Entra-only-Intune-Pilot und die Chrome-Web-Store-Ausnahmefrage.
  Hintergrund: `../adr/0025-ai-site-shield.md`,
  `../strategy/ai-site-shield-p0-machbarkeit.md`.

## Bei einem Fund

1. Wert nicht an ein Modell oder Tool weitergeben, solange er nicht geprüft ist.
2. Entscheiden: entfernen, maskieren oder bewusst erlauben.
3. Allowlist nur nach fachlicher Prüfung erweitern.
4. Fehlalarm melden (mit Typ und Kontext, ohne den Originalwert).

## Fehlersuche

| Symptom | Ursache | Lösung |
| --- | --- | --- |
| Overlay erscheint nicht | Seite nicht unterstützt oder Extension deaktiviert | Site prüfen, Extension aktivieren |
| Platzhalter werden nicht ersetzt | Review abgebrochen | Einfügen erneut starten |
| MCP-Tools fehlen | Client-Konfiguration oder Engine-Pfad | `privacy-guardrail-mcp`-Pfad und `PG_MCP_WASM_DIR` prüfen |
| Hook blockiert unerwartet | Fund über Severity-Schwelle | Text prüfen oder `PG_HOOK_DENY_ON` bewusst anpassen |
| Gateway-Request schlägt fehl | Guardrail nicht erreichbar | Dienst prüfen; das Verhalten ist fail-closed |

## Sicherheit und Grenzen

- Ein lokaler Administrator kann Extension oder Management entfernen. Ziel ist,
  den regelkonformen Weg einfach und den Bypass sichtbar zu machen.
- Das Gateway sieht nur Traffic, der über das Gateway geroutet wird.
- Der MCP-Server ist Assistenz; ein Agent kann ohne Tool-Calls handeln.
- Es gibt keine Zertifizierung; „konform" oder „non-bypassable" sind keine
  zulässigen Aussagen.

## Weiterführende Dokumente

- `README.md` – Produkt- und Statusübersicht
- `docs/ARCHITECTURE.md` – Architektur und Threat Model
- `docs/security/company-secrets.md` – Company-Secrets-Leitfaden
- `docs/security/enterprise-deployment-and-abuse-prevention.md` – Enterprise-Deployment
- `mcp-server/README.md` – MCP-Server und Hook
