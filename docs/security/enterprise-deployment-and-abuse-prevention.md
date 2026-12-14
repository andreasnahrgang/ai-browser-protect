<!-- doc-face: internal -->

# Enterprise-Deployment und Missbrauchsprävention

Stand 2026-12-13. Dies ist die Betreiber-Sicht für einen CTO: wie jede Auslieferungs-
variante deployt wird, damit die häufigsten Missbrauchspfade geschlossen sind, und was
außerhalb der Kontrolle des Produkts bleibt. Es unterscheidet technische Durchsetzung
von organisatorischer Policy und behauptet nie mehr, als die Variante leisten kann.

## Das ehrliche Modell

- **V1 Browser-Extension** ist assistiv innerhalb des Browsers. Sie wird durch
  Browser-Policy und das fail-closed Paste-Gate durchgesetzt, nicht durch einen Netzwerk-Sensor.
- **V2 MCP-Server** ist ein lokales Tool plus ein optionaler `PreToolUse`-Hook. Der Hook
  ist ein deterministisches Gate für Tool-Aufrufe; der stdio-Server selbst ist assistiv.
- **V4 Gateway-Plugin** setzt nur bei Traffic durch, der tatsächlich durch das
  Gateway geht. Direkte API-Keys, Shadow AI und gehostete IDE-Assistenten umgehen es.
- **Company Secrets** ist die zentrale Steuerungsebene für signierte Regeln und Audit;
  es ist der Enterprise-Kern der Produktfamilie.

Ein Nutzer mit lokalen Administratorrechten kann Browser-Management immer entfernen,
einen anderen Browser nutzen oder ein anderes Tool ausführen. Das Ziel ist, den regelkonformen
Pfad zum einfachen zu machen und Bypässe in Policy und Audit sichtbar zu machen, nicht eine
unmögliche Absolute zu behaupten.

## V1 – Browser-Extension

### Deployment

1. Extension-ID (`gpjhocajjbfabmaamiabdnnmckfapbkl`) und die freigegebene
   Version in den Change-Prozess bringen.
2. Per Chrome `ExtensionSettings` force-installen (`installation_mode:
   force_installed`) und die `update_url` pinnen. Nur diese ID allowlisten und
   alle anderen Extensions mit `ExtensionSettings`/`*` plus expliziter Allowlist blocken.
3. Developer Mode und externe Installationen (`DeveloperToolsAvailability`,
   Extension-Install-Quellen) im verwalteten Profil deaktivieren.
4. Die Produkt-Policy unter `3rdparty.extensions.<extension id>` deployen:
   Enforcement-Modus, erlaubte Hosts (standardmäßig vier Chat-Seiten plus bis zu 20
   zusätzliche Hosts mit per-Origin-Grant), Company-Rules-Quelle.
5. Pro Plattform pushen: Windows Registry/Intune, macOS Managed Preferences,
   Linux JSON unter `/etc/opt/chrome/policies/managed`.
6. Auf einem verwalteten Gerät verifizieren: `chrome://policy` zeigt die Policies, die
   Extension kann nicht deaktiviert werden, andere Extensions können nicht installiert werden.

### Geschlossene und nicht geschlossene Missbrauchspfade

| Pfad | Kontrolle |
| --- | --- |
| Nutzer deaktiviert oder entfernt die Extension | Forced Install per Policy |
| Sideloaded AI-Extensions | Extension-Allowlist/Blocklist |
| Developer Mode lädt einen modifizierten Build | Developer Tools deaktiviert |
| Paste in nicht unterstützte AI-Seiten | Allowed-Host-Liste plus per-Origin-Grants |
| Überlanger oder fehlerhafter Paste | Fail-closed Paste-Gate, Body-Limits |

Nicht geschlossen: ein anderer Browser, ein zweites Gerät ohne MDM, Screenshots,
Copy-Paste über Nicht-Browser-Tools, vor dem Laden der Extension getippter Text.

## V2 – MCP-Server

### Deployment

1. Das Tarball nur über Partner verteilen (keine Registry), die
   SHA-256 prüfen, als nicht-privilegierter Nutzer installieren.
2. Den MCP-Client-Eintrag zentral schreiben (Managed Settings), nicht im eigenen
   Profil des Nutzers, und `command` auf den installierten `privacy-guardrail-mcp` zeigen lassen.
3. Den optionalen Claude-`PreToolUse`-Hook mit `onFailure: "block"` und
   einem 10-s-Timeout konfigurieren, `PGSCAN_PATH` auf das installierte `pgscan` setzen und
   `.claude/settings.json` wo möglich read-only halten.
