<!-- doc-face: evidence -->
# Emergency kill switch

The kill switch is a managed-policy field that stops detection and clears
company rules. It is designed for incident response and emergency revocation:
publish `killSwitch: true`, wait for the policy path to apply, verify the fleet
status, then remove it when the incident is over.

## Policy

```json
{
  "enabled": true,
  "killSwitch": true,
  "companySecrets": { "enabled": false }
}
```

`killSwitch: true` overrides `enabled`, so a bundle that contains both still
stops protection. The field is only accepted from managed policy or a verified
signed policy bundle; local settings cannot turn it off while the policy is
active.

## What happens

Within the policy sync:

1. `applyManagedPolicy` forces the effective `enabled` to `false`.
2. The master switch is locked in the UI.
3. The background closes the offscreen detector, freeing the NER/WASM runtime.
4. The company-secrets alarm is cleared.
5. Active company rules are removed from the matcher with an empty
   `UPDATE_COMPANY_RULES`.
6. A `policy.changed` audit event is written with severity `critical`,
   `reasonCode: "kill-switch"`, and the locked setting names. No values.
7. Open tabs receive the updated settings and stop reviewing pastes.

Content scripts keep the page-world observer installed, but no detection or
replacement runs while protection is disabled.

## Latency

| Policy source | Latency |
|---|---|
| Chrome managed policy | On the next `storage.onChanged` event, normally immediate |
| Signed policy bundle | On the next policy sync (`policySyncIntervalMinutes`, default 60 minutes), or at browser start/install |

For an emergency, prefer Chrome managed policy if the fleet is enrolled. The
signed bundle is the fallback for deployments without Chrome policy. A shorter
sync interval reduces the window: `policySyncIntervalMinutes` (lockable via
managed policy, 5..1440, default 60) controls it, and a changed value applies
at the next browser start.

## Restore

Remove `killSwitch` or set it to `false`, or publish a new signed bundle with
the next rollback counter. The next policy apply restores detection, recreates
the offscreen document on demand, and resyncs company rules. The kill switch
does not delete the rule cache or the last known good bundle; it only clears
the active matcher.

## Audit

The audit event is metadata only:

```json
{
  "type": "policy.changed",
  "severity": "critical",
  "source": "background",
  "policyKeys": ["companySecrets", "enabled", "killSwitch"],
  "reasonCode": "kill-switch"
}
```

The event does not include the policy values, rule patterns, prompts, or user
content. The local audit log remains tamper-evident with its existing hash
chain and HMAC checkpoint.

## Limits

- A local administrator can remove the policy or stop the extension. The kill
  switch is a control, not an unbypassable enforcement mechanism.
- The signed bundle path is bounded by the policy sync interval (default 60 minutes).
- The kill switch does not uninstall the extension, delete local vault data, or
  change the browser's own settings.
- A profile that is offline keeps its last policy until it can sync again.
- The policy field is new in the managed-policy schema; older extension builds
  reject it as an unknown key rather than silently ignoring it.

## Tests

- `tests/shared/managed-policy.test.ts` — `killSwitch` accepted as a boolean,
  non-boolean rejected.
- `tests/shared/storage.test.ts` — effective `enabled: false`, master switch
  locked.
- `tests/background/service-worker-company-secrets.test.ts` — alarm cleared,
  rules emptied, critical `policy.changed` audit event.
- `tests/shared/admin-policy.test.ts` — simulator reports protection off.
- `schemas/managed-policy.json` advertises the field.
