import {
  meetsMinExtensionVersion,
  normalizeCompanySecretsPackMeta,
  validateCompanySecretsPack,
} from '../../../src/shared/company-secrets/pack-validation';
import { COMPANY_SECRET_MAX_RULES } from '../../../src/shared/protocol/company-secrets';

function validRule(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'rule-1',
    name: 'Rule one',
    pattern: 'PRJ-[A-Z]{3}',
    entityType: 'PROJECT_CODE',
    priority: 150,
    enabled: true,
    ...overrides,
  };
}

function validPack(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 2,
    packId: 'test-pack',
    packVersion: '1.0.0',
    publisher: 'Test',
    createdAt: '2026-11-19T00:00:00Z',
    minExtensionVersion: '0.6.0',
    keyId: 'key-1',
    rules: [validRule()],
    ...overrides,
  };
}

function errorsFor(pack: unknown): string {
  const result = validateCompanySecretsPack(pack);
  expect(result.ok).toBe(false);
  return result.errors.join('\n');
}

describe('pack metadata validation', () => {
  test('accepts a complete pack and an optional tenant', () => {
    expect(validateCompanySecretsPack(validPack())).toEqual({ ok: true, errors: [] });
    expect(validateCompanySecretsPack(validPack({ tenantId: 'tenant-1' }))).toEqual({
      ok: true,
      errors: [],
    });
  });

  test('rejects unknown pack fields and non-object input', () => {
    expect(errorsFor(validPack({ surprise: true }))).toContain('unknown field "surprise"');
    expect(errorsFor(null)).toContain('pack is not an object');
    expect(errorsFor([])).toContain('pack is not an object');
  });

  test('rejects malformed identity fields', () => {
    expect(errorsFor(validPack({ schemaVersion: 3 }))).toContain('schemaVersion must be 2');
    expect(errorsFor(validPack({ packId: 'Bad Id' }))).toContain('packId');
    expect(errorsFor(validPack({ packVersion: 'one' }))).toContain('packVersion');
    expect(errorsFor(validPack({ publisher: '' }))).toContain('publisher');
    expect(errorsFor(validPack({ tenantId: 7 }))).toContain('tenantId');
    expect(errorsFor(validPack({ createdAt: 'not-a-date' }))).toContain('createdAt');
    expect(errorsFor(validPack({ minExtensionVersion: 'one' }))).toContain('minExtensionVersion');
    expect(errorsFor(validPack({ keyId: 'bad key!' }))).toContain('keyId');
  });

  test('requires a non-empty, under-limit, id-unique rule array', () => {
    expect(errorsFor(validPack({ rules: [] }))).toContain('non-empty');
    const tooMany = Array.from({ length: COMPANY_SECRET_MAX_RULES + 1 }, (_, index) =>
      validRule({ id: `rule-${index}` }),
    );
    expect(errorsFor(validPack({ rules: tooMany }))).toContain('limit');
    expect(errorsFor(validPack({ rules: [validRule(), validRule()] }))).toContain(
      'duplicate rule id',
    );
  });
});

describe('rule field validation', () => {
  const cases: Array<[string, unknown, string]> = [
    ['non-object rule', 'not-a-rule', 'is not an object'],
    ['unknown field', validRule({ extra: true }), 'unknown field "extra"'],
    ['bad id', validRule({ id: 'Bad Id' }), 'valid rule id'],
    ['empty name', validRule({ name: '' }), 'name'],
    ['long description', validRule({ description: 'x'.repeat(1001) }), 'description'],
    ['empty pattern', validRule({ pattern: '' }), 'pattern'],
    ['long pattern', validRule({ pattern: 'x'.repeat(513) }), 'pattern'],
    ['unsupported entity', validRule({ entityType: 'EMAIL' }), 'entityType'],
    ['empty display label', validRule({ displayLabel: '' }), 'displayLabel'],
    ['long display label', validRule({ displayLabel: 'x'.repeat(81) }), 'displayLabel'],
    [
      'long replacement',
      validRule({ replacementTemplate: 'x'.repeat(201) }),
      'replacementTemplate',
    ],
    ['negative priority', validRule({ priority: -1 }), 'priority'],
    ['fractional priority', validRule({ priority: 1.5 }), 'priority'],
    ['high priority', validRule({ priority: 1001 }), 'priority'],
    ['non-boolean enabled', validRule({ enabled: 'yes' }), 'enabled'],
    ['unknown severity', validRule({ severity: 'critical' }), 'severity'],
    ['non-object context', validRule({ context: 'near' }), 'context'],
    ['empty context keywords', validRule({ context: { keywords: [], window: 10 } }), 'context'],
    ['zero context window', validRule({ context: { keywords: ['ok'], window: 0 } }), 'context'],
    [
      'unknown context field',
      validRule({ context: { keywords: ['ok'], window: 10, extra: 1 } }),
      'unknown field "extra"',
    ],
    ['empty allowlist value', validRule({ allowlist: [''] }), 'allowlist'],
    ['long allowlist value', validRule({ allowlist: ['x'.repeat(257)] }), 'allowlist'],
    [
      'empty positive examples',
      validRule({ examples: { positive: [], negative: ['x'] } }),
      'examples',
    ],
    [
      'unknown examples field',
      validRule({ examples: { positive: ['x'], negative: ['y'], extra: 1 } }),
      'unknown field "extra"',
    ],
  ];

  test.each(cases)('%s', (_name, rule, expected) => {
    expect(errorsFor(validPack({ rules: [rule] }))).toContain(expected);
  });
});

