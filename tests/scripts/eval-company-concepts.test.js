const fs = require('fs');
const {
  EXTENDED_PATH,
  CORE_PATH,
  CORPUS_PATH,
  checkCompanyRulePattern,
  validateRule,
  validateRuleSet,
  validateCorpus,
  matchesRule,
  checkRuleExamples,
  scanCorpus,
} = require('../../scripts/checks/eval-company-concepts');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

describe('company concepts example set', () => {
  const extended = readJson(EXTENDED_PATH);
  const core = readJson(CORE_PATH);
  const corpus = readJson(CORPUS_PATH);

  test('ships 20 extended rules and the first 10 as the core tier', () => {
    expect(extended).toHaveLength(20);
    expect(core).toHaveLength(10);
    expect(core).toEqual(extended.slice(0, 10));
    expect(validateRuleSet(extended, 'extended')).toEqual([]);
    expect(validateRuleSet(core, 'core')).toEqual([]);
  });

  test('corpus has 20 leak entries and 20 clean sentences', () => {
    expect(validateCorpus(corpus)).toEqual([]);
    expect(corpus.leaks).toHaveLength(20);
    expect(corpus.clean).toHaveLength(20);
  });

  test('every rule has a matching positive and non-matching negative example', () => {
    expect(checkRuleExamples(extended, corpus)).toEqual([]);
    expect(checkRuleExamples(core, corpus)).toEqual([]);
  });

  test('the corpus gate has no false positives or false negatives', () => {
    const result = scanCorpus(extended, corpus);
    expect(result.ok).toBe(true);
    expect(result.totals).toEqual({ tp: 20, fp: 0, fn: 0 });
    expect(result.cleanHits).toEqual([]);
    expect(result.missed).toEqual([]);
    expect(result.unexpected).toEqual([]);
  });
});

describe('company concepts rule validation', () => {
  const baseRule = readJson(EXTENDED_PATH)[0];

  test('rejects RE2-unsafe patterns', () => {
    expect(checkCompanyRulePattern('(?=secret)').ok).toBe(false);
    expect(checkCompanyRulePattern('(?<=secret)').ok).toBe(false);
    expect(checkCompanyRulePattern('(secret)\\1').ok).toBe(false);
    expect(checkCompanyRulePattern('secret++').ok).toBe(false);
    expect(checkCompanyRulePattern('[Ss]ecret\\s+\\d+').ok).toBe(true);
  });

  test('rejects fields outside the inline managed-policy shape', () => {
    const cases = [
      [{ pattern: '(?=secret)' }, 'unsafe'],
      [{ priority: 99 }, 'priority'],
      [{ priority: 201 }, 'priority'],
      [{ source: 'pack' }, 'source'],
      [{ entityType: 'INTERNAL_REF' }, 'entityType'],
      [{ replacementTemplate: 'lower_case' }, 'uppercase token'],
      [{ enabled: false }, 'enabled'],
      [{ severity: 'critical' }, 'severity'],
    ];
    for (const [override, expected] of cases) {
      const errors = validateRule({ ...baseRule, ...override }, 0);
      expect(errors.some((error) => error.includes(expected))).toBe(true);
    }
  });

  test('requires lowercase context keywords and a 160-240 character window', () => {
    const upper = validateRule({
      ...baseRule,
      context: { ...baseRule.context, keywords: ['Deckungsbeitrag'] },
    }, 0);
    expect(upper.some((error) => error.includes('lowercase'))).toBe(true);

    const narrow = validateRule({
      ...baseRule,
      context: { ...baseRule.context, window: 120 },
    }, 0);
    expect(narrow.some((error) => error.includes('between 160 and 240'))).toBe(true);

    const missing = validateRule({ ...baseRule, context: undefined }, 0);
    expect(missing.some((error) => error.includes('context is required'))).toBe(true);
  });

  test('rejects duplicate rule ids', () => {
    const errors = validateRuleSet([baseRule, { ...baseRule }], 'test');
    expect(errors.some((error) => error.includes('duplicated'))).toBe(true);
  });
});

describe('company concepts matcher and gate', () => {
  test('honours context windows and allowlist with case-insensitive keywords', () => {
    const rule = {
      id: 'test-rule',
      pattern: '[Ss]ecret [0-9]+',
      context: { keywords: ['projekt'], window: 10 },
      allowlist: ['Secret 42'],
    };

    expect(matchesRule(rule, 'Projekt Secret 7')).toBe(true);
    expect(matchesRule(rule, 'Secret 7 ohne Kontext')).toBe(false);
    expect(matchesRule(rule, 'Projekt Secret 42')).toBe(false);
  });

  test('reports per-rule TP, FP, and FN and fails on clean hits or missed leaks', () => {
    const rules = [
      { id: 'leak-rule', pattern: 'LEAK\\s+[0-9]+' },
      { id: 'bare-rule', pattern: 'BARE' },
    ];
    const corpus = {
      leaks: [
        { text: 'LEAK 42', expectedRules: ['leak-rule'] },
        { text: 'MISSING', expectedRules: ['leak-rule'] },
      ],
      clean: [
        { text: 'BARE clean' },
        { text: 'harmless prose' },
      ],
    };

    const result = scanCorpus(rules, corpus);
    const byId = Object.fromEntries(result.perRule.map((entry) => [entry.id, entry]));
    expect(byId['leak-rule']).toEqual({ id: 'leak-rule', tp: 1, fp: 0, fn: 1 });
    expect(byId['bare-rule']).toEqual({ id: 'bare-rule', tp: 0, fp: 1, fn: 0 });
    expect(result.totals).toEqual({ tp: 1, fp: 1, fn: 1 });
    expect(result.ok).toBe(false);
    expect(result.cleanHits).toHaveLength(1);
    expect(result.missed).toHaveLength(1);
  });
});
