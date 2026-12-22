# Changelog

All notable changes to this skill are documented in this file.

## [0.1.0] - 2026-12-22

- Initial release of the `capability-truth-pass` skill.
- Eight rules (R1–R8): primary evidence, atomization, layer discipline,
  consolidation ban, drift trigger, proof format, evidence quarantine, one
  version source.
- Six-step workflow: harvest, atomize, define probes, run probes, drift table,
  emit fixes and CI guard.
- Read-only probe runner `scripts/check-capability-claims.mjs` (Node >= 18, ESM,
  zero dependencies; exit 0 clean, 1 drift, 2 error; `unknown-audit` never
  pass/fail).
- JSON Schema draft-07 for claim-probe maps.
- Three templates: capability matrix, drift report, retro ledger.
- 22-claim worked example map for a real repository, including `drift_docs`
  patterns and `unknown-audit` claims.
- Filled retro-ledger example for the drag-and-drop boundary false claim.
- Bilingual README (EN + Deutsche Kurzfassung), CONTRIBUTING, Apache-2.0 LICENSE.