describe('pack metadata normalization', () => {
  const meta = {
    schemaVersion: 2,
    packId: 'tenant-pack',
    packVersion: '1.0.0',
    publisher: 'Example Corp',
    createdAt: '2026-11-19T00:00:00Z',
    minExtensionVersion: '0.6.0',
    keyId: 'key-1',
    signatureState: 'verified',
  };

  test('normalizes a complete block', () => {
    expect(normalizeCompanySecretsPackMeta(meta)).toEqual(meta);
  });

  test('keeps an optional tenant and a legacy identity', () => {
    expect(normalizeCompanySecretsPackMeta({ ...meta, tenantId: 't-1' })).toEqual({
      ...meta,
      tenantId: 't-1',
    });
    expect(
      normalizeCompanySecretsPackMeta({
        ...meta,
        schemaVersion: 1,
        packId: 'legacy',
        signatureState: 'unsigned-legacy',
      }),
    ).toMatchObject({ schemaVersion: 1, signatureState: 'unsigned-legacy' });
  });

  test('returns null for a partial or malformed block', () => {
    expect(normalizeCompanySecretsPackMeta(null)).toBeNull();
    expect(normalizeCompanySecretsPackMeta({ ...meta, schemaVersion: 3 })).toBeNull();
    expect(normalizeCompanySecretsPackMeta({ ...meta, packId: '' })).toBeNull();
    expect(normalizeCompanySecretsPackMeta({ ...meta, packVersion: 'x'.repeat(65) })).toBeNull();
    expect(normalizeCompanySecretsPackMeta({ ...meta, publisher: 7 })).toBeNull();
    expect(normalizeCompanySecretsPackMeta({ ...meta, tenantId: '' })).toBeNull();
    expect(normalizeCompanySecretsPackMeta({ ...meta, createdAt: 7 })).toBeNull();
    expect(normalizeCompanySecretsPackMeta({ ...meta, minExtensionVersion: 7 })).toBeNull();
    expect(normalizeCompanySecretsPackMeta({ ...meta, keyId: 7 })).toBeNull();
    expect(normalizeCompanySecretsPackMeta({ ...meta, signatureState: 'trusted' })).toBeNull();
  });
});

describe('minExtensionVersion compatibility', () => {
  test.each([
    ['0.6.0', '0.6.0', true],
    ['0.6.0', '0.6.1', true],
    ['0.6.0', '0.7.0', true],
    ['0.6.1', '0.6.0', false],
    ['0.7.0', '0.6.9', false],
    ['1.0.0', '0.99.99', false],
    ['0.6.0-beta', '0.6.0', true],
    ['0.6.1-beta', '0.6.0', false],
    ['0.0.0', '0.6.0', true],
  ])('minimum %s against extension %s is %s', (minimum, current, expected) => {
    expect(meetsMinExtensionVersion(minimum, current)).toBe(expected);
  });

  test('treats an unparseable extension version as compatible', () => {
    // The packaged manifest is trusted; a malformed read must not disable
    // managed rules.
    expect(meetsMinExtensionVersion('9.9.9', '')).toBe(true);
    expect(meetsMinExtensionVersion('9.9.9', 'not-a-version')).toBe(true);
  });

  test('fails closed on an unparseable minimum', () => {
    expect(meetsMinExtensionVersion('', '0.6.0')).toBe(false);
    expect(meetsMinExtensionVersion('one', '0.6.0')).toBe(false);
  });
});
