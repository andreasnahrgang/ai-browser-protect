<!-- doc-face: internal -->
# Reuse row 06 — smoke-test sample

## DFKI source and citation

- Upstream smoke checklist in this repository: [docs/release/smoke-test-checklist.md](../../smoke-test-checklist.md); related reviewer material in [docs/release/reviewer-test-guide.md](../../reviewer-test-guide.md) and [docs/release/synthetic-prompts.md](../../synthetic-prompts.md).
- Upstream repository baseline: https://github.com/dfki-dsa/pii-guardrail-browser-extension at commit `45fc25af4e12bb38cb2707049e5fadb743b470f3`.

## Reuse and modification guidance

- The synthetic test sentence is reusable because it contains only fake data:
  `Please draft a note for Alex Rivera at alex.rivera@example.test. Call +1 415 555 0134 and reference card 4111 1111 1111 1111 only as a fake test value.`
- Keep the fake domains/ranges (`.test`, `+1 415 555 0134`, the well-known test card) and never replace them with real customer data.
- Must adapt for Enterprise review: state that the native messaging host is **not** included in the CWS package and that core paste review works without it; host-backed features are inert for a reviewer.
- State that no paid plan or publisher account is required; a standard free consumer chat account is sufficient for send/restore testing, and paste review can be tested behind a login wall without signing in.
- Do not promise the reviewer enterprise custom-host flows that require an administrator-managed policy and a native host; describe them as Enterprise-deployment-only.

## Final 1:1 Enterprise text

- [reviewer-test-instructions.md](../test-instructions/reviewer-test-instructions.md)

## Review notes

- Paste the final file into the CWS "Test instructions" field.
- The sample must trigger visible review in both local-AI and pattern-only modes; this writer did not execute the test flow.
