import { readFileSync } from 'fs';
import { join } from 'path';
import { validateManagedPolicy } from '../../src/shared/managed-policy';

const schema = JSON.parse(
  readFileSync(join(__dirname, '../../schemas/managed-policy.json'), 'utf8')
) as {
  type?: string;
  schema?: unknown;
  properties: Record<string, { properties?: Record<string, unknown> }>;
};

const EXAMPLE_POLICY = {
  enabled: true,
  minConfidence: 0.6,
  sensitivityMode: 'global',
  contextBoost: 0.15,
  contextWindow: 5,
  groupsEnabled: {
    Identity: true,
    Contact: true,
    Financial: true,
    Network: true,
    Location: true,
    Password: true,
    Organization: true,
    'Low-signal': false,
  },
  localAiUnloadTimeoutMs: null,
  defaultReplacementMode: 'placeholder',
  companySecrets: {
    enabled: true,
    syncIntervalMinutes: 60,
    fallbackToCache: true,
    maxCacheAgeHours: 168,
    rules: [
      {
        id: '550e8400-e29b-41d4-a716-446655440000',
        pattern: 'PRJ-[A-Z]{3}',
        entityType: 'PROJECT_CODE',
        replacementTemplate: 'ANON_PROJECT_$1',
        priority: 150,
        enabled: true,
        source: 'intune',
        version: 1,
      },
    ],
  },
};

describe('managed policy schema', () => {
  test('root is a plain Chrome JSON schema', () => {
    expect(schema.type).toBe('object');
    expect(schema.schema).toBeUndefined();
    expect(schema.properties).toBeTruthy();
  });

  test('does not use the non-standard locked keyword', () => {
    expect(readFileSync(join(__dirname, '../../schemas/managed-policy.json'), 'utf8')).not.toContain('"locked"');
  });

  test('covers the settings surface added in P0-03', () => {
    expect(Object.keys(schema.properties)).toEqual(
      expect.arrayContaining([
        'enabled',
        'sensitivityMode',
        'contextBoost',
        'contextWindow',
        'groupsEnabled',
        'localAiUnloadTimeoutMs',
        'companySecrets',
      ])
    );
  });

  test('allows inline company rules', () => {
    const rules = schema.properties.companySecrets.properties?.rules as { type?: string } | undefined;
    expect(rules?.type).toBe('array');
  });

  test('accepts null for the Local AI idle timeout', () => {
    const timeout = schema.properties.localAiUnloadTimeoutMs as { enum?: unknown[] };
    expect(timeout.enum).toEqual(expect.arrayContaining([null]));
  });

  test('validates a representative policy', () => {
    expect(validateManagedPolicy(EXAMPLE_POLICY).errors).toEqual([]);
  });

  test('rejects a policy that violates the documented ranges', () => {
    expect(validateManagedPolicy({ ...EXAMPLE_POLICY, minConfidence: 4 }).errors).toEqual([
      'Invalid value for policy key "minConfidence".',
    ]);
  });
});
