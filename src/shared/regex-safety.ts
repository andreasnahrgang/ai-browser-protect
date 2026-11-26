/**
 * Company-rule regex safety limits.
 *
 * The actual matching runs in the Rust `regex` crate (RE2-style, linear time)
 * and in Go's `regexp` (RE2) for the native host. This module rejects patterns
 * that JavaScript accepts but the RE2 engines reject, so a rule is reported as
 * rejected instead of being silently dropped, and caps rule size/count before
 * the rule reaches the matcher.
 */

export const MAX_COMPANY_RULES = 5_000;
export const MAX_COMPANY_RULE_PATTERN_LENGTH = 2_048;
export const MAX_MATCHES_PER_RULE = 1_000;
export const MAX_COMPANY_SPANS = 10_000;

/**
 * Constructs JavaScript accepts but RE2 does not, or that have no place in a
 * company rule: lookaround, backreferences, atomic groups, possessive
 * quantifiers, and named backreferences.
 */
const UNSUPPORTED_SYNTAX: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\(\?[=!]/, reason: 'lookahead is not supported by RE2' },
  { pattern: /\(\?<[=!]/, reason: 'lookbehind is not supported by RE2' },
  { pattern: /\\[1-9]/, reason: 'backreferences are not supported by RE2' },
  { pattern: /\\k</, reason: 'named backreferences are not supported by RE2' },
  { pattern: /\(\?>/, reason: 'atomic groups are not supported by RE2' },
  {
    pattern: /(?:[*+?]|\{\d+(?:,\d*)?\})\+/,
    reason: 'possessive quantifiers are not supported by RE2',
  },
];

export interface CompanyRulePatternResult {
  ok: boolean;
  reason?: string;
}

export function checkCompanyRulePattern(pattern: string): CompanyRulePatternResult {
  if (pattern.length === 0) return { ok: false, reason: 'pattern is empty' };
  if (pattern.length > MAX_COMPANY_RULE_PATTERN_LENGTH) {
    return {
      ok: false,
      reason: `pattern exceeds ${MAX_COMPANY_RULE_PATTERN_LENGTH} characters`,
    };
  }
  for (const rule of UNSUPPORTED_SYNTAX) {
    if (rule.pattern.test(pattern)) return { ok: false, reason: rule.reason };
  }
  try {
    // Syntax check only; the RE2 engine is the authority on matching.
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- syntax check only; matching runs in the linear-time RE2 engines
    new RegExp(pattern);
  } catch {
    return { ok: false, reason: 'pattern is not a valid regular expression' };
  }
  return { ok: true };
}
