import fs from 'fs';
import path from 'path';

import {
  normalizeLegacyPack,
  readCompanySecretsPack,
} from '../../../src/shared/company-secrets/pack-schema';
import { validateCompanySecretsPack } from '../../../src/shared/company-secrets/pack-validation';

const FIXTURES = path.resolve(__dirname, '../../../packs/fixtures');

function fixture(name: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8'));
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
    rules: [
      {
        id: 'rule-1',
        name: 'Rule one',
        pattern: 'PRJ-[A-Z]{3}',
        entityType: 'PROJECT_CODE',
        priority: 150,
        enabled: true,
      },
    ],
    ...overrides,
  };
}

describe('v2 pack validation', () => {
  test('accepts the signed fixture', () => {
    const result = validateCompanySecretsPack(fixture('v2-signed.json'));
    expect(result).toEqual({ ok: true, errors: [] });
  });

  test('accepts optional display, context, allowlist, and examples fields', () => {
    const pack = validPack({
      rules: [
        {
          ...(validPack().rules as Array<Record<string, unknown>>)[0],
          displayLabel: 'Project',
          replacementTemplate: 'PROJECT',
          severity: 'high',
          context: { keywords: ['project'], window: 40 },
          allowlist: ['PRJ-TEST'],
          examples: { positive: ['PRJ-ABC'], negative: ['PRJ-'] },
        },
      ],
    });
    expect(validateCompanySecretsPack(pack)).toEqual({ ok: true, errors: [] });
  });

  test('rejects missing identity, unsupported versions, and unknown fields', () => {
    const result = validateCompanySecretsPack(validPack({ packId: 'Bad Id' }));
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('packId');

    const unknown = validPack({ surprise: true });
    expect(validateCompanySecretsPack(unknown).errors.join('\n')).toContain('unknown field');

    const version = validPack({ packVersion: 'one' });
    expect(validateCompanySecretsPack(version).errors.join('\n')).toContain('packVersion');
  });

  test('rejects duplicate rule ids and unknown rule fields', () => {
    const pack = validPack({
      rules: [
        { ...(validPack().rules as Array<Record<string, unknown>>)[0] },
        { ...(validPack().rules as Array<Record<string, unknown>>)[0] },
      ],
    });
    expect(validateCompanySecretsPack(pack).errors.join('\n')).toContain('duplicate rule id');

    const unknown = validPack({
      rules: [{ ...(validPack().rules as Array<Record<string, unknown>>)[0], extra: 1 }],
    });
    expect(validateCompanySecretsPack(unknown).errors.join('\n')).toContain(
      'unknown field "extra"',
    );
  });

  test('rejects malformed context, allowlist, examples, and severity', () => {
    const base = (validPack().rules as Array<Record<string, unknown>>)[0];
    const cases: Array<Record<string, unknown>> = [
      { ...base, severity: 'critical' },
      { ...base, context: { keywords: [], window: 0 } },
      { ...base, context: { keywords: ['ok'], window: 0 } },
      { ...base, allowlist: [''] },
      { ...base, examples: { positive: [], negative: [] } },
    ];
    for (const rule of cases) {
      expect(validateCompanySecretsPack(validPack({ rules: [rule] })).ok).toBe(false);
    }
  });

  test('rejects the over-limit fixture', () => {
    const result = validateCompanySecretsPack(fixture('over-limit.json'));
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('1000');
  });
});

