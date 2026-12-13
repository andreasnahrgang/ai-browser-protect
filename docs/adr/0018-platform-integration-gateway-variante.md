<!-- doc-face: internal -->

# ADR 0018 — Platform-Integration der Gateway-Variante: Detektionsdienst im Tenant, Adapter am Gateway

- **Status:** Accepted (2026-12-11, Eigentümer-Go) — 2026-12-10
- **Kontext:** Gateway-Strategie, Produktvariante V4
- **Bezug:** [Produktvarianten](../strategy/produktvarianten.md) · [Gateway-Umsetzungsplan](../strategy/gateway-plugin-umsetzungsplan.md) · [Gateway-Zielgruppen und Anbieter](../strategy/gateway-zielgruppen-und-anbieter.md) · [Kanal- und Detektionsmatrix](../developer/detection-channels.md) · ADR 0017 (Produktfamilie)

## Kontext

Der Umsetzungsplan für V4 nennt als Phase-0-Deliverable eine „ADR Platform-Integration". Zu entscheiden
ist, wo die PGE-Detektion läuft, wer sie betreibt, wer Klartext sieht und wie die Variante an ein
Gateway andockt. Das Gateway selbst sieht den LLM-Traffic im Klartext; die Extension-Variante V1
bleibt beim Modell „device-local". Ohne diese Entscheidung würden Adapter und Detektionsdienst
unterschiedliche Annahmen treffen.

## Entscheidung

1. **Der Detektionsdienst läuft self-hosted im Tenant** (Kunde oder von PGE betriebene Instanz in
   dessen Umgebung), nicht als öffentlicher Cloud-Dienst. Kein Egress zu PGE-Servern; der Dienst ist
   zustandslos und persistiert weder Text noch Fundstellen.
2. **Der Gateway-Adapter ruft den Dienst über HTTP auf** (Pattern 1 aus dem Zielgruppen-Dokument).
   Authentisierung per Bearer-Token, in Produktion zusätzlich mTLS; Default-Bind ist `127.0.0.1`,
   Exposition nur bewusst über `PG_GATEWAY_HOST`.
3. **Klartext-Sichtbarkeit ist explizit:** Das Gateway sieht Klartext (Design der Variante), der
   Detektionsdienst sieht ihn nur im Speicher. Logs sind metadata-only; die einzige mögliche
   Persistenz von Reidentifikationsdaten sind verschlüsselte Mappings im Server-Vault, der
   in-memory umgesetzt ist (AES-256-GCM, per-Tenant-HKDF, TTL); G1 gilt per Eigentümerdeklaration
   als erfüllt (ADR 0019), externes KMS ist offen.
4. **Zwei Referenzszenarien** strukturieren die weitere Arbeit:
   - **S1:** LiteLLM self-hosted im K8s-Cluster (EU-Region); der Dienst läuft als Deployment im
     selben Cluster, die Presidio-Fassade dockt an LiteLLM Guardrail-Hooks an.
   - **S2:** Bifrost OSS mit Go-Plugin im Tenant-Cluster; das Plugin ruft den Dienst auf. Reversibler
     Round-Trip inkl. Client-De-Anonymisierung ist per G1=Ja freigegeben (ADR 0019); das
     Bifrost-Plugin selbst restauriert Antworten noch nicht.
5. **Variantentrennung:** Der Dienst lebt als eigener Build in `gateway-service/` (`dist-gateway`,
   eigene Scripts), teilt aber Engine-Host, Offset-Konvertierung und Redaktionslogik mit dem
   MCP-Server statt eigene Kopien zu pflegen.

## Konsequenzen

- Der Claim für V4 lautet „self-hosted / verlässt das Tenant-Netz nicht", nicht „device-local".
- Neue Rechtsarbeit bleibt nötig (DPIA, AVV, Betriebsrat, Logging-/Reveal-Policy) und ist G3.
- G0 ist per Eigentümerdeklaration erfüllt (ADR 0019); dieses ADR und der Spike ersetzen keinen
  Nachfragebeleg.
- NER im Dienst ist optional und nur aktiv, wenn er mit NER betrieben wird; echte NER läuft über
  Transformers.js/BardsAI auf Node/CPU, Warmup ist fail-closed.

## Alternativen

- **Detektion fest im Gateway einbetten (nur Go-Plugin):** verworfen als einzige Form – koppelt an eine
  Gateway-ABI und lässt Presidio-Fassade/Sidecar nicht zu.
- **Managed Cloud-Dienst von PGE:** für V4 verworfen, solange keine KMS-/Tenant-Isolations- und
  AVV-Grundlage besteht; als Enterprise-Option später prüfbar.
- **HTTP-Sidecar als Regelbetrieb:** bleibt Notfallbrücke, nicht Standard, weil er Provider-Formate,
  Streaming und Tool-Calls selbst beherrschen müsste.

## Umsetzungsstand (Spike, 2026-12-13)

`gateway-service/src/server.ts` implementiert `/v1/analyze`, `/v1/anonymize`, `/v1/restore`,
`/v1/restore/stream`, `/v1/restore/sse`, `/v1/mcp/scan`, `/v1/health`, `/v1/ready`, `/metrics`
sowie die Presidio-Formate `/analyze` und `/anonymize` (UTF-16-Offsets intern, Codepoints an
der Presidio-Fassade, keine Text-Persistenz). Echte NER läuft über Transformers.js/BardsAI auf
Node/CPU. Das Bifrost-Go-Plugin ist als dünner Shim umgesetzt (PreLLMHook, fail-closed).
Tests: `tests/gateway-service/`.
