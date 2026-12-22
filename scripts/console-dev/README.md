<!-- doc-face: internal -->
# Console-Dev-Harness (lokal)

Stand: 22. Dezember 2026

Lokales Entwicklungsharness für die Verwaltungskonsole (ADR 0022, Schritt 3.4a).
Es bringt die Konsole in Produktionsform zum Laufen, ohne einen echten
OIDC-Identitätsanbieter: ein TLS-Frontserver auf `https://localhost:8443` bedient
das gebaute `console-web/dist`, leitet `/api` an die Konsole-API weiter und spielt
einen Mock-IdP, der vor der Anmeldung eine **Identitäts-Auswahl** zeigt. Das
Harness ist kein Produktbestandteil und nutzt ausschließlich Testdaten.

## Start

Voraussetzungen: Node ≥ 20, `openssl`, einmalig gebautes Frontend:

```
cd console-web && npm install && npm run build
```

Danach im Repo-Wurzelverzeichnis:

```
npm run console:dev
```

Beim ersten Start kompiliert das Harness die Konsole-API nach
`scripts/console-dev/.compiled/` (einmalig) und erzeugt ein selbstsigniertes
localhost-Zertifikat (30 Tage; beide liegen nicht im Git). Danach läuft die
Konsole unter `https://localhost:8443`. Das Zertifikat ist selbstsigniert — der
Browser zeigt einmalig eine Warnung („Erweitert“ → „Weiter“). `localhost`
verwenden, nicht `127.0.0.1` — Origin und Session-Cookie stehen auf localhost.

## Identitäten

Der Mock-IdP vergibt pro Anmeldung genau eine Identität. So lässt sich die
vollständige Vier-Augen-Kette vorführen — jede Transition von einer eigenen
Person — und daneben gezielt jede Ablehnung.

| Identität | Rollen | Zweck |
|---|---|---|
| `alice` | viewer, author | Entwürfe anlegen (draft) |
| `bob` | viewer, reviewer | Entwürfe begutachten (review) |
| `carol` | viewer, approver | Entwürfe freigeben (approve) |
| `dave` | viewer, publisher | Bundles veröffentlichen (publish) |
| `demo-admin` | alle sechs Rollen | Vier-Augen-Ablehnungen zeigen (Selbst-Review) |

## Demo im Browser

1. `https://localhost:8443` öffnen, „Anmelden“ klicken.
2. Auf der Auswahlseite eine Identität anklicken — z. B. `alice`.
3. Das Status-Panel zeigt Akteur und Rollen der Anmeldung (read-only).
4. Identitätswechsel: „Abmelden“, erneut „Anmelden“, andere Identität wählen.

Die Oberfläche ist bewusst minimal (Schritt 3.4a): Status und Fehlerzustände,
noch keine Ledger-, Fleet- oder Audit-Ansichten, keine Schreibaktionen. Die
Transitionen des Regel-Lebenszyklus laufen über die API — siehe unten.

## Vollkette über die API (selbstprüfend)

Mit laufendem Harness in einem zweiten Terminal:

```
node scripts/console-dev/demo-chain.cjs
```

Das Skript meldet sich nacheinander als `alice`, `bob`, `carol`, `dave` und
`demo-admin` an und prüft jede Erwartung:

- `draft` von `alice` → 200
- `review` von `alice` → 403 (keine Reviewer-Rolle)
- `review` von `bob` → 200
- `approve` von `carol` → 200
- `publish` von `dave` → **503 fail-closed** (kein Signer-Prozess angebunden,
  bewusst — dieser Schritt zeigt die Abschaltung, nicht die Veröffentlichung)
- `draft` von `demo-admin` → 200, danach `review` als dieselbe Person →
  403 „reviewer must differ from the author“ (Vier-Augen)

Exit-Code 0 nur, wenn alle Erwartungen erfüllt sind. Die vollständige Kette
einschließlich Veröffentlichung bleibt dem Admin-CLI-Smoke mit Signier-Schlüssel
vorbehalten (`scripts/rule-lifecycle-smoke.js`).

## Grenzen

- Mock-IdP nur für die lokale Entwicklung. Das Produkt verlangt einen echten
  OIDC-Anbieter (Authorization Code + PKCE, HTTPS-Pflicht, siehe ADR 0022);
  der Token-Austausch läuft hier über das injizierte Provider-Interface ohne Netz.
- Ledger liegt im Speicher, geseedet aus
  `examples/tenants/an-consult/rules.json.lifecycle.json`; Repo-Dateien werden
  nicht angetastet, alles nach Neustart verworfen.
- `publish` scheitert fail-closed (503, kein `console-signer` angebunden) —
  bewusst als Demonstration der Signer-Abhängigkeit.
- Zertifikat selbstsigniert, nur für localhost geeignet.
- Nur synthetische Daten; keine produktionsnahen Akteure oder Regeln.

## Geplante nächste Schritte (Stufe 3, Entscheidung vom 22.12.2026)

- **Keycloak in Docker als Referenz-IdP** für eine echte Testspur: prüft
  Discovery-Dokument, echte Tokensignaturen und PKCE/Nonce gegen eine reale
  Implementierung statt des Mocks.
- **Konformanz-Suite** gegen das injizierbare Provider-Interface
  (network-frei, Jest): Anbieter-Feinheiten wie Issuer-Mismatch, abgelaufene
  Tokens, falsche Nonce und Gruppen-Claim-Varianten.
- **IdP-Matrix fürs Pilotging**: Einrichtungsrezepte für Keycloak (Referenz),
  Entra ID (App-Registrierung) und Okta — die erste Frage von Partnern an
  der Telefon-Demo.
