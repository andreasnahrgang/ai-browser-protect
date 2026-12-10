<!-- Internal: guide for the owner; not part of the curated public repository release. -->
# Owner Test Plan: Self-Test and Partner Test Preparation

| Field | Value |
|---|---|
| As of | December 10, 2026 |
| Goal | Close the evidence gaps that automation does not cover and get the partner test bundle ready to run |
| Basis | Main state after the distribution wave; Windows paths CI-proven |
| Time required | about two half days for phases A to E plus half a day for phase G; phase F ongoing |
| Rule | Synthetic data from the prompts pool; never real personal data in test inputs |

Why this plan exists: the CI chain proves unit, integration and installation behavior, but
four things it cannot see — branded browsers (Chrome/Edge instead of Chromium), real AI
accounts, real target machines with real user experience, and the feel for latency and
usability. Precisely these four gaps are open evidence items on the board. The plan works
them off in phases, each with an unambiguous result.

## Phase A — Preparation (one hour)

- Create the bundle: `npm run build:enterprise`, then `npm run package:offline-bundle` with
  the built staging and the verified extension ZIP. This produces exactly the package that
  partners later receive — building it now is also the dry run.
- Two Windows test machines or VMs: one clean (for silent MSI installation), one with
  typical corporate software.
- Branded browsers: real Chrome Stable and Edge (not Chromium, not just the CI DAST build).
- A dedicated test account for an AI chat. No personal account with real data.
- Prompts only from `docs/release/synthetic-prompts.md`.

## Phase B — Browser Reality (half a day, closes D6)

Run the per-site matrix from `docs/release/smoke-test-checklist.md` completely — on **both**
branded browsers (Chrome Stable and Edge) and with the enterprise build. This is exactly
the still-open remainder of D6: "branded Chrome/Edge need a manual packaged-install smoke".

In addition, check beyond the matrix:

- Overlay response time when inserting long texts (500+ words) — note subjectively; there
  is no performance budget yet, this note will become the requirement for one.
- Behavior on very slow input confirmation and when canceling midway.
- The restore path in the response (banner and copy) once per site.

Expected result: matrix column green per browser, latency notes present. Document the
results (with versions and screenshots) as a comment on issue #60 ([D6] Browser coverage) —
that makes D6 closable.

## Phase C — Enterprise Host on Real Machines (two hours)

- Silent MSI installation on the clean machine: `msiexec /i <msi> /qn /norestart`, then
  check the `detection.ps1` idea (registry values present), pack card in the options shows
  pack ID and *Verified*. Then silent uninstallation — directory and registry gone.
- Offline bundle on the second machine: follow the `README-offline-install.md` in the
  bundle, including checksum verification and the `-verify` call.
- Run the enterprise policy once with real Chrome: follow
  `docs/release/managed-policy-test-plan.md` (the registry path is enough; no Intune
  needed). Key points: policy arrives, takes precedence, fields are locked, kill switch
  reacts.

Expected result: all three paths passed on real machines, one sentence of notes each for
later customer conversations ("this is what installation without Intune looks like").

## Phase D — Data Paths and Drills (two hours)

Order from `docs/release/company-secrets-deployment.md`, section rollout checklist:

1. Kill switch drill: publish policy, UI locks, critical audit log event appears, revert.
   Once per tenant before a real incident — the drill here is the rehearsal for it.
2. Tamper drill: change one byte in the deployed rule set, wait for the next sync, status
   shows `PACK_SIGNATURE_INVALID`, then redeploy.
3. Audit log: export via the options page, offline verification with
   `npm run audit:verify`, then edit one line in the export and confirm that the check
   trips.
4. Vault: enable passphrase encryption, browser restart, OS keychain approval (if host
   installed), wait for or trigger idle lock, unlock, note plaintext export before/after
   behavior.
5. SIEM trace: opt-in with a local webhook receiver (a short Node or Python script that
   logs requests), observe spool behavior with a stopped receiver, then redeliver.
6. Fleet reader: `mdm/Get-PrivacyGuardrailStatus.ps1 -FailOnStale` against the test
   machine's status.
7. Rollback: rule set rotation and reversion per the runbook; measure the time.

Expected result: all seven drill protocols run once and briefly documented. These records
later become part of the pilot evidence and answer material for security questionnaires.

## Phase E — Real Account (one hour, closes the pilot evidence item)