describe('legacy pack normalization', () => {
  test('normalizes the legacy fixture and marks it unsigned-legacy', () => {
    const result = readCompanySecretsPack(fixture('legacy.json'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.legacy).toBe(true);
    expect(result.pack.schemaVersion).toBe(1);
    expect(result.pack.packId).toBe('legacy');
    expect(result.pack.signatureState).toBe('unsigned-legacy');
    expect(result.pack.rules).toHaveLength(2);
    expect(result.pack.rules[0]).toMatchObject({
      id: 'legacy-project',
      entityType: 'PROJECT_CODE',
      priority: 150,
      enabled: true,
    });
  });

  test('drops malformed legacy entries instead of failing the pack', () => {
    const pack = normalizeLegacyPack({
      rules: [
        {
          id: 'ok',
          pattern: 'A-\\d+',
          entityType: 'INTERNAL_REF',
          replacementTemplate: '',
          priority: 1,
          enabled: true,
        },
        {
          id: 'bad-pattern',
          pattern: 7,
          entityType: 'INTERNAL_REF',
          replacementTemplate: '',
          priority: 1,
          enabled: true,
        },
        {
          id: 'bad-type',
          pattern: 'B-\\d+',
          entityType: 'EMAIL',
          replacementTemplate: '',
          priority: 1,
          enabled: true,
        },
      ],
    });
    expect(pack?.rules.map((rule) => rule.id)).toEqual(['ok']);
  });

  test('drops every malformed legacy field: non-object, replacement, priority, enabled', () => {
    const pack = normalizeLegacyPack({
      rules: [
        'not-a-rule',
        {
          id: 'no-pattern',
          entityType: 'INTERNAL_REF',
          replacementTemplate: '',
          priority: 1,
          enabled: true,
        },
        {
          id: 'bad-replacement',
          pattern: 'C-\\d+',
          entityType: 'INTERNAL_REF',
          replacementTemplate: 7,
          priority: 1,
          enabled: true,
        },
        {
          id: 'bad-priority',
          pattern: 'D-\\d+',
          entityType: 'INTERNAL_REF',
          replacementTemplate: '',
          priority: 'high',
          enabled: true,
        },
        {
          id: 'bad-enabled',
          pattern: 'E-\\d+',
          entityType: 'INTERNAL_REF',
          replacementTemplate: '',
          priority: 1,
          enabled: 'yes',
        },
      ],
    });
    expect(pack?.rules).toEqual([]);
  });

  test('generates an id when a legacy entry has none', () => {
    const pack = normalizeLegacyPack({
      rules: [
        {
          pattern: 'A-\\d+',
          entityType: 'INTERNAL_REF',
          replacementTemplate: '',
          priority: 1,
          enabled: true,
        },
      ],
    });
    expect(pack?.rules[0]).toMatchObject({ id: 'legacy-rule-1', name: 'legacy-rule-1' });
  });

  test('rejects a legacy pack over the rule limit', () => {
    const rules = Array.from({ length: 1001 }, () => ({
      pattern: 'A-\\d+',
      entityType: 'INTERNAL_REF',
      replacementTemplate: '',
      priority: 1,
      enabled: true,
    }));
    expect(normalizeLegacyPack({ rules })).toBeNull();
  });

  test('an empty legacy rules array is a valid empty pack', () => {
    expect(normalizeLegacyPack({ rules: [] })?.rules).toEqual([]);
  });

  test('a non-legacy input is not normalized', () => {
    expect(normalizeLegacyPack({ nope: true })).toBeNull();
    expect(normalizeLegacyPack([])).toBeNull();
  });
});

describe('pack reader', () => {
  test('reads a v2 pack with the supplied signature state', () => {
    const result = readCompanySecretsPack(fixture('v2-signed.json'), 'verified');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.legacy).toBe(false);
    expect(result.pack.packId).toBe('fixture-pack');
    expect(result.pack.signatureState).toBe('verified');
  });

  test('falls back to unknown signature state for a v2 pack', () => {
    const result = readCompanySecretsPack(fixture('v2-unsigned.json'));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pack.signatureState).toBe('unknown');
  });

  test('reports malformed input as errors, not a partial pack', () => {
    expect(readCompanySecretsPack(null).ok).toBe(false);
    expect(readCompanySecretsPack({ schemaVersion: 3 }).ok).toBe(false);
    expect(readCompanySecretsPack({ nope: true })).toEqual({
      ok: false,
      errors: ['legacy pack must be an object with a rules array'],
    });
    expect(readCompanySecretsPack(fixture('v2-signed.json')).ok).toBe(true);
  });
});
