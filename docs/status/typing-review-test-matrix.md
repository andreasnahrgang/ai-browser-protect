<!-- doc-face: evidence -->
# Typing Review — Test- und Performance-Matrix (S2 1.10)

Stand: 2026-12-28. Bezug: `docs/management/development-plans-open-limits.md:99-100`
(1.9/1.10), ADR 0020 (`docs/adr/0020-typing-review.md:43-48,81-86`).

| Bereich | Evidenz | Status |
|---|---|---|
| Unit | `tests/content/composer-observer.test.ts`, `tests/content/typing-review.test.ts`, `tests/content/send-gate.test.ts` | grün |
| Integration | `tests/content/settings-normalization.test.ts`, `tests/content/settings-sync.test.ts`, `tests/background/message-router.test.ts` (kein Audit für `origin: typing`), `tests/shared/managed-policy.test.ts` (Policy-Lock `typingReview`) | grün |
| Policy/Settings/Audit (1.9) | `schemas/managed-policy.json` (`typingReview` enum), `TypingReviewCard.svelte`, `ManagedPolicyNotice.svelte`, feste Audit-Codes `send-blocked`/`send-override` ohne Text/Hash | grün; Vertrag in `tests/content/send-gate.test.ts` |
| Latenz | Entprellung 500 ms innerhalb 400–600 ms (Test `keeps the debounce inside the ADR 0020 latency budget`); Vorschau nach Ablauf; Erkennungsbudget 50 ms laut ADR 0020 | logisch getestet; Live-p95-Messung auf den vier Hosts offen |
| Speicher | nur letzter In-Memory-Snapshot; kein `chrome.storage`, kein IndexedDB; Tests prüfen fehlende Storage-Schreibzugriffe | logisch getestet; Heap-Messung offen |
| Barrierefreiheit | Review-Overlay/Controls werden aus dem bestehenden Overlay-Pfad wiederverwendet; bestehende Overlay-Tests | teilweise; dedizierter WCAG-Lauf bleibt #103 |
| Bypass-Fälle | programmatischer Value-Write ohne `input`-Event wird nicht beobachtet (Test `composer-observer.test.ts`); ADR-0020-Negativzusage für Autofill/Diktat/programmatische Inserts; IME-/Paste-Tests | dokumentiert + Unit-Test |
| E2E auf vier Hosts | `e2e/live` ist manuell/Owner-geführt und deckt den Paste-Flow ab; ein Typing-Review-Lauf auf vier Providern ist hier nicht automatisiert | Owner-gated/offen |

Die Live-E2E- und die echten Latenz-/Heap-Messungen sind Owner-/Umgebungsarbeit
(`e2e/live/README.md:1-3,52-54`); diese Matrix behauptet sie nicht als erbracht.
