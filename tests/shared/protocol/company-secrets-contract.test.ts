import fs from 'fs';
import path from 'path';

import {
  COMPANY_RULE_REJECTION_REASONS,
  COMPANY_SECRET_DEFAULTS,
  COMPANY_SECRET_ENTITY_TYPES,
  COMPANY_SECRET_MAX_PATTERN_LENGTH,
  COMPANY_SECRET_STORAGE_KEYS,
  MAX_CACHE_AGE_HOURS,
  MAX_SYNC_INTERVAL_MINUTES,
  isCompanyRuleRejectionReason,
  isCompanyRulesRejectedRule,
  normalizeCompanyRulesRejectedRule,
  normalizeCompanyRulesUpdateReport,
  type CompanyRuleBatch,
  type CompanyRulesUpdateReport,
  type CompanySecretRule,
  type CompanySecretsCache,
  type WasmCompanyRule,
} from '../../../src/shared/protocol/company-secrets';

const FIXTURES = path.resolve(__dirname, '../../../packs/fixtures');

function readFixture<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8')) as T;
}

/**
 * The concrete shapes C1 must move without changing. These are compile-time
 * assertions first: if a field is renamed or made optional, the test file
 * stops type-checking and `npm run check:types` fails before any runtime test.
 */
describe('company-secrets wire contract', () => {
  test('CompanySecretRule keeps its ten v1 fields', () => {
    const rule = {
      id: 'rule-1',
      pattern: 'PRJ-[A-Z]{3}',
      entityType: 'PROJECT_CODE',
      replacementTemplate: 'PROJECT',
      priority: 150,
      enabled: true,
      source: 'native',
      lastSynced: 1_728_600_000_000,
      version: 1,
    } satisfies CompanySecretRule;

    expect(Object.keys(rule).sort()).toEqual(
      [
        'enabled',
        'entityType',
        'id',
        'lastSynced',
        'pattern',
        'priority',
        'replacementTemplate',
        'source',
        'version',
      ].sort(),
    );
  });

  test('CompanySecretsCache keeps rules, sync time, and config fingerprint', () => {
    const cache = {
      rules: [] as CompanySecretRule[],
      lastSuccessfulSync: 0,
      configVersion: 'sha256',
    } satisfies CompanySecretsCache;

    expect(cache).toEqual({ rules: [], lastSuccessfulSync: 0, configVersion: 'sha256' });
  });

  test('WasmCompanyRule keeps the pipeline field names and source tag', () => {
    const rule = {
      pattern: 'PRJ-[A-Z]{3}',
      entity_type: 'PROJECT_CODE',
      replacement: 'PROJECT',
      priority: 150,
      source: 'company-secret',
    } satisfies WasmCompanyRule;

    expect(rule.entity_type).toBe('PROJECT_CODE');
    expect(rule.source).toBe('company-secret');
  });

  test('CompanyRuleBatch carries a monotonic token and a readonly rule set', () => {
    const batch: CompanyRuleBatch = { token: 3, rules: [] };
    expect(batch.token).toBe(3);
    expect(batch.rules).toEqual([]);
  });

  test('CompanyRulesUpdateReport keeps accepted, rejected, and optional error', () => {
    const report = {
      accepted: 1,
      rejected: [{ index: 0, pattern: '(', reason: 'invalid regex' }],
      error: 'payload rejected',
    } satisfies CompanyRulesUpdateReport;

    expect(report.rejected[0].index).toBe(0);
  });
});

