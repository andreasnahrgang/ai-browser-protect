import {
  COMPANY_RULE_SCHEMA_VERSION,
  LEGACY_COMPANY_RULE_SCHEMA_VERSION,
  normalizeCompanyRuleBundle,
} from '../../src/shared/company-rule-schema';
import { CompanyRuleBundleError } from '../../src/shared/company-rule-bundle';

const baseRule = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  pattern: 'PRJ-[A-Z]{3}',
  entityType: 'PROJECT_CODE',
  replacementTemplate: 'ANON_$1',
  priority: 150,
  enabled: true,
  source: 'intune',
  version: 1,
};

function captureError(input: unknown): CompanyRuleBundleError {
  try {
    normalizeCompanyRuleBundle(input);
  } catch (error) {
    if (error instanceof CompanyRuleBundleError) return error;
    throw error;
  }
  throw new Error('Expected normalizeCompanyRuleBundle to throw');
}

describe('company-rule-schema characterization', () => {
  describe('version constants and version parsing', () => {
    test('exports the current and legacy schema versions', () => {
      expect(COMPANY_RULE_SCHEMA_VERSION).toBe(2);
      expect(LEGACY_COMPANY_RULE_SCHEMA_VERSION).toBe(1);
    });

    test('treats explicit null schemaVersion as legacy v1', () => {
      const bundle = normalizeCompanyRuleBundle({ schemaVersion: null, rules: [baseRule] });
      expect(bundle.schemaVersion).toBe(2);
      expect(bundle.rules).toHaveLength(1);
    });

    test('accepts explicit schemaVersion 1 as legacy', () => {
      const bundle = normalizeCompanyRuleBundle({ schemaVersion: 1, rules: [baseRule] });
      expect(bundle.schemaVersion).toBe(2);
      expect(bundle.rules).toHaveLength(1);
    });

    test('rejects non-numeric and non-integer schemaVersion values', () => {
      for (const schemaVersion of [2.5, '2', NaN, Infinity, true]) {
        const error = captureError({ schemaVersion, rules: [] });
        expect(error.errors).toEqual(['schemaVersion must be an integer.']);
        expect(error.rejectedRuleIds).toEqual([]);
      }
    });

    test('rejects unsupported numeric versions without downgrade', () => {
      for (const schemaVersion of [0, -1]) {
        const error = captureError({ schemaVersion, rules: [] });
        expect(error.errors).toEqual([`Unsupported company rule schemaVersion ${schemaVersion}.`]);
        expect(error.rejectedRuleIds).toEqual([]);
      }
    });

    test('rejects null, primitive and undefined bundle inputs', () => {
      for (const input of [null, undefined, 42, true]) {
        const error = captureError(input);
        expect(error.errors).toEqual(['Rule bundle must be an object or an array.']);
        expect(error.rejectedRuleIds).toEqual([]);
      }
    });

    test('accepts an empty legacy array and normalizes it to a v2 bundle', () => {
      expect(normalizeCompanyRuleBundle([])).toEqual({ schemaVersion: 2, rules: [] });
    });
  });

  describe('rule object shape validation', () => {
    test('rejects non-object rule entries, including nested arrays', () => {
      for (const raw of [null, 'rule', [baseRule]]) {
        const error = captureError([raw]);
        expect(error.errors).toEqual(['rules[0] must be an object.']);
        expect(error.rejectedRuleIds).toEqual([]);
      }
    });

    test('rejects missing, empty or non-string id', () => {
      for (const id of [undefined, '', 123, null]) {
        const error = captureError([{ ...baseRule, id }]);
        expect(error.errors).toEqual(['rules[0].id must be a non-empty string.']);
      }
    });

    test('rejects missing, empty or non-string pattern', () => {
      for (const pattern of [undefined, '', 123]) {
        const error = captureError([{ ...baseRule, pattern }]);
        expect(error.errors).toEqual(['rules[0].pattern must be a non-empty string.']);
      }
    });

    test('rejects missing, empty or non-string replacementTemplate', () => {
      for (const replacementTemplate of [undefined, '', 42]) {
        const error = captureError([{ ...baseRule, replacementTemplate }]);
        expect(error.errors).toEqual(['rules[0].replacementTemplate must be a non-empty string.']);
      }
    });

    test('rejects missing or non-number priority', () => {
      for (const priority of [undefined, '150', null]) {
        const error = captureError([{ ...baseRule, priority }]);
        expect(error.errors).toEqual(['rules[0].priority must be a number.']);
      }
    });

    test('defaults absent source to intune and rejects null source', () => {
      const { source, ...withoutSource } = baseRule;
      expect(source).toBe('intune');

      expect(normalizeCompanyRuleBundle([withoutSource]).rules[0].source).toBe('intune');

      const error = captureError([{ ...baseRule, source: null }]);
      expect(error.errors).toEqual(['rules[0].source must be "intune" or "pack".']);
    });

    test('defaults absent version to 1 and rejects non-number or null version', () => {
      const { version, ...withoutVersion } = baseRule;
      expect(version).toBe(1);

      expect(normalizeCompanyRuleBundle([withoutVersion]).rules[0].version).toBe(1);
      expect(normalizeCompanyRuleBundle([{ ...baseRule, version: 2 }]).rules[0].version).toBe(2);

      for (const badVersion of ['2', null]) {
        const error = captureError([{ ...baseRule, version: badVersion }]);
        expect(error.errors).toEqual(['rules[0].version must be at least 1.']);
      }
    });

    test('preserves numeric lastSynced and rejects non-number values', () => {
      expect(normalizeCompanyRuleBundle([{ ...baseRule, lastSynced: 12345 }]).rules[0].lastSynced)
        .toBe(12345);

      for (const lastSynced of ['now', null]) {
        const error = captureError([{ ...baseRule, lastSynced }]);
        expect(error.errors).toEqual(['rules[0].lastSynced must be a number.']);
      }
    });
  });

  describe('v2 metadata validation', () => {
    test('rejects non-string description', () => {
      for (const description of [42, null]) {
        const error = captureError([{ ...baseRule, description }]);
        expect(error.errors).toEqual(['rules[0].description must be a string.']);
      }
    });

    test('accepts an empty tags array and rejects non-array tags', () => {
      expect(normalizeCompanyRuleBundle([{ ...baseRule, tags: [] }]).rules[0].tags).toEqual([]);

      for (const tags of ['finance', null]) {
        const error = captureError([{ ...baseRule, tags }]);
        expect(error.errors).toEqual(['rules[0].tags must be an array of strings.']);
      }
    });

    test('preserves valid customEntityType on CUSTOM_SECRET', () => {
      const bundle = normalizeCompanyRuleBundle([{
        ...baseRule,
        entityType: 'CUSTOM_SECRET',
        customEntityType: 'EMPLOYEE_ID',
      }]);
      expect(bundle.rules[0].customEntityType).toBe('EMPLOYEE_ID');
    });

    test('rejects invalid customEntityType values', () => {
      for (const customEntityType of ['employee_id', 'PERSON', '', 42]) {
        const error = captureError([{
          ...baseRule,
          entityType: 'CUSTOM_SECRET',
          customEntityType,
        }]);
        expect(error.errors).toEqual(['rules[0].customEntityType is invalid.']);
      }
    });

    test('rejects valid customEntityType on non-CUSTOM_SECRET entityType', () => {
      const error = captureError([{ ...baseRule, customEntityType: 'EMPLOYEE_ID' }]);
      expect(error.errors).toEqual([
        'rules[0].customEntityType requires entityType CUSTOM_SECRET.',
      ]);
    });

    test('checks customEntityType validity before the CUSTOM_SECRET requirement', () => {
      const error = captureError([{ ...baseRule, customEntityType: 'lowercase' }]);
      expect(error.errors).toEqual(['rules[0].customEntityType is invalid.']);
    });

    test('accepts displayLabel of length 80 and rejects oversized or non-string values', () => {
      const label = 'x'.repeat(80);
      expect(normalizeCompanyRuleBundle([{ ...baseRule, displayLabel: label }]).rules[0].displayLabel)
        .toBe(label);

      for (const displayLabel of ['x'.repeat(81), 42, null]) {
        const error = captureError([{ ...baseRule, displayLabel }]);
        expect(error.errors).toEqual(['rules[0].displayLabel is invalid.']);
      }
    });
  });

  describe('context validation boundaries', () => {
    test('accepts boundary-valid context values (32 keywords, window 1 and 2000)', () => {
      const maxKeywords = Array.from({ length: 32 }, (_, i) => `k${i}`);
      expect(normalizeCompanyRuleBundle([{
        ...baseRule,
        context: { keywords: maxKeywords, window: 2000 },
      }]).rules[0].context).toEqual({ keywords: maxKeywords, window: 2000 });

      expect(normalizeCompanyRuleBundle([{
        ...baseRule,
        context: { keywords: ['x'.repeat(64)], window: 1 },
      }]).rules[0].context).toEqual({ keywords: ['x'.repeat(64)], window: 1 });
    });

    test('rejects non-record context values', () => {
      for (const context of ['x', null, []]) {
        const error = captureError([{ ...baseRule, context }]);
        expect(error.errors).toEqual(['rules[0].context is invalid.']);
      }
    });

    test('rejects invalid keywords arrays', () => {
      const badContexts = [
        { keywords: 'project', window: 40 },
        { keywords: [], window: 40 },
        { keywords: Array.from({ length: 33 }, (_, i) => `k${i}`), window: 40 },
        { keywords: [''], window: 40 },
        { keywords: [1], window: 40 },
        { keywords: ['x'.repeat(65)], window: 40 },
      ];
      for (const context of badContexts) {
        const error = captureError([{ ...baseRule, context }]);
        expect(error.errors).toEqual(['rules[0].context is invalid.']);
      }
    });

    test('rejects non-numeric, non-integer and out-of-range windows', () => {
      for (const window of ['40', 40.5, 2001]) {
        const error = captureError([{ ...baseRule, context: { keywords: ['project'], window } }]);
        expect(error.errors).toEqual(['rules[0].context is invalid.']);
      }
    });
  });

  describe('allowlist validation boundaries', () => {
    test('accepts an empty allowlist and a 256-character entry', () => {
      expect(normalizeCompanyRuleBundle([{ ...baseRule, allowlist: [] }]).rules[0].allowlist)
        .toEqual([]);

      const longEntry = 'x'.repeat(256);
      expect(normalizeCompanyRuleBundle([{ ...baseRule, allowlist: [longEntry] }])
        .rules[0].allowlist).toEqual([longEntry]);
    });

    test('rejects non-array allowlists', () => {
      for (const allowlist of ['PRJ-PUBLIC', null]) {
        const error = captureError([{ ...baseRule, allowlist }]);
        expect(error.errors).toEqual(['rules[0].allowlist is invalid.']);
      }
    });

    test('rejects more than 100 entries, non-string entries and oversized entries', () => {
      const badAllowlists = [
        Array.from({ length: 101 }, () => 'ok'),
        [1],
        [null],
        ['x'.repeat(257)],
      ];
      for (const allowlist of badAllowlists) {
        const error = captureError([{ ...baseRule, allowlist }]);
        expect(error.errors).toEqual(['rules[0].allowlist is invalid.']);
      }
    });
  });

  describe('delegates semantic validation to validateCompanyRuleBundle', () => {
    test('rejects priorities outside 100..200 and reports rejected rule ids', () => {
      const error = captureError([{ ...baseRule, priority: 99 }]);
      expect(error.errors).toContain('rules[0].priority must be between 100 and 200.');
      expect(error.rejectedRuleIds).toEqual([baseRule.id]);
    });

    test('rejects duplicate rule ids', () => {
      const error = captureError([baseRule, { ...baseRule }]);
      expect(error.errors).toContain('rules[1].id is duplicated.');
      expect(error.rejectedRuleIds).toEqual([baseRule.id, baseRule.id]);
    });
  });
});
