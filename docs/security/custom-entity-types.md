<!-- doc-face: evidence -->
# Custom-Entity-Typen für Firmenregeln

Eine Firmenregel kann ein Custom-Label tragen, damit Operatoren `EMPLOYEE_ID` oder
`CONTRACT_ID` statt des generischen `CUSTOM_SECRET` sehen. Das Label läuft durch
das Regel-Bundle, den Rust-Matcher, das Review-Overlay, die Platzhalter und die lokale
Diagnose.

## Regelformat

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "pattern": "EMP-\\d{6}",
  "entityType": "CUSTOM_SECRET",
  "customEntityType": "EMPLOYEE_ID",
  "replacementTemplate": "ANON_EMPLOYEE_$1",
  "priority": 150,
  "enabled": true,
  "source": "intune",
  "version": 1
}
```

Regeln:

- `customEntityType` ist optional.
- Es erfordert `entityType: "CUSTOM_SECRET"`. Jeder andere Entity-Typ wird abgelehnt.
- Das Label muss `^[A-Z][A-Z0-9_]{1,31}$` entsprechen.
- Eingebaute Namen und die vier Firmen-Typen sind reserviert: `PERSON`, `EMAIL`,
  `PHONE`, `CREDIT_CARD`, `SSN`, `IBAN`, `IP_ADDRESS`, `LOCATION`,
  `ORGANIZATION`, `ADDRESS`, `URL`, `USERNAME`, `PASSWORD`, `BANK_ACCOUNT`,
  `DATE`, `MISC`, `PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`, `CUSTOM_SECRET`.
- Dasselbe Label kann von mehreren Regeln genutzt werden; Treffer werden pro Regel-ID gezählt,
  nicht pro Label.

Die Validierung existiert im Bundle-Validator der Extension, in der Managed-Policy-
Validierung, im JSON-Schema, im Go-Native-Host und in der Rust-Matcher-Eingabe.

## Ende-zu-Ende-Verhalten

| Ebene | Verhalten |
|---|---|
| Rust-Matcher | Span behält `entity_type: CUSTOM_SECRET` und ergänzt `custom_entity_type: EMPLOYEE_ID` |
| Platzhalter | `[EMPLOYEE_ID_3]`, gematcht durch die Platzhalter-Regex (Buchstaben, Ziffern, Unterstrich) |
| Review-Overlay | Highlight-Titel und ein kleines Custom-Type-Badge zeigen das Label |
| Diagnose | Regeltabelle zeigt das Custom-Label statt `CUSTOM_SECRET` |
| Vault | Der Datensatz bleibt unter `CUSTOM_SECRET`; der Platzhalter ist custom |

Die zugrunde liegende Detektionskategorie bleibt bewusst `CUSTOM_SECRET`. Das
hält Confidence-Schwellen, Kategoriegruppen, Highlighting und Vault-Keys
stabil. Ein Custom-Label ist ein Präsentations- und Operator-Label, keine neue
Detektor-Klasse.

## Platzhalter und Wiederherstellung

Platzhalter werden aus dem effektiven Label erzeugt:

```text
[EMPLOYEE_ID_1]
[CONTRACT_ID_1]
```

Die Platzhalter-Regex und der Variant-Resolver akzeptieren Ziffern im Label, daher
wird `[A1_1]` ebenso wiederhergestellt wie `[EMPLOYEE_ID_1]`. Die Wiederherstellung nutzt das gespeicherte
Platzhalter-Mapping; eine spätere Label-Änderung schreibt bestehende Datensätze nicht um.

## Grenzen

- Nur Firmenregeln können Custom-Labels definieren. Eingebaute Detektoren behalten ihre
  festen Kategorien.
- Ein Custom-Label erzeugt keinen neuen Threshold-Slider oder Allow-/Block-List-
  Kategorie; beides bleibt `CUSTOM_SECRET`.
- Labels sind kein beliebiger Freitext. Sie sind Identifikatoren, auf 32
  Zeichen begrenzt, ohne Leerzeichen oder Satzzeichen.
- Eine Label-Änderung ist eine Regeländerung und erfordert den normalen Lebenszyklus und
  Signing-Flow.
- Die Diagnose zeigt das Label, aber nie das Pattern oder die Ersetzung.

## Tests

- `tests/shared/custom-entity-types.test.ts` — Label-Validierung und effektive
  Labels.
- `tests/shared/company-rule-bundle.test.ts` — Custom-Label auf
  `CUSTOM_SECRET` akzeptiert, auf anderen Typen abgelehnt, reservierte Namen abgelehnt.
- `tests/shared/managed-policy.test.ts` — Managed-Policy-Validierung.
- `tests/shared/rule-diagnostics.test.ts` — Custom-Label in der Diagnose.
- `native-messaging-host/rules/validation.go` + `rules_test.go` — Validierung des Go-Host.
- `crate/src/regex_recognizers.rs` — Span trägt das Custom-Label.
- `schemas/managed-policy.json` — Schema-Pattern.
