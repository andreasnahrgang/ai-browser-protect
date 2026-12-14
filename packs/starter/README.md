# Company Secrets starter pack

The reference artifact for the v2 pack contract. It is deliberately generic:
every rule describes an identifier shape that many organizations use, and no
rule contains a customer name, tenant ID, project, or real credential.

## Delivery policy

- **Consumer install:** the extension does not bundle or activate this pack.
- **Managed install:** the native host reads the installed
  `%ProgramData%\PrivacyGuardrail\company-secrets.json` and its `.sig`. The
  starter pack is the package's default source for that pair.
- **Tenant packs:** organization-specific rules belong in a tenant pack and
  must not enter this repository.
- **Baseline concept rules:** this pack stays at exactly 10 identifier rules;
  the CI gate enforces the count. The 20 concept baseline rules are not part of
  this pack; they ship as inline managed-policy examples under
  `examples/company-secrets/` and are selected with `companySecrets.baseline`.
  A signed concept pack is not available yet.

## Rules

| Rule | Entity type | Matches | Severity |
|------|-------------|---------|----------|
| `project-code` | `PROJECT_CODE` | `PRJ-ALPHA-2026`, `PRJ-X1` | high |
| `ticket-id` | `TICKET_ID` | `INC-1045821`, `CHG-2048` | medium |
| `internal-reference` | `INTERNAL_REF` | `SPEC-1042`, `WIKI-ONBOARDING` | low |
| `employee-id` | `INTERNAL_REF` | `EMP-004821` | high |
| `cost-centre` | `INTERNAL_REF` | `CC-EU42`, `COST-DE01` | medium |
| `customer-account` | `INTERNAL_REF` | `CUST-882134`, `CLIENT-100200300` | high |
| `invoice-number` | `INTERNAL_REF` | `INV-2026-00418`, `INV-1045821` | medium |
| `contract-id` | `INTERNAL_REF` | `CTR-2026-00418`, `CONTRACT-2025-991` | high |
| `asset-tag` | `INTERNAL_REF` | `AST-LT0042`, `AT-DE7X9K` | low |
| `licence-key` | `CUSTOM_SECRET` | `LIC-A1B2-C3D4-E5F6` | high |

Every rule carries positive and negative examples. `npm run check:company-packs`
validates the structure, the ten-enabled-rule policy, the documented limits, and
the signature.

## Using the pack

Install the pair where the native host reads it:

```
%ProgramData%\PrivacyGuardrail\company-secrets.json
%ProgramData%\PrivacyGuardrail\company-secrets.json.sig
```

and the signing key in the trust root:

```
%ProgramData%\PrivacyGuardrail\trusted-keys\<keyId>.pub
```

`keyId` is the fingerprint of that public key, not its file name. The repository
ships the matching public key in
[`native-messaging-host/trusted-keys/`](../../native-messaging-host/trusted-keys/README.md)
named `<keyId>.pub`. The private key is not in the repository; custody is
described in
[the pack lifecycle doc](../../docs/developer/company-secrets-packs.md).

## Re-signing with an operator key

1. Generate an Ed25519 key pair in the trusted signing environment.
2. Write the public key to `trusted-keys/<fingerprint>.pub` on every endpoint.
3. Run the signer; it rewrites `keyId` to the new fingerprint before signing:

   ```sh
   node scripts/company-secrets/sign-pack.js \
     packs/starter/company-secrets.json \
     /secure/path/operator-key.pem
   ```

4. Verify with `npm run check:company-packs` (or the host's own verifier) and
   deploy the new pair. The committed signatures and the packaged public key
   then no longer match the pack; replace them in the same change, or keep
   `keyId` and the default key.

## Known false positives

- `project-code` matches any uppercase `PRJ-` token, including test data.
- `ticket-id` matches tracker identifiers in documentation and changelogs.
- `internal-reference` matches generic document and wiki labels.
- `cost-centre` and `asset-tag` use short prefixes that may appear in prose.
- `licence-key` matches placeholder keys that use a real prefix.

Rules are assistive: they reduce accidental disclosure and do not guarantee that
every secret is found.
