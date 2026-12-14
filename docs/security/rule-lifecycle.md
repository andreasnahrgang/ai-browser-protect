<!-- doc-face: evidence -->
# Regel-Lebenszyklus und Vier-Augen-Prinzip

Änderungen an Firmenregeln können die Erkennung stummschalten, daher darf eine einzelne Person sie nicht
allein veröffentlichen können. Die Admin-CLI erzwingt einen `draft → review → approve →
publish → retire`-Lebenszyklus mit einem hash-verketteten Ledger und einer Vier-Augen-Regel.

## Zustände

| Zustand | Bedeutung |
|---|---|
| `draft` | Der Autor schlägt genau dieses Bundle vor |
| `review` | Eine andere Person hat es reviewt |
| `approved` | Eine dritte Person hat es freigegeben |
| `published` | Es darf verteilt und signiert werden |
| `retired` | Es ist für neue Deployments nicht mehr gültig |

Die Übergänge sind strikt: Review erfordert Draft, Approve erfordert Review, Publish
erfordert Approved und Retire erfordert Published. Ein veröffentlichtes Bundle kann nicht erneut
gedraftet werden; ändere die Regeln und starte einen neuen Lebenszyklus.

## Vier Augen

- Der Reviewer muss sich vom Autor unterscheiden.
- Der Approver muss sich von Autor und Reviewer unterscheiden.
- Veröffentlichen und Zurückziehen darf jeder Akteur.

Akteursnamen sind explizite CLI-Werte oder `PG_ACTOR`. Sie sind administrative
Identitäten, keine Endnutzer-Identitäten. In einem GitOps-Flow bilde sie auf den Git-
Autor/Approver ab und schütze das Ledger mit CODEOWNERS und Branch Protection.

## Ledger

Das Standard-Ledger ist `<bundle>.lifecycle.json`; überschreibbar mit `--ledger`.

```json
{
  "schemaVersion": 1,
  "records": [
    {
      "bundleHash": "<sha256 of the bundle file>",
      "ruleIds": ["550e8400-e29b-41d4-a716-446655440000"],
      "action": "draft",
      "state": "draft",
      "actor": "alice",
      "at": 1795730000000,
      "prevHash": "GENESIS",
      "hash": "<sha256 of this record>"
    }
  ]
}
```

Jeder Datensatz enthält nur den Bundle-Hash, Regel-IDs, Aktion, Zustand, Akteur,
Zeitstempel und Ketten-Hashes. Patterns, Ersetzungen, Prompts und Nutzerinhalte
gelangen nie ins Ledger.

Der Bundle-Hash gilt über die exakten Datei-Bytes. Ein Zeichen in den
Regeln zu ändern, startet einen neuen Lebenszyklus und entwertet alle früheren Freigaben. Das ist die
wichtige Eigenschaft: Freigaben können nicht auf andere Inhalte übertragen werden.

Die Datensätze sind hash-verkettet. `rules verify-ledger` berechnet jeden Hash neu und prüft
die Previous-Hash-Verknüpfung, sodass ein bearbeiteter Akteur, Zustand, Zeitstempel oder eine Regel-ID
erkannt wird. Das Ledger selbst ist eine Datei; die Git-Historie oder dein Dokumentenstore ist der
externe Anchor.

## Befehle

```bash
npm run build:admin

# Autor
npm run admin -- rules draft rules.json --actor alice

# Reviewer (muss sich von alice unterscheiden)
npm run admin -- rules review rules.json --actor bob

# Approver (muss sich von alice und bob unterscheiden)
npm run admin -- rules approve rules.json --actor carol

# Verteilung
npm run admin -- rules publish rules.json --actor dave

# Status und Audit
npm run admin -- rules status rules.json
npm run admin -- rules verify-ledger rules.json

# End of Life
npm run admin -- rules retire rules.json --actor eve
```

Alle Befehle akzeptieren `--json`. Exit-Codes sind `0` Erfolg, `1` abgelehnter
Übergang oder ungültiges Ledger, `2` Nutzung oder I/O.

Das Bundle selbst wird zuerst mit demselben Schema und denselben RE2-Prüfungen wie der
Host validiert. Ein Bundle, das die Validierung nicht besteht, kann den Lebenszyklus nicht betreten.

## Verteilung

Veröffentlichen signiert oder deployt das Bundle nicht. Die nächsten Schritte bleiben explizit:

1. `rules publish` markiert den exakten Inhalt als freigegeben.
2. Mit `rules:sign` / `cmd/sign-rules` und dem Regel-Schlüssel signieren.
3. Das signierte Bundle über Intune/NMH deployen.
4. Signiertes Bundle und Ledger gemeinsam im Change-Record aufbewahren.

Diese Trennung erlaubt einem Reviewer, Inhalt freizugeben, ohne den Signing-Key zu besitzen.

## Grenzen

- Akteursnamen sind selbst angegeben; die CLI ist kein Identity Provider. Nutze Git-
  Identität, SSO-gestützte CI oder Code-Owner-Durchsetzung für echte Zuordnung.
- Das Ledger ist per Konvention append-only, nicht per Storage. Die Hash-Kette
  erkennt Edits und Umsortierung, aber ein Writer, der die ganze Kette umschreibt, kann
  eine konsistente Historie fälschen, es sei denn der Ledger-Head wird extern geanchort.
- Es gibt keinen Ablauf und kein automatisches Zurückziehen. Explizit zurückziehen.
- Der Lebenszyklus ist eine Kontrolle vor der Verteilung. Die Extension prüft nicht das
  Ledger; sie prüft die Signatur und den Bundle-Inhalt.
- Ein Akteur kann über verschiedene Bundles mehrere Rollen halten; die Trennung wird
  pro Übergang erzwungen, nicht global.

## Tests

- `tests/shared/rule-lifecycle.test.ts` — voller Flow, vier Augen, State Machine,
  ungültige Akteure/IDs/Hashes, Tamper-Erkennung, Ledger-Parsing.
- `npm run admin:smoke` — draft/review/approve/publish/retire, Ablehnung der
  Selbstfreigabe, Ledger-Verifikation und Tamper-Ablehnung mit dem Beispiel-Bundle.
