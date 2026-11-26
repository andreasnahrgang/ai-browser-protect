import {
  MAX_COMPANY_RULE_PATTERN_LENGTH,
  checkCompanyRulePattern,
} from '../../src/shared/regex-safety';

describe('company rule regex safety', () => {
  test.each([
    'PRJ-[A-Z]{3}',
    '(?:INC|RQ)\\d{6,7}',
    '[A-Z]{2}\\d{2}[A-Z0-9]{10,30}',
  ])('accepts RE2-compatible pattern %s', (pattern) => {
    expect(checkCompanyRulePattern(pattern)).toEqual({ ok: true });
  });

  test.each([
    ['(?=a)', /lookahead/],
    ['(?!a)', /lookahead/],
    ['(?<=a)', /lookbehind/],
    ['(?<!a)', /lookbehind/],
    ['(a)\\1', /backreferences/],
    ['(?P<x>a)\\k<x>', /named backreferences/],
    ['(?>a)', /atomic/],
    ['a++', /possessive/],
    ['a{2,3}+', /possessive/],
    ['[', /not a valid regular expression/],
  ])('rejects %s', (pattern, reason) => {
    const result = checkCompanyRulePattern(pattern);
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(reason);
  });

  test('rejects an empty or oversized pattern', () => {
    expect(checkCompanyRulePattern('')).toMatchObject({ ok: false, reason: /empty/ });
    expect(checkCompanyRulePattern('a'.repeat(MAX_COMPANY_RULE_PATTERN_LENGTH + 1))).toMatchObject({
      ok: false,
      reason: /exceeds/,
    });
  });
});
