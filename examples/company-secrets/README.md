# Company Secrets Concept Rules

Beispielregeln für organisatorische Geschäftsgeheimnisse (Company Secrets) im
Inline-Format der Managed Policy (`companySecrets.rules`). Alle Regeln sind
synthetisch, nutzen `entityType: CUSTOM_SECRET`, `severity`, `context` und
optional `allowlist`.

## Stufen

| Datei | Inhalt |
|---|---|
| `concepts-core10.rules.json` | Die ersten 10 Kernregeln (Finanzen, Kunden, Preisgestaltung, M&A, Strategie) |
| `concepts-extended20.rules.json` | Alle 20 Regeln: Kernregeln plus operative, technische und personelle Geheimnisse |
| `corpus.json` | 20 Leak-Beispielsätze mit erwarteter Regel-ID und 20 saubere Geschäftstexte, die keine Regel auslösen dürfen |

## Deployment

Die Regeln werden inline über die Managed Policy im Feld
`companySecrets.rules` verteilt (`source: "intune"`, `version: 1`,
`priority` 100–200). Die Regeln enthalten keine Mindestversion-Floor-Logik der
Signaturprüfung; `context` und `allowlist` werden von Extension-Builds ab 0.6.0
ausgewertet. Das Insert-Text-Verhalten bleibt labelbasiert; `replacementTemplate`
ist ein Uppercase-Token und dokumentiert die vorgesehene Kategorie.

Eine signierte Pack-Variante (v2-Pack mit `packId`, `keyId` und
`pack.json.sig`) ist nicht Teil dieses Beispiels. Dafür wird der
Offline-Signing-Key des Release Engineering benötigt; er wird getrennt vom
Extension-Key verwaltet.

## Severity-Mapping

| Severity | Verhalten im Review-Overlay |
|---|---|
| `high` | Match wird im Overlay vorausgewählt und gesperrt (Overlay-Lock) |
| `medium` | Review durch die nutzende Person |
| `low` | Review durch die nutzende Person |

## Prüfung

```bash
npm run check:company-concepts
npx jest --config jest.config.js tests/scripts/eval-company-concepts.test.js
```

Der Gate prüft beide Regeldateien strukturell, verlangt für jede Regel ein
passendes positives und ein nicht passendes negatives Korpusbeispiel und bricht
ab, sobald ein sauberer Satz eine Regel auslöst (FP) oder ein Leak-Satz seine
erwartete Regel verfehlt (FN).
