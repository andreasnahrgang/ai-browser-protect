<!-- doc-face: evidence -->
# Rule lifecycle and four eyes

Company-rule changes can silence detection, so a single person must not be able
to publish them alone. The admin CLI enforces a `draft → review → approve →
publish → retire` lifecycle with a hash-chained ledger and a four-eyes rule.

## States

| State | Meaning |
|---|---|
| `draft` | The author proposes this exact bundle |
| `review` | A different person reviewed it |
| `approved` | A third person approved it |
| `published` | It may be distributed and signed |
| `retired` | It is no longer valid for new deployments |

Transitions are strict: review requires draft, approve requires review, publish
requires approved, and retire requires published. A published bundle cannot be
drafted again; change the rules and start a new lifecycle.

## Four eyes

- The reviewer must differ from the author.
- The approver must differ from both the author and the reviewer.
- Publishing and retiring may be done by any actor.

Actor names are explicit CLI values or `PG_ACTOR`. They are administrative
identities, not end-user identities. In a GitOps flow, map them to the Git
author/approver and protect the ledger with CODEOWNERS and branch protection.

## Ledger

The default ledger is `<bundle>.lifecycle.json`; override with `--ledger`.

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

Every record contains only the bundle hash, rule IDs, action, state, actor,
timestamp, and chain hashes. Patterns, replacements, prompts, and user content
never enter the ledger.

The bundle hash is over the exact file bytes. Changing one character in the
rules starts a new lifecycle and invalidates all earlier approvals. This is the
important property: approvals cannot be carried over to different content.

Records are hash-chained. `rules verify-ledger` recomputes every hash and checks
the previous-hash link, so an edited actor, state, timestamp, or rule ID is
detected. The ledger itself is a file; Git history or your document store is the
external anchor.

## Commands

```bash
npm run build:admin

# author
npm run admin -- rules draft rules.json --actor alice

# reviewer (must differ from alice)
npm run admin -- rules review rules.json --actor bob

# approver (must differ from alice and bob)
npm run admin -- rules approve rules.json --actor carol

# distribution
npm run admin -- rules publish rules.json --actor dave

# status and audit
npm run admin -- rules status rules.json
npm run admin -- rules verify-ledger rules.json

# end of life
npm run admin -- rules retire rules.json --actor eve
```

All commands accept `--json`. Exit codes are `0` success, `1` rejected
transition or invalid ledger, `2` usage or I/O.

The bundle itself is validated first with the same schema and RE2 checks as the
host. A bundle that fails validation cannot enter the lifecycle.

## Distribution

Publishing does not sign or deploy the bundle. The next steps remain explicit:

1. `rules publish` marks the exact content approved.
2. Sign it with `rules:sign` / `cmd/sign-rules` using the rule key.
3. Deploy the signed bundle through Intune/NMH.
4. Keep the signed bundle and ledger together in the change record.

This separation lets a reviewer approve content without holding the signing key.

## Limits

- Actor names are self-asserted; the CLI is not an identity provider. Use Git
  identity, SSO-backed CI, or code-owner enforcement for real attribution.
- The ledger is append-only by convention, not by storage. The hash chain
  detects edits and reordering, but a writer who rewrites the whole chain can
  forge a consistent history unless the ledger head is anchored externally.
- There is no expiry or automatic retirement. Retire explicitly.
- Lifecycle is a pre-distribution control. The extension does not check the
  ledger; it checks the signature and the bundle contents.
- One actor can hold multiple roles across different bundles; separation is
  enforced per transition, not globally.

## Tests

- `tests/shared/rule-lifecycle.test.ts` — full flow, four eyes, state machine,
  invalid actors/IDs/hashes, tamper detection, ledger parsing.
- `npm run admin:smoke` — draft/review/approve/publish/retire, self-approval
  rejection, ledger verification, and tamper rejection with the sample bundle.
