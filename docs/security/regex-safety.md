<!-- doc-face: evidence -->
# Regex safety and ReDoS limits

Company rules contain regexes written by an administrator. The extension must
not let one rule hang the detector, and a rejected rule must be visible instead
of silently disappearing.

## Engines

| Path | Engine | Backtracking |
|---|---|---|
| WASM detection (built-in and company rules) | Rust `regex` crate | No; finite automaton, linear time |
| Native messaging host rule validation | Go `regexp` (RE2) | No |
| JavaScript pre-check | `RegExp` syntax check + explicit denylist | Yes, but only compiles; never matches |

The RE2-style engines reject lookaround, backreferences, atomic groups, and
possessive quantifiers. JavaScript accepts some of these, so the extension
checks them first and reports the rule as rejected rather than sending it to a
matcher that would silently drop it.

## Accepted subset

- Literals, character classes, groups, alternation, anchors
- `*`, `+`, `?`, `{m,n}` quantifiers (greedy and lazy)
- Inline flags such as `(?i)` and `(?m)`
- Unicode classes supported by Rust `regex`

Rejected: lookahead `(?=…)`/`(?!…)`, lookbehind `(?<=…)`/`(?<!…)`,
backreferences `\1`/`\k<…>`, atomic groups `(?>…)`, possessive quantifiers
`a++`/`a{2,3}+`, and anything RE2 cannot compile.

## Limits

| Limit | Value | Enforced in |
|---|---:|---|
| Rules per bundle | 5,000 | managed policy, NMH, Rust `update_company_rules` |
| Pattern length | 2,048 characters | managed policy, extension pre-check, NMH, Rust |
| Pack rule pattern length | 512 bytes | NMH pack validation, pack JSON schema |
| Matches per rule | 1,000 | Rust company-rule scan |
| Company-rule spans per paste | 10,000 | Rust company-rule scan |
| Company-rule scan input | 1,000,000 bytes | Rust company-rule scan |
| Company-rule wall-clock budget | 50 ms | Rust company-rule scan |
| Paste detection input | 200,000 characters | background before WASM |

Built-in recognizers still run on the full text under the 200,000-character
paste cap. Company rules are skipped above the 1 MB byte cap to keep thousands
of rules from multiplying the scan cost; the paste cap is lower than the
company-rule cap for UTF-8 text.

## Oversized paste behavior

The background rejects a `DETECT_PII` request above 200,000 characters with
`error: text-too-long`. The content script reports the error and **does not
insert the paste**. This is deliberate: silently truncating would leave the
unscanned remainder in the message, and pasting the original would bypass
review.

## ReDoS corpus

The corpus lives in:

- `crate/src/regex_recognizers.rs` — `(a+)+$`, `(a|aa)+$`, `(.*a){20}`,
  `^(a+)+$` against 50,000 `a`s plus a failing suffix; each must finish well
  under 500 ms.
- `native-messaging-host/regex_safety_test.go` — the same corpus through Go
  RE2, plus assertions that lookaround/backreferences are rejected.
- `tests/shared/regex-safety.test.ts` — the JavaScript denylist and the 2,048
  character cap.
- `tests/background/company-secrets-sync.test.ts` — lookahead, backreference,
  and oversized rules are counted as skipped and never reach WASM.

`cargo test`, `go test ./...`, and `npm test` run these in CI.

## Limits of this control

- The JavaScript pre-check is a denylist, not a full RE2 parser. The Rust and Go
  engines remain authoritative; an unusual construct that passes the pre-check
  is rejected by the engine.
- The wall-clock budget is checked between matches. A single match search is
  linear but cannot be pre-empted mid-call; the input and pattern caps bound it.
- Company rules above the scan cap are not applied to that paste. This is
  documented behavior, not silent partial matching inside the text.
- The 200,000-character paste cap is a product limit. A future UI may offer
  chunked review for larger documents.
