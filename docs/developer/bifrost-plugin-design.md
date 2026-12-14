<!-- doc-face: internal -->

# Bifrost-Go-Plugin: konkrete Lösung und Einschränkungen

Stand: 2026-12-12. Ergänzt `bifrost-plugin/README.md` (HTTP-Vertrag, Nicht-Ziele).

## Ausgangslage (verifiziert am Checkout 1b9b36d)

- Das Plugin-Interface liegt in `core/schemas/plugin.go`: die Marker-Schnittstelle heißt
  `BasePlugin` (Z. 312), optionale Fähigkeiten sind u. a. `LLMPlugin` (435), `MCPPlugin` (458)
  und `HTTPTransportPlugin` (322). Einen Typ `Plugin` gibt es nicht, obwohl ein Kommentar
  (Z. 263) ihn erwähnt.
- Geladen werden native Plugins über `framework/plugins/soloader.go`
  (`SharedObjectPluginLoader`, `LoadPlugin`, `VerifyBasePlugin`) mit der Go-stdlib `plugin`.
- Der Standard-Server verdrahtet den Loader (`transports/bifrost-http/server/server.go:3716`,
  `LoadPlugins` Z. 3755, Implementierung `plugins.go:227`).
- Bifrost ist ein Multi-Modul-Repo ohne Root-`go.mod`. Alle Produktmodule deklarieren
  `go 1.27.4`. Native Plugins werden mit `go build -buildmode=plugin` und `CGO_ENABLED=1`
  gebaut; Go-Plugins laufen nur auf Linux und macOS, nicht auf Windows.

## Die konkrete Lösung: dünner, versionsgebundener Shim

Grundsatz: **Die gesamte Guardrail-Logik bleibt im Gateway-Dienst.** Das Go-Plugin ist nur
ein Übersetzer zwischen Bifrost-Hooks und unserer HTTP-API. Es enthält keine Erkennung, keine
Policy und keinen Vault-Zugriff.

1. **Minimale Oberfläche:** nur `BasePlugin` + `LLMPlugin` implementieren (Pre-/Post-Hooks);
   optional `MCPPlugin`. Kein Transport-, Relay- oder A2A-Plugin. Jede zusätzliche
   Schnittstelle ist eine zusätzliche Bruchstelle.
2. **Keine Logik im Go-Code:** Hook-Payload → HTTP-Request an `/v1/analyze`,
   `/v1/anonymize`, `/v1/mcp/scan` oder `/v1/restore`; Antwort zurück in Bifrost-Typen
   abbilden. Bei nicht erreichbarem Dienst gilt konfiguriert fail-closed (blockieren), nicht
   still durchlassen.
3. **Compile-Zeit-Konformität:** im Shim
   `var _ schemas.BasePlugin = (*GuardrailPlugin)(nil)` und
   `var _ schemas.LLMPlugin = (*GuardrailPlugin)(nil)`. Ändert Bifrost das Interface, bricht
   der Build laut statt zur Laufzeit still.
4. **Modul-Pinning:** eigenes Modul `bifrost-plugin` mit
   `require github.com/maximhq/bifrost/core v<getestet>` und für lokale Builds
   `replace … => ../.bifrost/core`. Bifrost wird nie in unser Repo vendored; der Checkout
   liegt gitignored unter `.bifrost/`.
5. **Toolchain-Pinning:** `go 1.27.4` und `toolchain go1.27.4` im Plugin-`go.mod`; CI nutzt
   exakt diese Version mit `GOTOOLCHAIN=local`, damit kein stiller Download einer anderen
   Toolchain passiert.
6. **Build-Matrix:** für jede unterstützte Bifrost-Version (aktuell N und N−1) Host-Binary
   aus derselben Revision mit denselben Flags bauen, Plugin bauen, `plugin.Open` +
   `VerifyBasePlugin`, Host mit Plugin starten, einen Chat-Request über Mock-Upstream und
   unseren Dienst schicken und die Maskierung prüfen. Artefakte: `.so`, SHA-256, SBOM je
   Bifrost-Version/OS/Arch.
7. **Runtime-Handshake:** das Plugin exportiert eine Build-Info (Bifrost-Commit,
   Go-Version, Plugin-Version). Beim Laden wird sie gegen den Host geprüft; bei Abweichung
   verweigert das Plugin den Dienst (fail-closed). Damit wird ein ABI-Mismatch sichtbar
   statt still.
8. **Support-Fenster:** N−1, dokumentiert in der Matrix. Alles Ältere nutzt den
   HTTP-/Presidio-Adapter, der unabhängig von Bifrost-Versionen ist.
9. **Distribution:** signierte `.so`-Artefakte je Bifrost-Version/OS/Arch mit SBOM. Kein
   Windows-Artefakt, weil Go dort keine Plugins unterstützt.
10. **Konfiguration:** Service-URL, Bearer-Token aus Secret/Env, Tenant-ID, Timeout,
    Fail-Modus (Default closed), maximale Payload-Größe.

## Einschränkungen (was diese Lösung nicht löst)

- Go-`.so`-Plugins sind über Toolchain- und Dependency-Versionen **nicht stabil**. Jedes
  Bifrost-Release braucht einen Rebuild und einen Matrix-Test.
