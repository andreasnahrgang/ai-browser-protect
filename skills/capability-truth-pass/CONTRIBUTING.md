# Contributing

Contributions are **probe recipes and claim vocabulary**, not code. You do not
need to read the checker to improve the map — only the schema and the claim
you are correcting.

## What to send

1. **New claim** — one capability in one sentence, one `expected` value
   (`true`, `false` or `"unknown-audit"`), and at least one read-only probe.
2. **Refined probe** — a narrower file/dir/grep pattern that distinguishes a
   real code path from an adjacent one.
3. **Drift-doc pattern** — a regex that matches the wrong sentence today and
   must be absent after the fix, plus `wrong_claim` and `file` (and `line` if
   known).
4. **Corrected map itself** — when code changed and the expected truth changed,
   update the claim, the evidence date and the probe in the same PR.

## Claim vocabulary rules

- `id` is kebab-case and stable; never reuse an id for a different capability.
- `atom` is **one capability, one sentence** (EN or DE). Split compounds:
  "typing / drag-and-drop ✖" becomes separate claims for typing, text drop and
  file drop.
- `layer` is `code`, `doc` or `meta`.
- `expected` is the truth value of the atom: `true` (capability exists),
  `false` (verified gap), or `"unknown-audit"` (deliberately not decided).
- Every pre-fix probe **must also fail** when the claim is false: a `file-exists`
  or `file-contains` probe with `expected: false` should find nothing, a
  `file-not-contains` probe with `expected: true` should find no wrong pattern.
- `evidence` must name a primary source (`code` with `file:line` or
  `command + exit`). `verified: true` requires that you actually ran or read
  it; otherwise use `verified: false` and `expected: "unknown-audit"`.
- A secondary source (ADR, plan, README, AI report) may appear in `ref`, but it
  never justifies `verified: true` on its own.

## Probe recipes

Allowed probe types (read-only):

| Type | Meaning | Required fields |
|---|---|---|
| `file-exists` | File (or glob) exists. | `target` |
| `dir-exists` | Directory exists. | `target` |
| `file-contains` | Regex matches the file. | `target`, `pattern` |
| `file-not-contains` | Regex does **not** match the file. | `target`, `pattern` |
| `file-count` | At least `min` files match `glob` under `target`. | `target`, `glob`, `min` |

Patterns are JavaScript regular expressions evaluated in multiline mode. To
probe inside one function, use a bounded negative lookahead, e.g.
`private handleDrop(?:(?!private handleBeforeInput)[\s\S])*?parsePastedTable`.
Probes must be linear/static: no backreferences and no nested quantifiers — the
checker has no regex timeout, so ReDoS-prone patterns are rejected in review.

## `drift_docs` rules

- `pattern` must match the **old wrong text** and be **absent after the fix**.
  A match means drift; it is not a "must contain" rule.
- Keep `wrong_claim` factual and quoted enough to find it again.
- If a document only names a strand ("S2 (typing/drag-and-drop)") without
  claiming absence, do not list it as drift.

## Review checklist

- [ ] The map parses and `node scripts/check-capability-claims.mjs --map … --repo … --strict`
      matches your intent.
- [ ] Each `expected: false` claim is an honest documented gap, not a missing
      probe.
- [ ] Each `unknown-audit` claim has a named audit owner or open item.
- [ ] No claim relies on another document as its primary proof.
- [ ] `drift_docs` patterns are absent in the fixed repo state.

## License

By contributing you agree that your contribution is licensed under
Apache-2.0 (see `LICENSE`).