4. `PG_MCP_POLICY` auf die Managed Policy und `PG_MCP_LOG_FILE`/Hook-Audit auf
   einen eingesammelten Pfad setzen. Kein Netzwerk-Egress nötig.
5. Wenn NER erforderlich ist, Modell-Assets read-only mounten und `PG_MCP_NER` plus
   `PG_MCP_ASSET_ROOT` setzen; sonst bleibt der Server regex-/company-rules-only.

### Geschlossene und nicht geschlossene Missbrauchspfade

Geschlossen: Tool-Aufrufe über den Hook werden bei Findings über dem Threshold verweigert
(fail-closed), Text wird nicht geloggt, Datei-Scans sind begrenzt.
Nicht geschlossen: der Agent kann handeln, ohne die Tools aufzurufen, der Nutzer kann seine
eigenen Einstellungen ohne MDM bearbeiten, und andere MCP-Server bleiben erreichbar, wenn der
Client keine Server-Allowlist hat.

## V4 – AI-Gateway-Plugin

### Deployment

1. Den Detektionsdienst und eine LiteLLM-Instanz (erster Adapter) im
   Tenant deployen, z. B. mit dem Helm-Chart, ohne Internet-Egress.
2. mTLS am Ingress terminieren; der Dienst bindet `127.0.0.1` und nutzt ein
   Bearer-Token. Body- und Rate-Limits auf Default oder niedriger halten.
3. Die LiteLLM-Guardrail-Konfiguration aus dem PGE-Policy-Bundle generieren; kein
   YAML von Hand pflegen. Content-Logging aus, Semantic Cache aus oder
   isoliert, Guardrail-Fehler fail-closed.
4. `presidio_analyzer_api_base` und `presidio_anonymizer_api_base` auf den
   Dienst zeigen lassen; `detect_only`/`block`/`redact` aus der PGE-Entscheidung gemappt halten.
5. API-Keys governen: nur das Gateway darf Upstream-Keys halten; direkte Keys und
   Shadow AI werden durch Egress-Kontrolle und Key-Management geschlossen, nicht durch das
   Plugin.
6. Vor Produktion: DPIA, AVV und Betriebsrat-Briefing. Diese sind Release-
   Kriterien, keine optionale Papierarbeit.

### Geschlossene und nicht geschlossene Missbrauchspfade

Geschlossen für gerouteten Traffic: Maskierung vor dem Upstream-Aufruf, Streaming- und
Tool-Call-Maskierung, BLOCK, fail-closed bei Guardrail-Timeout/-Ausfall.
Nicht geschlossen: Traffic, der das Gateway umgeht, ein kompromittierter Gateway-Host, der
Klartext sieht, und Re-Identifikation über den Server-Vault (in-memory implementiert;
externes KMS, Speicherlimits und ein Pen-Test bleiben offen).

## Company Secrets

- Regeln kommen als Ed25519-signierte Bundles (Schema v2) und werden vor
  Nutzung verifiziert. Key-Verwahrung, Rotation, Vier-Augen-Freigabe, Rollback und Kill-Switch
  sind die operativen Kontrollen; die Audit-Spur ist metadata-only mit Hash-
  Kette und HMAC und kann an SIEM weitergeleitet werden.
- Heute verifiziert: 10 Test-Suites (124 Tests) für Sync, Service-Worker-
  Integration, Schema/Bundle, SIEM, Admin/Managed Policy und Packs. Der
  Vier-Augen-Workflow selbst ist durch diesen Lauf nicht Zeile für Zeile bewiesen und sollte
  mit dem Code-Owner vor externer Kommunikation verifiziert werden.

## Deployment-Checkliste

- [ ] Verwaltetes Browser-Profil mit erzwungener Extension, Allowlist und Developer Mode aus
- [ ] Produkt-Policy deployed und in `chrome://policy` sichtbar
- [ ] MCP-Tarball checksummen-verifiziert, Client-Eintrag verwaltet, Hook fail-closed
- [ ] Gateway im Tenant, mTLS am Ingress, Token-Auth, Rate-/Body-Limits
- [ ] LiteLLM-Config aus dem Policy-Bundle generiert, Logging/Cache kontrolliert
- [ ] Company-Secrets-Keys in Verwahrung, Rotation und Kill-Switch getestet
- [ ] Audit-Logs eingesammelt und reviewt
- [ ] DPIA, AVV und Betriebsrat für das Gateway-Deployment erledigt
- [ ] Bypass-Inventar schriftlich (andere Browser, direkte API-Keys, Shadow AI)