With the dedicated test account on `chatgpt.com` and a second provider (`claude.ai` or
`gemini.google.com`), run the full flow with synthetic prompts: paste, review, send
replacements, receive the response, use placeholder reverse translation. This is the
"real-account smoke" that is tracked as open in the claim matrix.

Expected result: flow passed on two real providers, screenshots and notes captured. Then
raise the claim matrix row ("Real-account ChatGPT smoke test", currently PARTIAL) to OK —
with reference to these records.

## Phase F — Results and Partner Test (ongoing)

- Every deviation becomes an issue with label `type:bug` and reproduction steps; board
  automation keeps the status current.
- Collect false alarms and missed findings from phases B/E (synthetic prompts, no real
  data) — this list prioritizes the benchmark gate (G1) and the multilingual topic.
- Latency notes become the requirement basis for performance budgets (G7).
- Run the attached partner test (`docs/release/partner-test-guide.md`) with ONE friendly
  company as a dress rehearsal: hand over the bundle plus guide, get the feedback form
  back. This feedback decides the order of the wave 5 work packages (reporting,
  administration interface, multilingual support).

## Phase G — New Channels: MCP Server and VS Code Extension (half a day, closes GB1/GB2)

Note up front: both channels are implemented and automatically tested (MCP server
13/13, VS Code extension 39/39); field validation in real editors and agents is running
with pilot customers. This phase delivers the still-open E2E evidence first-hand.
Reference: ADR 0016 (decisions of December 10, 2026, internal) — kill calendars lifted on
customer commitments, pilot evidence confidential with the owner.

**MCP server in a real client (one hour)**
- Register the server in a real MCP client (e.g. Claude Code) per the instructions
  shipped with the pilot bundle.
- Run `scan_text` on synthetic data from `docs/release/synthetic-prompts.md`.
- Confirm: no original value appears in any output — only types, counts, positions.
- Run the latency protocol via the delivered script and note the measurements
  (≈ 2.8 ms for a 5 KB file; ~150–170 ms for ~47 KB; the 150 ms save budget is realistic
  up to ~40 KB with few findings — a budget statement, not a guarantee).

**VS Code extension in the real editor (one hour)**
- Install the `.vsix` from the pilot bundle (for the Copilot integration: VS Code
  ≥ 1.102).
- Synthetic file with email and IBAN: save → the Problems panel shows the findings
  without repeating the original values in the messages; the quick-fix replaces
  findings with `[TYP_N]` placeholders.
- Confirm: Copilot lists the scan/redact/policy tools.

**Gates E2E (GB2-relevant, two hours)**
- Copilot agent in a trusted workspace: hand a synthetic high-severity finding to a
  tool → the hook answers deny (reason text metadata-only; the hook always answers,
  internal 4-second deny-before-timeout).
- Install the pre-commit check for real (lefthook or husky, chosen via dialog, nothing
  installed without consent): a commit with high-severity findings is refused; document
  `--no-verify` as the known bypass path (CI remains the second line).
- Check the paste widget behavior including Ctrl+Shift+V (offered, never forced — the
  editor API replaces content but has no block path).
- Set up a CI template (GitHub Actions or GitLab) as a required check in a throwaway
  repository and run one push with high-severity findings through it.

Expected result: the GB1/GB2 evidence gaps are closed — Copilot agent deny in a trusted
workspace, a real lefthook/husky run, paste widget behavior, and CI as a required check,
each with notes and screenshots.

## Planned Outcome for Me — the Overview

| Phase | Result | Value beyond that |
|---|---|---|
| B | D6 evidence (both browsers), latency notes | Browser coverage item closable; G7 requirements emerge from reality |
| C | Installation paths passed on real machines | Argument material for customers without Intune |
| D | Seven drill protocols | Template for pilot evidence and security questionnaires |
| E | Pilot evidence item "real-account smoke" done | Claim matrix row to OK |
| F | Bug list, FP/FN list, partner feedback | Prioritization of G1, G7 and all of wave 5 from evidence instead of assumption |
| G | GB1/GB2 evidence gaps closed (MCP outputs, editor flow, gates) | New channels field-proven first-hand; basis to raise the related claim matrix rows to OK |

Not in this plan: load tests, multi-user parallelism and penetration testing — that remains
reserved for the external penetration test (H7) and the pilot phase. The partner test does
not replace a pilot contract; it is a short, synthetic trial among friends.