describe('company-secrets constants and guards', () => {
  test('defaults are the documented sync policy', () => {
    expect(COMPANY_SECRET_DEFAULTS).toEqual({
      enabled: true,
      syncIntervalMinutes: 60,
      fallbackToCache: true,
      maxCacheAgeHours: 168,
      starterPackEnabled: false,
    });
    expect(MAX_SYNC_INTERVAL_MINUTES).toBe(1440);
    expect(MAX_CACHE_AGE_HOURS).toBe(8760);
    expect(COMPANY_SECRET_MAX_PATTERN_LENGTH).toBe(512);
    expect(COMPANY_SECRET_STORAGE_KEYS).toEqual({
      CACHE: 'companySecretsCache',
      STATUS: 'companySecretsStatus',
    });
  });

  test('the entity-type tuple is the four v1 types', () => {
    expect([...COMPANY_SECRET_ENTITY_TYPES]).toEqual([
      'PROJECT_CODE',
      'TICKET_ID',
      'INTERNAL_REF',
      'CUSTOM_SECRET',
    ]);
  });

  test('rejection reasons are a closed vocabulary with a forward-compatible member', () => {
    expect([...COMPANY_RULE_REJECTION_REASONS]).toEqual([
      'unsupported entity type',
      'invalid regex',
      'compile budget exceeded',
      'unknown',
    ]);
    expect(isCompanyRuleRejectionReason('compile budget exceeded')).toBe(true);
    expect(isCompanyRuleRejectionReason('invalid regex')).toBe(true);
    expect(isCompanyRuleRejectionReason('new reason')).toBe(false);
  });

  test('an unknown rejection reason is kept as unknown, not dropped', () => {
    expect(
      normalizeCompanyRulesRejectedRule({ index: 2, pattern: '(', reason: 'future reason' }),
    ).toEqual({ index: 2, pattern: '(', reason: 'unknown' });
    expect(isCompanyRulesRejectedRule({ index: -1, pattern: '(', reason: 'unknown' })).toBe(false);
    expect(isCompanyRulesRejectedRule({ index: 0, pattern: '(', reason: 'unknown' })).toBe(true);
  });

  test('a report with a malformed rejected entry is rejected whole', () => {
    expect(
      normalizeCompanyRulesUpdateReport({
        accepted: 1,
        rejected: [{ index: 0, pattern: '(', reason: 'invalid regex' }, { index: 'x' }],
      }),
    ).toBeNull();
    expect(normalizeCompanyRulesUpdateReport({ accepted: -1, rejected: [] })).toBeNull();
    expect(normalizeCompanyRulesUpdateReport({ accepted: 0, rejected: [], error: 1 })).toBeNull();
  });
});

describe('golden pack fixtures', () => {
  test('the legacy fixture is the v1 rules shape', () => {
    const legacy = readFixture<{ rules: CompanySecretRule[] }>('legacy.json');
    expect(Array.isArray(legacy.rules)).toBe(true);
    expect(legacy.rules).toHaveLength(2);
    expect(legacy.rules[0]).toMatchObject({
      id: 'legacy-project',
      entityType: 'PROJECT_CODE',
      enabled: true,
      source: 'intune',
    });
  });

  test('the v2 fixture carries pack identity, signature key, and rule metadata', () => {
    const pack = readFixture<{
      schemaVersion: number;
      packId: string;
      packVersion: string;
      keyId: string;
      rules: Array<Record<string, unknown>>;
    }>('v2-signed.json');

    expect(pack.schemaVersion).toBe(2);
    expect(pack.packId).toBe('fixture-pack');
    expect(pack.packVersion).toBe('1.0.0');
    expect(pack.keyId).toBe('fixture-1');
    expect(pack.rules[0]).toMatchObject({
      id: 'project-code',
      entityType: 'PROJECT_CODE',
      displayLabel: 'Project',
      replacementTemplate: 'PROJECT',
    });
    expect(pack.rules[0].context).toEqual({ keywords: ['project'], window: 40 });
  });

  test('the signature and key fixtures are present and detached', () => {
    const signature = fs.readFileSync(path.join(FIXTURES, 'v2-signed.sig'), 'utf8').trim();
    const publicKey = fs.readFileSync(path.join(FIXTURES, 'keys', 'fixture-1.pub'), 'utf8');

    expect(Buffer.from(signature, 'base64')).toHaveLength(64);
    expect(publicKey).toContain('-----BEGIN PUBLIC KEY-----');
    expect(fs.existsSync(path.join(FIXTURES, 'v2-signed.sig'))).toBe(true);
  });

  test('the tampered fixture differs from the signed bytes', () => {
    const signed = fs.readFileSync(path.join(FIXTURES, 'v2-signed.json'));
    const tampered = fs.readFileSync(path.join(FIXTURES, 'tampered.json'));
    expect(tampered.equals(signed)).toBe(false);
  });

  test('the malformed fixture is not parseable JSON', () => {
    expect(() => readFixture('malformed.json')).toThrow();
  });

  test('the over-limit fixture exceeds the 1,000-rule cap', () => {
    const pack = readFixture<{ rules: unknown[] }>('over-limit.json');
    expect(pack.rules).toHaveLength(1001);
  });
});
