<!-- doc-face: internal -->

# Enterprise deployment and abuse prevention

Status 2026-12-13. This is the operator view for a CTO: how each delivery
variant is deployed so that the most common abuse paths are closed, and what
stays outside the product's control. It distinguishes technical enforcement
from organisational policy and never claims more than the variant can do.

## The honest model

- **V1 browser extension** is assistive inside the browser. It is enforced by
  browser policy and by the fail-closed paste gate, not by a network sensor.
- **V2 MCP server** is a local tool plus an optional `PreToolUse` hook. The hook
  is a deterministic gate for tool calls; the stdio server itself is assistive.
- **V4 gateway plugin** enforces only on traffic that actually goes through the
  gateway. Direct API keys, shadow AI and hosted IDE assistants bypass it.
- **Company Secrets** is the central control plane for signed rules and audit;
  it is the Enterprise core of the product family.

A user with local administrator rights can always remove browser management,
use another browser or run a different tool. The goal is to make the compliant
path the easy one and to make bypass visible in policy and audit, not to claim
an impossible absolute.

## V1 – Browser extension

### Deployment

1. Get the extension ID (`gpjhocajjbfabmaamiabdnnmckfapbkl`) and the approved
   version into the change process.
2. Force-install with Chrome `ExtensionSettings` (`installation_mode:
   force_installed`) and pin the `update_url`. Allowlist only this ID and block
   all other extensions with `ExtensionSettings`/`*` plus an explicit allowlist.
3. Disable developer mode and external installs (`DeveloperToolsAvailability`,
   extension install sources) in the managed profile.
4. Deploy the product policy under `3rdparty.extensions.<extension id>`:
   enforcement mode, allowed hosts (default four chat sites plus up to 20
   extra hosts with a per-origin grant), company rules source.
5. Push by platform: Windows Registry/Intune, macOS managed preferences,
   Linux JSON under `/etc/opt/chrome/policies/managed`.
6. Verify on a managed device: `chrome://policy` shows the policies, the
   extension cannot be disabled, other extensions cannot be installed.

### Abuse paths closed and not closed

| Path | Control |
| --- | --- |
| User disables or removes the extension | Forced install via policy |
| Sideloaded AI extensions | Extension allowlist/blocklist |
| Developer mode loading a modified build | Developer tools disabled |
| Paste into unsupported AI sites | Allowed-host list plus per-origin grants |
| Oversized or malformed paste | Fail-closed paste gate, body limits |

Not closed: another browser, a second device without MDM, screenshots,
copy-paste through non-browser tools, text typed before the extension loads.

## V2 – MCP server

### Deployment

1. Distribute the tarball through partners only (no registry), verify the
   SHA-256, install as a non-privileged user.
2. Write the MCP client entry centrally (managed settings), not in the user's
   own profile, and point `command` at the installed `privacy-guardrail-mcp`.
3. Configure the optional Claude `PreToolUse` hook with `onFailure: "block"` and
   a 10 s timeout, set `PGSCAN_PATH` to the installed `pgscan`, and keep
   `.claude/settings.json` read-only where possible.
4. Set `PG_MCP_POLICY` to the managed policy and `PG_MCP_LOG_FILE`/hook audit to
   a collected path. No network egress is needed.
5. If NER is required, mount model assets read-only and set `PG_MCP_NER` plus
   `PG_MCP_ASSET_ROOT`; otherwise the server stays regex/company-rules only.

### Abuse paths closed and not closed

Closed: tool calls through the hook are denied on findings above the threshold
(fail-closed), text is not logged, file scans are bounded.
Not closed: the agent can act without calling the tools, the user can edit their
own settings without MDM, and other MCP servers remain reachable unless the
client allowlists servers.

## V4 – AI gateway plugin

### Deployment

1. Deploy the detection service and a LiteLLM (first adapter) instance in the
   tenant, e.g. with the Helm chart, no internet egress.
2. Terminate mTLS at the ingress; the service binds `127.0.0.1` and uses a
   bearer token. Keep body limits and rate limits at their defaults or lower.
3. Generate the LiteLLM guardrail configuration from the PGE policy bundle; do
   not maintain YAML by hand. Content logging off, semantic cache off or
   isolated, guardrail errors are fail-closed.
4. Point `presidio_analyzer_api_base` and `presidio_anonymizer_api_base` at the
   service; keep `detect_only`/`block`/`redact` mapped from the PGE decision.
5. Govern API keys: only the gateway may hold upstream keys; direct keys and
   shadow AI are closed by egress control and key management, not by the
   plugin.
6. Before production: DPIA, AVV and works-council briefing. These are release
   criteria, not optional paperwork.

### Abuse paths closed and not closed

Closed for routed traffic: masking before the upstream call, streaming and
tool-call masking, BLOCK, fail-closed on guardrail timeout/outage.
Not closed: traffic that bypasses the gateway, a compromised gateway host that
sees plaintext, and re-identification through the server vault (implemented
in-memory; external KMS, memory limits and a pen test remain open).

## Company Secrets

- Rules arrive as Ed25519-signed bundles (schema v2) and are verified before
  use. Key custody, rotation, four-eyes approval, rollback and the kill switch
  are the operational controls; the audit trail is metadata-only with a hash
  chain and HMAC and can be forwarded to SIEM.
- Verified today: 10 test suites (124 tests) covering sync, service-worker
  integration, schema/bundle, SIEM, admin/managed policy and packs. The
  four-eyes workflow itself is not proven line by line by this run and should
  be verified with the code owner before external communication.

## Deployment checklist

- [ ] Managed browser profile with forced extension, allowlist and dev mode off
- [ ] Product policy deployed and visible in `chrome://policy`
- [ ] MCP tarball checksum-verified, client entry managed, hook fail-closed
- [ ] Gateway in tenant, mTLS at ingress, token auth, rate/body limits
- [ ] LiteLLM config generated from the policy bundle, logging/cache controlled
- [ ] Company Secrets keys in custody, rotation and kill switch tested
- [ ] Audit logs collected and reviewed
- [ ] DPIA, AVV and works council done for the gateway deployment
- [ ] Bypass inventory written down (other browsers, direct API keys, shadow AI)