- Das Plugin läuft **in-process** mit den Rechten des Gateway-Prozesses; ein Plugin-Bug
  kann das Gateway zum Absturz bringen.
- **Windows** wird nicht unterstützt (stdlib `plugin` fehlt dort). Windows-Kunden nutzen den
  HTTP-Adapter.
- **Kein Kompatibilitäts-Claim** ohne dokumentierte Matrix. „Bifrost-kompatibel" ist nur mit
  Version, OS und Arch zulässig.
- Bifrost kann Interfaces umbenennen oder entfernen – der Kommentar `Plugin` vs. real
  `BasePlugin` zeigt, dass die Doku schon jetzt nicht exakt ist. Compile-Fehler sind dabei
  das gewünschte Verhalten.
- Die **Enterprise-Tier-Grenze** für Bifrosts nativen Presidio-Provider bleibt separat zu
  prüfen; das Go-Plugin ist der OSS-Weg.
- Upstream-Änderungen sind nicht kontrollierbar. Es gibt bewusst **keinen Fork**.

## Nicht-Ziele

- Kein Bifrost-Fork und keine Upstream-Patches.
- Keine Detektionslogik im Go-Plugin.
- Kein Windows-Plugin.
- Keine Aussage „funktioniert mit jeder Bifrost-Version".

## Offene Arbeit

1. Methoden von `LLMPlugin`/`BasePlugin` im Detail lesen und den Shim implementieren.
2. Matrix-CI mit Host-Binary und Plugin-Smoke-Test aufsetzen.
3. Erstes `.so` für die gepinnte Bifrost-Version bauen und dokumentieren.

## Umsetzungsstand (2026-12-12)

Umgesetzt in `bifrost-plugin/`:

- `go.mod` mit `replace github.com/maximhq/bifrost/core => ../.bifrost/core` (Checkout gitignored).
- `main.go`: dünner Shim mit den vom Loader erwarteten Top-Level-Symbolen `GetName`,
  `Cleanup`, `PreRequestHook`, `PreLLMHook`, `PostLLMHook`. `PreLLMHook` maskiert
  Chat-Eingabetexte über `POST /v1/anonymize`; jeder Fehler des Dienstes bricht den
  Request ab (fail closed). `PostLLMHook` ist noch ein No-op (Restore ist der nächste
  Inkrement und braucht die Mapping-ID je Request).
- Konfiguration: `PG_GATEWAY_URL`, `PG_GATEWAY_TOKEN`, `PG_GATEWAY_REQUEST_BUDGET_MS`.
- Build: `CGO_ENABLED=1 go build -buildmode=plugin -o <out>.so .` (Go 1.27.4).
- Verifikation: Ein externer Verifier (nur stdlib) öffnet das `.so` mit
  `plugin.Open`, prüft alle Symbole und ruft `GetName` auf → `plugin ok: privacy-guardrail`.
  Ein Test im selben Modul kann das nicht leisten (Go lehnt `plugin.Open` für ein
  Binary ab, das dasselbe main-Package enthält).

Nicht umgesetzt: Antwort-Restore im Plugin, Batching, MCP-Hook, Build-Matrix-CI.

## Host-E2E (2026-12-13)

Der echte Bifrost-HTTP-Host (`transports/bifrost-http`, gebaut aus dem gepinnten Checkout mit Go 1.27.5)
lädt das Plugin und meldet `plugin status: privacy-guardrail - active`. Ein Chat-Request über
`POST /v1/chat/completions` erreichte den Mock-Upstream als `Kontakt: [EMAIL_1] und [PERSON_1]` –
der `PreLLMHook` hat die Eingabe über den Gateway-Dienst maskiert (Konfiguration über
`PG_GATEWAY_URL`).

Wichtig: Ein von `PreLLMHook` zurückgegebener Fehler wird vom Host nur geloggt (Warnung in
`core/bifrost.go`) und der Request läuft weiter. Das aktuelle Verhalten ist damit bei Dienstausfall
**fail-open**, nicht fail-closed. Für ein echtes Gate muss der Hook einen
`LLMPluginShortCircuit{Error: ...}` zurückgeben; das ist der nächste Schritt.

Nachtrag (2026-12-13): Der Fix ist umgesetzt – `PreLLMHook` gibt bei jedem Dienstfehler
`LLMPluginShortCircuit{Error: ...}` mit Status 503 und Typ `privacy_guardrail_unavailable` zurück.
Verifiziert im echten Host bei gestopptem Gateway: HTTP 503, der Mock-Upstream erhielt keinen
Chat-Aufruf. Der eigenständige Verifier muss mit derselben Go-Toolchain wie das Plugin laufen
(hier 1.27.5), sonst schlägt `plugin.Open` an `internal/godebugs` fehl.

## Windows

Go plugins (`-buildmode=plugin`) are not supported on Windows. V4 on Windows
therefore uses the HTTP adapter only: Bifrost (or LiteLLM) calls the gateway
service over HTTP, and the detection service itself runs fine on Windows
because it is plain Node.js. The Bifrost Go shim is distributed for Linux and
macOS only.

Hinweis zur Go-Version: Die Bifrost-Produktmodule deklarieren `go 1.27.4`; das lokale
`go.work` des Hosts deklariert 1.27.5. Host, Plugin und Verifier müssen mit derselben
Toolchain gebaut werden – im Host-E2E war das 1.27.5.
