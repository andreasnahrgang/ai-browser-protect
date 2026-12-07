<!-- doc-face: evidence -->
# Custom entity types for company rules

A company rule can carry a custom label so operators see `EMPLOYEE_ID` or
`CONTRACT_ID` instead of the generic `CUSTOM_SECRET`. The label runs through
the rule bundle, the Rust matcher, the review overlay, placeholders, and local
diagnostics.

## Rule format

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

Rules:

- `customEntityType` is optional.
- It requires `entityType: "CUSTOM_SECRET"`. Any other entity type is rejected.
- The label must match `^[A-Z][A-Z0-9_]{1,31}$`.
- Built-in names and the four company types are reserved: `PERSON`, `EMAIL`,
  `PHONE`, `CREDIT_CARD`, `SSN`, `IBAN`, `IP_ADDRESS`, `LOCATION`,
  `ORGANIZATION`, `ADDRESS`, `URL`, `USERNAME`, `PASSWORD`, `BANK_ACCOUNT`,
  `DATE`, `MISC`, `PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`, `CUSTOM_SECRET`.
- The same label can be used by multiple rules; hits are counted per rule ID,
  not per label.

Validation exists in the extension bundle validator, managed-policy
validation, JSON schema, the Go native host, and the Rust matcher input.

## End-to-end behavior

| Layer | Behavior |
|---|---|
| Rust matcher | Span keeps `entity_type: CUSTOM_SECRET` and adds `custom_entity_type: EMPLOYEE_ID` |
| Placeholder | `[EMPLOYEE_ID_3]`, matched by the placeholder regex (letters, digits, underscore) |
| Review overlay | Highlight title and a small custom-type badge show the label |
| Diagnostics | Rule table shows the custom label instead of `CUSTOM_SECRET` |
| Vault | The record stays under `CUSTOM_SECRET`; the placeholder is custom |

The underlying detection category deliberately stays `CUSTOM_SECRET`. This
keeps confidence thresholds, category groups, highlighting, and vault keys
stable. A custom label is a presentation and operator label, not a new
detector class.

## Placeholder and restoration

Placeholders are generated from the effective label:

```text
[EMPLOYEE_ID_1]
[CONTRACT_ID_1]
```

The placeholder regex and variant resolver accept digits in the label, so
`[A1_1]` restores as well as `[EMPLOYEE_ID_1]`. Restoration uses the stored
placeholder mapping; changing a label later does not rewrite existing records.

## Limits

- Only company rules can define custom labels. Built-in detectors keep their
  fixed categories.
- A custom label does not create a new threshold slider or allow/block-list
  category; both remain `CUSTOM_SECRET`.
- Labels are not arbitrary free text. They are identifiers, capped at 32
  characters, with no spaces or punctuation.
- A label change is a rule change and requires the normal lifecycle and
  signing flow.
- Diagnostics show the label but never the pattern or replacement.

## Tests

- `tests/shared/custom-entity-types.test.ts` — label validation and effective
  labels.
- `tests/shared/company-rule-bundle.test.ts` — custom label accepted on
  `CUSTOM_SECRET`, rejected on other types, reserved names rejected.
- `tests/shared/managed-policy.test.ts` — managed-policy validation.
- `tests/shared/rule-diagnostics.test.ts` — custom label in diagnostics.
- `native-messaging-host/rules/validation.go` + `rules_test.go` — Go host
  validation.
- `crate/src/regex_recognizers.rs` — span carries the custom label.
- `schemas/managed-policy.json` — schema pattern.
