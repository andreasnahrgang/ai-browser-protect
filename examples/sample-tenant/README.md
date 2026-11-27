# Sample tenant

This directory is a safe, synthetic managed-policy example for the admin CLI.
It contains no real hostnames, employee IDs, or customer data.

| File | Purpose |
|---|---|
| `policy.json` | Baseline: four company rules, `failClosed`, audit on |
| `policy-next.json` | Next rollout: adds `SUP-\d{5}`, disables `EMP-\d{6}`, changes priority, sync interval, and confidence |
| `policy-kill-switch.json` | Emergency policy: disables protection and company rules |
| `rules.json` | Valid company-rule bundle for the lifecycle workflow |
| `corpus/` | Synthetic texts for `simulate` |

Try it from the repository root:

```bash
npm run build:admin

npm run admin -- validate examples/sample-tenant/policy.json

npm run admin -- diff examples/sample-tenant/policy.json examples/sample-tenant/policy-next.json

npm run admin -- simulate examples/sample-tenant/policy.json \
  --corpus examples/sample-tenant/corpus

npm run admin -- simulate examples/sample-tenant/policy-kill-switch.json
```

The diff redacts values by default. Use `--json` for CI, and `--show-values` if
you need non-sensitive scalar changes.

The lifecycle workflow works on `rules.json`:

```bash
npm run admin -- rules draft examples/sample-tenant/rules.json --actor alice
npm run admin -- rules review examples/sample-tenant/rules.json --actor bob
npm run admin -- rules approve examples/sample-tenant/rules.json --actor carol
npm run admin -- rules publish examples/sample-tenant/rules.json --actor dave
```

The simulator uses JavaScript regexes after the RE2-subset safety check. For the
exact Rust/Go engine, run:

```bash
npm run rules:validate -- -in native-messaging-host/company-secrets.json
```
