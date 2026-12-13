<!-- doc-face: internal -->

# LiteLLM-Adapter für die Gateway-Variante (V4) -- Spezifikation

Status: **Spez-/Spike-Stand**, 2026-12-13. Kein Produktionscode. G0 und G1 gelten
per Eigentümerdeklaration als erfüllt (ADR 0019), Nachweise vertraulich beim
Eigentümer. Der E2E-Lauf ist als `npm run test:litellm` skriptiert
(Input-Masking, gestreamte Tool-Call-Ausgabe, BLOCK-Modus); die Versionsmatrix
umfasst 1.112.4 / 1.113.0 / 1.113.2. Referenz:
`docs/strategy/gateway-plugin-umsetzungsplan.md`,
`docs/strategy/ai-gateway-plugin-evaluierung.md` (Stream G, G1).

## Ziel

Die PGE-Detektion als Guardrail in einem self-hosted LiteLLM-Proxy nutzbar
machen, ohne dass LiteLLM-Kunden PGE-Details in ihrer YAML pflegen müssen.
PGE bleibt Policy-Quelle (signierte Bundles); LiteLLM-Konfiguration wird daraus
erzeugt.

## Zwei Integrationswege (Reihenfolge: A verifizieren, B als Fallback)

| Weg | Mechanik | Abhängigkeit |
|---|---|---|
| A: Presidio-Provider | LiteLLM ruft eine Presidio-kompatible Analyzer-/Anonymizer-URL auf; wir zeigen auf unsere Fassade (`/analyze`, `/anonymize`) | Vorhandener LiteLLM-Presidio-Callback; **Tier-Grenze (OSS vs. Enterprise) muss verifiziert werden** |
| B: Custom-Guardrail-Callback | LiteLLM-Callback (Python) ruft unseren `/v1/analyze` bzw. `/v1/anonymize` mit Bearer-Token auf | OSS-Callback-API; eigene Version-Matrix nötig |

Weg A ist zu bevorzugen, weil wir dann LiteLLM-Code nicht anpassen. Weg B ist
die Versicherung, falls A an die Enterprise-Lizenz gebunden ist.

## Mapping (Entwurf)

| LiteLLM/Guardrail | PGE-Policy |
|---|---|
| `mode: detect` | `detect_only` |
| `mode: block` | `block` (fail-closed konfigurierbar) |
| `mode: redact` | `redact` (einseitig; Round-Trip per G1=Ja freigegeben, ADR 0019) |
| `entities: [...]` | Entity-Allowlist der Fassade |
| `score_threshold` | `min_confidence` |
| `presidio_score_thresholds` | pro Entity, nur wenn LiteLLM es durchreicht |

Regel: LiteLLM-YAML wird aus dem PGE-Bundle generiert, nie händisch doppelt
gepflegt (sonst Config-Drift; H5 vorziehen, wenn ein Partner beide Kanäle
betreibt).

## E2E-Matrix (Gate-Vorschlag)

1. Non-streaming Chat-Completion mit PII in der User-Nachricht.
2. Streaming (SSE) mit PII über Chunk-Grenzen.
3. Tool-Calls im Stream -- Präzedenz: LiteLLM maskierte PII in gestreamten
   Tool-Calls nicht (behoben erst v1.113.0rc1); eigene Tests sind Pflicht.
4. Offsets: Codepoints (Presidio) vs. UTF-16 (JS) vs. UTF-8-Bytes (Engine) --
   Emoji und deutsche Umlaute.
5. Fehler/Timeout des Detektionsdienstes: fail-open vs. fail-closed je Policy.
6. Auth (Bearer; mTLS am Ingress), Body-Limit, Rate-Limit (429).
7. Content-Logging aus; keine Klartext-PII in LiteLLM- oder PGE-Logs.

## Betriebsanforderungen

- Dienst im selben Tenant/Netz, 5-s-Budget, Circuit Breaker, kein Cloud-Egress.
- Semantic Cache: für pseudonymisierte Requests deaktiviert oder per
  Mapping-ID isoliert.
- Versionierte Test-Matrix statt pauschalem "LiteLLM-kompatibel"-Claim (R3).

## Nicht-Ziele

Kein LiteLLM-Fork, keine LiteLLM-UI, kein Multi-Gateway-Framework. Der
Server-Vault existiert im Gateway-Dienst (in-memory; KMS offen), die
LiteLLM-Adapter-Verdrahtung dafür ist noch offen. Das Bifrost-Go-Plugin ist als
dünner Shim umgesetzt.

## Spike-Schritte

1. LiteLLM OSS lokal starten (Docker/venv) und prüfen, ob der Presidio-Callback
   ohne Enterprise-Lizenz konfigurierbar ist.
2. Mock-Upstream (OpenAI-kompatibel) + unsere Fassade als Analyzer-URL.
3. E2E-Test 1-3 mit einem DE/EN-Korpus, Findings/Redaktion protokollieren.
4. Tier-Grenze dokumentieren; falls Enterprise: Weg B prototypen.
5. Ergebnisbericht: unterstützte Versionen, Lücken, Aufwand bis Betriebsreife.

## Offene Entscheidungen

- LiteLLM-Installation in der Entwicklungsumgebung: im Spike über `.venv` gelöst.
- Partner-IdP (OIDC) vorhanden oder nur geteilte API-Keys (Per-User-Grenze)?
