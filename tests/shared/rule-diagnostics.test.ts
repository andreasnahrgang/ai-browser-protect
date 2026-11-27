import {
  RULE_HITS_STORAGE_KEY,
  buildRuleDiagnostics,
  parseRuleHits,
  recordRuleHits,
} from '../../src/shared/rule-diagnostics';
import type { CompanySecretRule } from '../../src/shared/company-secrets';

function rule(id: string, overrides: Partial<CompanySecretRule> = {}): CompanySecretRule {
  return {
    id,
    pattern: 'PRJ-[A-Z]{3}',
    entityType: 'PROJECT_CODE',
    replacementTemplate: 'ANON_$1',
    priority: 150,
    enabled: true,
    source: 'intune',
    lastSynced: 100,
    version: 1,
    ...overrides,
  };
}

describe('rule diagnostics', () => {
  test('increments counters and ignores invalid IDs', () => {
    const hits = recordRuleHits({ counts: { a: 2 } }, ['a', 'b', 'bad id'], 500);
    expect(hits).toEqual({ counts: { a: 3, b: 1 }, updatedAt: 500 });
    expect(RULE_HITS_STORAGE_KEY).toBe('pg_rule_hits');
  });

  test('sanitizes stored counters', () => {
    expect(parseRuleHits({
      counts: { ok: 4, bad: -1, float: 1.5, absent: '3' },
      updatedAt: 10,
    })).toEqual({ counts: { ok: 4 }, updatedAt: 10 });
    expect(parseRuleHits(null)).toEqual({ counts: {}, updatedAt: 0 });
  });

  test('builds a content-free diagnostics snapshot', () => {
    const snapshot = buildRuleDiagnostics({
      cache: {
        lastSuccessfulSync: 200,
        rules: [
          rule('a'),
          rule('b', { enabled: false }),
          rule('c', { customEntityType: 'EMPLOYEE_ID' }),
        ],
      },
      log: [{
        success: false,
        errors: ['bundle rejected', 'path hidden'],
        rulesSkipped: 2,
        source: 'cache',
        timestamp: 300,
      }],
      hits: { counts: { a: 5, c: 1 }, updatedAt: 400 },
      now: 1000,
    });

    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      generatedAt: 1000,
      rulesTotal: 3,
      rulesEnabled: 2,
      rulesSkipped: 2,
      lastSyncAt: 300,
      lastSuccessfulSyncAt: 200,
      lastSyncSuccess: false,
      lastSyncSource: 'cache',
      errorCount: 2,
      hitTotal: 6,
    });
    expect(snapshot.rules).toEqual([
      expect.objectContaining({ id: 'a', hits: 5, enabled: true }),
      expect.objectContaining({ id: 'b', hits: 0, enabled: false }),
      expect.objectContaining({ id: 'c', hits: 1, enabled: true, customEntityType: 'EMPLOYEE_ID' }),
    ]);
    expect(JSON.stringify(snapshot)).not.toContain('PRJ-[A-Z]{3}');
    expect(JSON.stringify(snapshot)).not.toContain('ANON_$1');
  });

  test('handles an empty state', () => {
    expect(buildRuleDiagnostics({ now: 1000 })).toMatchObject({
      rulesTotal: 0,
      rulesEnabled: 0,
      rulesSkipped: 0,
      lastSyncAt: null,
      lastSuccessfulSyncAt: null,
      lastSyncSuccess: null,
      lastSyncSource: 'none',
      errorCount: 0,
      hitTotal: 0,
      rules: [],
    });
  });
});
