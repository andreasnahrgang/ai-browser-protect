<!-- doc-face: evidence -->
# Policy admin CLI

`scripts/admin-cli.ts` is the operator entry point for managed policy. It
validates with the same code the extension uses, signs and verifies a detached
policy signature, produces a redacted diff, and simulates the effective
settings and company rules against a synthetic corpus.

## Commands

```bash
npm run build:admin
npm run admin -- validate examples/sample-tenant/policy.json
npm run admin -- diff examples/sample-tenant/policy.json examples/sample-tenant/policy-next.json
npm run admin -- simulate examples/sample-tenant/policy.json --corpus examples/sample-tenant/corpus
```

| Command | Purpose |
|---|---|
| `validate <policy.json>` | Validate every managed-policy key with `validateManagedPolicy` |
| `bundle <policy.json>` | Build a signed-policy envelope with version, expiry, and counter |
| `sign <policy.json\|bundle.json>` | Write `PG-SIG-1 <keyId> <signature>` to `<file>.sig` |
| `verify <policy.json\|bundle.json>` | Verify a detached signature against a public key |
| `verify-bundle <bundle.json>` | Verify envelope, policy, expiry, counter, and signature |
| `diff <old> <new>` | Structural diff, redacted by default |
| `simulate <policy.json>` | Effective settings plus a company-rule dry run |
| `rules <action> <bundle>` | draft/review/approve/publish/retire, or status/verify-ledger |

Common flags: `--json`, `--help`. Command-specific flags:

| Flag | Used by | Meaning |
|---|---|---|
| `--out <path>` | `sign` | Signature path, default `<policy>.sig` |
| `--sig <path>` | `verify` | Signature input path |
| `--key <base64>` | `sign` | Ed25519 seed; default `PG_POLICY_SIGNING_KEY` |
| `--public-key <base64>` | `verify` | Ed25519 public key; default `PG_POLICY_PUBLIC_KEY` |
| `--corpus <path>` | `simulate` | `.txt` file or directory |
| `--show-values` | `diff` | Include non-sensitive scalar values |
| `--version <n>` | `bundle` | Policy version |
| `--expires <iso\|epoch-ms>` | `bundle` | Expiry, required |
| `--issued <iso\|epoch-ms>` | `bundle` | Issue time, default now |
| `--counter <n>` | `bundle` | Rollback counter, required |
| `--last-counter <n>` | `verify-bundle` | Reject a bundle below this counter |
| `--actor <name>` | `rules` transitions | Actor identity (or `PG_ACTOR`) |
| `--ledger <path>` | `rules` | Lifecycle ledger, default `<bundle>.lifecycle.json` |

Exit codes: `0` pass, `1` validation or signature failure, `2` usage or I/O.

## Validation

Validation is the extension's own validator, not a copy:

- unknown policy keys are errors,
- types, enums, numeric ranges, and `companySecrets` nesting are checked,
- company rules are checked for ID, RE2-safe pattern, entity type, replacement,
  priority, source, version, and metadata.

The output lists the locked field names. `--json` is suitable for CI.

## Diff and redaction

The default diff never prints values. It reports added, removed, and changed
paths, plus the value types. Company rules are compared by rule ID and field
name; a changed pattern or replacement is reported as `value redacted`, never
printed. Allow/block/curated lists are reported as a length change, not as
entries.

`--show-values` includes values only for non-sensitive scalar paths. Lists,
rule patterns, replacement templates, and URL lists remain redacted.

## Simulation

`simulate` merges the policy over the local defaults with the same
`applyManagedPolicy` function as the extension and shows:

- protection, `failClosed`, replacement mode, NER provider,
- allow/block/curated list counts,
- enabled detection groups,
- company-rule totals and per-rule match counts on the corpus,
- validation errors.

The company-rule dry run uses JavaScript `RegExp` **after** the RE2-subset
safety check. The Rust matcher and the Go host remain authoritative. For exact
RE2 behaviour use:

```bash
npm run rules:validate -- -in native-messaging-host/company-secrets.json -corpus native-messaging-host/testdata/dry-run-corpus
```

## Signing

Policy signatures use the same key-aware envelope as rule signatures:

```
PG-SIG-1 <keyId> <base64 Ed25519 signature>
```

`keyId` is the first 16 bytes of SHA-256(raw public key), hex encoded. The
private seed is a 32-byte base64 value. The signature covers the exact policy
file bytes.

Policy bundles are enforced by the extension: the native host verifies the
signature, key ID, expiry, and rollback counter, and the extension applies the
policy only when no Chrome managed policy is active. See
`docs/security/signed-policy.md`.

The CLI's `sign` and `verify` commands remain useful for out-of-band exchange;
`verify-bundle` additionally checks the envelope and policy.

The command uses a policy-specific key:

```bash
export PG_POLICY_SIGNING_KEY="<base64 seed>"
npm run admin -- sign policy.json

export PG_POLICY_PUBLIC_KEY="<base64 public key>"
npm run admin -- verify policy.json
```

Key IDs and seeds are not written to the repository. Rotate policy keys with the
same overlap pattern as rule keys: trust old and new, re-sign, then remove the
old key from the verification configuration.

## Rule lifecycle

The `rules` subcommands enforce `draft → review → approve → publish → retire`
with a hash-chained ledger and four eyes. See
`docs/security/rule-lifecycle.md` for the state machine, actor rules, and
limits.

```bash
npm run admin -- rules draft examples/sample-tenant/rules.json --actor alice
npm run admin -- rules review examples/sample-tenant/rules.json --actor bob
npm run admin -- rules approve examples/sample-tenant/rules.json --actor carol
npm run admin -- rules publish examples/sample-tenant/rules.json --actor dave
npm run admin -- rules verify-ledger examples/sample-tenant/rules.json
```

## Sample tenant

`examples/sample-tenant/` contains:

| File | Purpose |
|---|---|
| `policy.json` | Baseline with four company rules |
| `policy-next.json` | Adds a rule, disables one, changes priority/sync/confidence |
| `policy-kill-switch.json` | Emergency policy that disables protection |
| `corpus/*.txt` | Synthetic texts for the simulator |

`npm run admin:smoke` builds the CLI, validates the baseline, diffs both
versions, and simulates against the corpus. CI runs the same command.

## Limits

- The policy format is the flat Chrome managed-policy object, not an envelope.
- The simulator does not run the WASM detector; it shows policy effects and
  company-rule matches only.
- The JavaScript rule dry run is an approximation of the Rust matcher.
- The diff reports paths and types, not values, by default. That is deliberate:
  policy files can contain internal hostnames.
- No policy signature verification in the extension until A5.

## Tests

- `tests/shared/admin-policy.test.ts` — validation, redacted diff, list length
  handling, rule field diff, simulation, invalid rules.
- `npm run admin:smoke` — compiled CLI over the sample tenant, plus
  sign/verify/tamper and bundle/sign/verify/rollback/expiry smoke tests with a
  test-only key.
- CI runs the smoke command in `validate:ci`.
