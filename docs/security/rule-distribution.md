<!-- doc-face: evidence -->
# Rule distribution and offline grace

Company rules can arrive through three channels. All of them end in the same
validation, signature check, atomic apply, and last-known-good cache. The
extension never fetches rules itself; the optional HTTPS download runs in the
native host.

## Channels

| Channel | How | Signature |
|---|---|---|
| MDM / Chrome managed policy | `companySecrets.rules` inline in managed storage | Not applicable; Chrome managed storage is admin-controlled |
| NMH local file | `%ProgramData%\PrivacyGuardrail\company-secrets.json` plus `.sig` | Ed25519 required in production builds |
| HTTPS | `companySecrets.rulesUrl` + `rulesSignatureUrl`; the NMH fetches both | Ed25519 required; unsigned remote rules are rejected |

Precedence during a sync:

1. Inline managed-policy rules.
2. HTTPS bundle when both URLs are configured and the host verifies it.
3. Local NMH bundle.
4. Cached last-known-good bundle when the source fails.

HTTPS failure does not stop the sync; it falls through to the local host and
then the cache.

### HTTPS configuration

```json
{
  "companySecrets": {
    "enabled": true,
    "rulesUrl": "https://rules.example.com/company-secrets.json",
    "rulesSignatureUrl": "https://rules.example.com/company-secrets.json.sig"
  }
}
```

The host requires an embedded rule signing key for remote delivery. A
development host without a key rejects HTTPS rules. Both URLs must be absolute
`https://` URLs without user information; one without the other is a policy
error.

Host-side limits:

- 10-second request timeout,
- 2 MiB bundle, 4 KiB signature,
- at most three redirects, all HTTPS,
- standard Go TLS certificate validation,
- no custom headers, cookies, or client certificates,
- generic error response; details stay in the host log.

There is no certificate pinning. A TLS-intercepting enterprise proxy must
present a certificate the host trusts.

## Offline grace and last known good

After a successful apply the bundle is cached with `lastSuccessfulSync` under
`companySecretsCache`. When the source fails:

- `fallbackToCache: true` re-applies the cached bundle,
- the sync log records `source: "cache"`,
- the cache is used for at most `maxCacheAgeHours` (default **168 hours = 7
  days**, allowed 1–8,760).

After the window, `applyCachedRules` purges the cache and refuses to re-apply
it. Existing rules may stay active in a running offscreen document until it is
recreated; a fresh browser session starts without them. This is deliberate:
there is no silent "keep stale rules forever" path.

Setting `fallbackToCache: false` disables the cache path entirely. An empty
bundle from a source is a valid instruction to clear the matcher, not a
failure.

## Privacy and network boundary

The extension still makes no network requests for detection, telemetry, or
audit. The only optional rule-related network traffic is the NMH GET of the two
administrator-configured HTTPS URLs. It sends no prompts, responses, PII, rule
patterns, vault data, or identifiers. The endpoints can log the requesting IP
and normal HTTP metadata; choose a customer-controlled endpoint and retention
policy accordingly.

The HTTPS channel is disabled by default. Managed policy or a signed policy
bundle must opt in explicitly.

## Failure behavior

| Condition | Result |
|---|---|
| No source and no cache | Sync succeeds with zero rules |
| HTTPS fetch fails | Try local NMH, then cache |
| Remote signature missing/invalid | Reject remote bundle; try local/cache |
| Remote bundle invalid | Reject remote bundle; try local/cache |
| Local bundle invalid | Reject; try cache |
| Cache older than `maxCacheAgeHours` | Purge and do not apply |
| Source returns an empty bundle | Clear the matcher and store an empty cache |

## Tests

- `native-messaging-host/remote_rules_test.go` — TLS fetch, signature required,
  tamper rejection, HTTP rejection, oversized response.
- `native-messaging-host/rules_test.go` — local signature, rotation, tamper.
- `tests/background/company-secrets-sync.test.ts` — HTTPS success, HTTPS
  fallback, cache fallback, expired cache, empty bundle, atomic rejection.
- `tests/shared/managed-policy.test.ts` — paired HTTPS URLs, scheme and pair
  validation.
- `docs/security/company-rule-bundles.md` — atomic apply, LKG, rollback.
