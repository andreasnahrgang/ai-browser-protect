<!-- doc-face: evidence -->
# Enforcement is a policy-controlled mode, not a fixed product behaviour

- **Status:** Accepted — 2026-11-26
- **Accepted with:** Three modes as proposed; public default is assistive, block is policy-controlled with an audited override.
- **Date:** 2026-11-26
- **Feature:** A7, D1, D2, D9, J6
- **Supersedes:** none

## Context

The current extension is assistive: it detects PII in a paste, shows a review overlay, and lets the
user choose what to do. The documentation claims "non-bypassable human oversight", which is not
true — `cancelDetectionBehavior` allows `ask`, `paste-original`, and `drop`, and typing or
drag-and-drop are not intercepted on every path.

Enterprise buyers usually ask for one of two things:

- **Assistive:** warn and help, never block. Lowest friction, lowest liability.
- **Blocking:** prevent high-risk categories from leaving the browser unmodified, with an audited
  override.

A single fixed behaviour cannot serve both a public privacy tool and a regulated enterprise.

## Decision (proposed)

Enforcement becomes an explicit policy setting with three modes:

| Mode | Behaviour |
|---|---|
| `assistive` | Current behaviour. User may paste the original. |
| `warn` | Original paste requires an explicit confirmation with a reason. |
| `block` | High-risk categories cannot be sent unmodified. Override requires a reason and is audited; optional four-eyes approval. |

- The public build defaults to `assistive`.
- Enterprise policy may lock the mode; users cannot change a locked mode.
- Per-site overrides are allowed only if the policy permits them.
- Overrides are always recorded as audit events, never as content.

## Considered options

**Stay assistive only.** Rejected for enterprise: does not satisfy DLP-style requirements and keeps
the "non-bypassable" claim false.

**Always block.** Rejected: breaks legitimate workflows, creates support load, and raises liability
for false positives.

**Browser-level enterprise policy only (no product mode).** Rejected: Chrome policies cannot
inspect paste content, so the product must implement the decision.

## Consequences

- Detection failures become visible product events, not silent gaps. Fail-closed behaviour must be
  configurable and documented.
- Legal must review liability language for `block` mode.
- UX needs a blocked state, a reason field, and an override flow.
- Tests must cover every mode, including bypass attempts (typing, drop, IME, context menu).
