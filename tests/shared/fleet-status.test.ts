import {
  FLEET_STATUS_SCHEMA_VERSION,
  FleetStatusValidationError,
  hashPolicy,
  isFleetStatusStale,
  validateFleetStatus,
  type FleetStatusSnapshot,
} from '../../src/shared/fleet-status';

function status(overrides: Partial<FleetStatusSnapshot> = {}): FleetStatusSnapshot {
  return {
    schemaVersion: FLEET_STATUS_SCHEMA_VERSION,
    generatedAt: 1_800_000_000_000,
    extensionVersion: '0.5.0',
    hostVersion: '1.2.0',
    policySource: 'managed',
    policyHash: 'a1b2c3d4',
    policyLockedFields: 3,
    policyErrors: 0,
    companyRulesEnabled: true,
    rulesSchemaVersion: 2,
    rulesCount: 7,
    rulesSkipped: 1,
    rulesKeyId: '00112233445566778899aabbccddeeff',
    signatureValid: true,
    signatureRequired: true,
    lastRulesSyncAt: 1_800_000_000_000,
    lastRulesSyncSuccess: true,
    lastRulesSyncSource: 'intune',
    lastSuccessfulRulesSyncAt: 1_800_000_000_000,
    protectionEnabled: true,
    failClosed: true,
    ...overrides,
  };
}

describe('fleet status', () => {
  test('accepts a valid snapshot and drops unknown fields', () => {
    const result = validateFleetStatus({
      ...status(),
      prompt: 'SECRET',
      url: 'https://internal.example',
    });

    expect(result).toEqual(status());
    expect(Object.keys(result)).not.toContain('prompt');
    expect(Object.keys(result)).not.toContain('url');
  });

  test('accepts a signed policy source', () => {
    expect(validateFleetStatus(status({ policySource: 'signed' })).policySource).toBe('signed');
  });

  test('allows null for optional host and rule fields', () => {
    expect(validateFleetStatus(status({
      hostVersion: null,
      rulesSchemaVersion: null,
      rulesKeyId: null,
      lastRulesSyncAt: null,
      lastRulesSyncSuccess: null,
      lastSuccessfulRulesSyncAt: null,
      lastRulesSyncSource: 'none',
    }))).toMatchObject({ hostVersion: null, lastRulesSyncSource: 'none' });
  });

  const invalidCases: Array<[string, Record<string, unknown>]> = [
    ['schema', { schemaVersion: 2 }],
    ['generatedAt', { generatedAt: 0 }],
    ['extensionVersion', { extensionVersion: 'bad version!' }],
    ['hostVersion', { hostVersion: 'bad version!' }],
    ['policySource', { policySource: 'other' }],
    ['policyHash', { policyHash: 'NOT-HEX' }],
    ['lockedFields', { policyLockedFields: 201 }],
    ['policyErrors', { policyErrors: -1 }],
    ['rulesSchemaVersion', { rulesSchemaVersion: 3 }],
    ['rulesCount', { rulesCount: 5001 }],
    ['rulesSkipped', { rulesSkipped: -1 }],
    ['rulesKeyId', { rulesKeyId: 'abc' }],
    ['lastRulesSyncAt', { lastRulesSyncAt: 0 }],
    ['lastRulesSyncSource', { lastRulesSyncSource: 'other' }],
    ['lastRulesSyncSuccess', { lastRulesSyncSuccess: 'yes' }],
    ['lastSuccessfulRulesSyncAt', { lastSuccessfulRulesSyncAt: 0 }],
    ['companyRulesEnabled', { companyRulesEnabled: 'yes' }],
    ['signatureValid', { signatureValid: 'yes' }],
    ['signatureRequired', { signatureRequired: 'yes' }],
    ['protectionEnabled', { protectionEnabled: 'yes' }],
    ['failClosed', { failClosed: 'yes' }],
  ];

  test.each(invalidCases)('rejects an invalid %s', (_name, overrides) => {
    expect(() => validateFleetStatus({ ...status(), ...overrides })).toThrow(
      FleetStatusValidationError,
    );
  });

  test('rejects non-object input', () => {
    expect(() => validateFleetStatus(null)).toThrow(FleetStatusValidationError);
    expect(() => validateFleetStatus('status')).toThrow(FleetStatusValidationError);
    expect(() => validateFleetStatus([])).toThrow(FleetStatusValidationError);
  });

  test('hashes policy shape independently of key order', () => {
    expect(hashPolicy({ a: 1, b: 2 })).toBe(hashPolicy({ b: 2, a: 1 }));
    expect(hashPolicy({ a: 1 })).not.toBe(hashPolicy({ a: 2 }));
    expect(hashPolicy(undefined)).toMatch(/^[0-9a-f]{8}$/);
  });

  test('detects stale snapshots', () => {
    const now = 1_800_000_000_000;
    expect(isFleetStatusStale({ generatedAt: now }, now, 1000)).toBe(false);
    expect(isFleetStatusStale({ generatedAt: now - 2000 }, now, 1000)).toBe(true);
    expect(isFleetStatusStale({ generatedAt: 0 }, now, 1000)).toBe(true);
    expect(isFleetStatusStale({ generatedAt: Date.now() })).toBe(false);
  });
});
