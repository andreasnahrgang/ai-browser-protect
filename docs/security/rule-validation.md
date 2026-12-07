<!-- doc-face: evidence -->
# Company rule validation and dry run

Rule authors need to find broken or conflicting rules before a bundle reaches a
tenant. The validation CLI applies the same schema and the same RE2 engine as
the native host, then runs the enabled rules over a synthetic corpus.

## What it checks

Validation is strict and whole-bundle:

- schema version 2, with v1 (`0` or missing) migrated in memory; newer versions
  are rejected,
- at most 5,000 rules,
- rule IDs are UUIDs and unique,
- no two rules share the same pattern and entity type,
- pattern is present, at most 2,048 bytes, and compiles as RE2,
- entity type is one of `PROJECT_CODE`, `TICKET_ID`, `INTERNAL_REF`,
  `CUSTOM_SECRET`,
- replacement template is present and at most 256 bytes,
- priority is 100–200,
- source is `intune`, version is at least 1,
- optional `description` is at most 500 characters, `tags` at most 20 strings
  of 64 characters.

Disabled rules are validated too, so enabling one later cannot surface a latent
error. A valid disabled rule is counted as disabled, not applied.

## Dry run and conflicts

The CLI runs every enabled rule over each corpus text. It reports:

| Finding | Severity | Meaning |
|---|---|---|
| `overlap-conflict` | error | Two rules with the same priority overlap and produce different entity types or replacements |
| `overlap-duplicate` | warning | Two rules overlap and produce the same entity type and replacement |
| `overlap-priority` | warning | Two rules overlap and the higher priority wins deterministically |

Overlaps are reported once per rule pair and corpus text. Matched text, pattern
content, and corpus content are never printed; the report contains rule IDs,
offsets, corpus file names, and fixed metadata only.

A conflict is not automatically a bug. A broad rule and a specific rule can
overlap intentionally; the warning makes the precedence visible. Same-priority
rules that disagree are errors because the outcome depends on sort order rather
than on an explicit decision.

## Usage

```bash
# from the repository root
npm run rules:validate -- -in company-secrets.json

# from native-messaging-host/
go run ./cmd/validate-rules -in company-secrets.json

# custom corpus file or directory
go run ./cmd/validate-rules -in company-secrets.json -corpus testdata/dry-run-corpus
```

Flags:

| Flag | Default | Meaning |
|---|---|---|
| `-in` | required | Rule bundle path |
| `-corpus` | `testdata/dry-run-corpus` | A `.txt` file or a directory of `.txt` files |
| `-json` | off | Machine-readable report |
| `-strict` | off | Treat warnings as failures |
| `-max-conflicts` | 20 | Cap reported conflicts |

Exit codes: `0` pass, `1` validation or conflict failure, `2` usage or I/O
error.

The repository corpus in `native-messaging-host/testdata/dry-run-corpus/` is
synthetic and matches the sample rules. Replace it with tenant-shaped synthetic
text for a real dry run; never commit real company data or real personal data.

## JSON report

```json
{
  "input": "company-secrets.json",
  "schemaVersion": 2,
  "enabled": 4,
  "disabled": 0,
  "errors": [],
  "corpusTexts": 5,
  "matches": 8,
  "conflicts": [],
  "result": "pass"
}
```

`errors` and `conflicts` explain a `fail` result. The same shape is stable for
CI parsing.

## Limits

- **No signature verification.** The CLI is a separate binary and does not
  embed the host's public key. The native host verifies the Ed25519 signature
  at load time; sign the bundle with `cmd/sign-rules` before publishing.
- **The corpus is not a benchmark.** It proves that rules compile and shows
  overlaps on the supplied text. It does not estimate false positives or false
  negatives in production.
- **Dry-run matches use Go's RE2 engine**, which is the same engine family as
  the Rust matcher. A rule that compiles in Go is expected to compile in Rust;
  the host still rejects the whole bundle if Rust disagrees.
- **No semantic review.** A rule can be valid and still detect the wrong thing.

## Tests

- `native-messaging-host/rules/validation_test.go` — schema migration, limits,
  duplicate IDs and detection keys, disabled rules, metadata.
- `native-messaging-host/rules/conflicts_test.go` — error, duplicate, priority,
  no-overlap, and cap behavior.
- `native-messaging-host/cmd/validate-rules/main_test.go` — exit codes, text
  output, strict mode, JSON report.
- CI runs the CLI against `company-secrets.json` and the repository corpus.
