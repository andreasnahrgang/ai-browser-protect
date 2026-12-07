<!-- doc-face: evidence -->
# Signed policy bundles

A signed policy bundle lets an administrator deliver managed settings without
trusting the browser profile's local storage. The native host verifies an
Ed25519 signature over the exact bundle bytes, checks the key ID, expiry, and
rollback counter, and only then returns the policy to the extension.

This is A5 (#30). It is separate from signing rule bundles (B4) and from the
admin CLI's out-of-band policy signature helpers.

## Bundle format

```json
{
  "schemaVersion": 1,
  "policyVersion": 7,
  "issuedAt": 1795730000000,
  "expiresAt": 1798322000000,
  "rollbackCounter": 12,
  "policy": {
    "enabled": true,
    "failClosed": true,
    "companySecrets": { "enabled": true }
  }
}
```

| Field | Meaning |
|---|---|
| `schemaVersion` | Bundle schema, currently `1` |
| `policyVersion` | Monotonic policy version, at least 1 |
| `issuedAt` / `expiresAt` | Epoch milliseconds; expiry must be after issue |
| `rollbackCounter` | Monotonic counter used to reject older bundles |
| `policy` | Flat Chrome managed-policy object, validated by the extension |

The detached signature file is `<bundle>.sig` in the key-aware format:

```
PG-SIG-1 <keyId> <base64 Ed25519 signature>
```

`keyId` is the first 16 bytes of SHA-256(raw public key), hex encoded. A bare
base64 signature is accepted as the legacy format.

## Delivery

The host reads `policy.json` and `policy.json.sig` from the same install
directory as the rules file:

| Platform | Default path |
|---|---|
| Windows | `%ProgramData%\PrivacyGuardrail\policy.json` |
| Other | `$ProgramData/PrivacyGuardrail/policy.json` (or `PG_POLICY_PATH`) |

The public keys are compiled into the host, not read from the policy directory:

```powershell
$env:PG_POLICY_PUBLIC_KEYS = "<old base64>,<new base64>"
./build-intune.ps1 -Version 1.2.0
```

`PG_POLICY_PUBLIC_KEY` remains available for one key. If a key is malformed, the
host fails closed. A build without a policy key is a development build and
accepts unsigned bundles; production packages must embed at least one key.

## Verification

The host `GET_POLICY` request performs these checks in order:

1. Parse the bundle and enforce the schema, version, timestamps, counter, and
   policy-object size (256 KiB).
2. Verify the detached signature against the trusted policy key ring; an
   unknown key ID or a tampered file is rejected.
3. Reject an expired bundle.
4. Reject `rollbackCounter` below the `lastRollbackCounter` sent by the
   extension.

The response carries `policy`, `policyVersion`, `policyIssuedAt`,
`policyExpiresAt`, `policyRollbackCounter`, `policyKeyId`,
`policySignatureValid`, and `policySignatureRequired`.

The extension validates the returned policy with the same
`validateManagedPolicy` code as Chrome managed storage, re-checks expiry and
counter, and stores the bundle only after acceptance. A rejected update leaves
the last verified bundle in place.

## Precedence and application

| Source | Precedence |
|---|---|
| Chrome managed policy (`chrome.storage.managed`) | Highest |
| Verified signed policy bundle | Middle |
| Local settings | Lowest |

A signed bundle is applied when no Chrome managed policy is active. Policy
fields are locked in the UI and `saveSettings` refuses to override them. If
both sources exist, Chrome managed policy wins; remove it to let the signed
bundle take effect.

The extension syncs the bundle at install, browser start, and every 60 minutes.
A changed bundle triggers the same settings broadcast as a Chrome managed-policy
change. An expired bundle is ignored and local settings apply again.

## Rollback protection

The extension stores the last accepted `rollbackCounter` next to the bundle in
`chrome.storage.local`. A lower counter is rejected by both the host and the
extension.

This is best-effort: a local user who can rewrite extension storage can also
reset the counter. The same trust boundary applies to any endpoint-side policy
cache. The signed bundle prevents forged policy content; it does not make a
compromised profile trustworthy.

## Creating a bundle

Use the admin CLI:

```bash
npm run build:admin

npm run admin -- bundle policy.json \
  --version 7 \
  --expires 2027-01-31T00:00:00Z \
  --counter 12 \
  --out policy.bundle.json

export PG_POLICY_SIGNING_KEY="<base64 seed>"
npm run admin -- sign policy.bundle.json

export PG_POLICY_PUBLIC_KEY="<base64 public key>"
npm run admin -- verify-bundle policy.bundle.json --last-counter 11
```

`verify-bundle` checks the envelope, policy validation, expiry, counter, and
signature. It exits 1 for an expired bundle, a rollback, an invalid policy, or a
bad signature.

## Limits

- **No revocation list.** Rotate keys by rebuilding the host with the new ring;
  an old bundle remains valid until it expires or the key is removed.
- **Local clock.** Expiry uses the endpoint clock. A badly skewed clock can
  reject a valid bundle or accept one slightly longer.
- **One active bundle.** There is no staged rollout or multi-tenant selection.
- **Chrome managed policy wins.** Signed bundles are not a replacement for
  enrollment policy when both are present.
- **The host must be installed.** A browser-only build cannot fetch a signed
  bundle.
- **Unsigned development builds** accept bundles when no policy key is embedded.
  Production packaging must set the key.

## Tests

- `native-messaging-host/policy/policy_test.go` — envelope validation, expiry,
  policy type/size, rollback.
- `native-messaging-host/policy_test.go` — `GET_POLICY` success, tamper, expiry,
  rollback, unknown key, missing file, unsigned development mode.
- `tests/shared/signed-policy.test.ts` — parse, expiry, rollback, state
  selection, Chrome precedence.
- `tests/background/signed-policy-sync.test.ts` — apply, rollback, expiry,
  signature requirement, removal, host unavailable.
- `tests/shared/storage.test.ts` — signed policy application, Chrome
  precedence, expiry, locked fields.
- `npm run admin:smoke` — bundle, sign, verify, rollback and expiry rejection.
