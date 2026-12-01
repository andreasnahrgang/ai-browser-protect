const crypto = require('crypto');
const {
  LIMITS,
  ERROR_CODES,
  validatePack,
  fingerprintOfPem,
  parseSignature,
  verifyDetached,
  classifyPack,
} = require('../../scripts/checks/check-company-packs');

function makeRule(overrides = {}) {
  return {
    id: 'project-code',
    name: 'Project code',
    pattern: '\\bPRJ-[A-Z0-9]{2,10}\\b',
    entityType: 'PROJECT_CODE',
    replacementTemplate: 'PROJECT',
    priority: 150,
    enabled: true,
    ...overrides,
  };
}

function makePack(overrides = {}) {
  return {
    schemaVersion: 2,
    packId: 'test-pack',
    packVersion: '1.0.0',
    publisher: 'Privacy Guardrail tests',
    createdAt: '2026-11-27T00:00:00Z',
    minExtensionVersion: '0.6.0',
    keyId: '0'.repeat(32),
    rules: [makeRule()],
    ...overrides,
  };
}

describe('company-secrets pack validation', () => {
  test('accepts a valid pack', () => {
    expect(validatePack(makePack())).toEqual([]);
  });

  test('rejects a missing required field', () => {
    const pack = makePack();
    delete pack.rules[0].name;

    expect(validatePack(pack)).toEqual(
      expect.arrayContaining([expect.stringContaining('$.rules[0].name is required')]),
    );
  });

  test('rejects a rule without a replacement template', () => {
    const pack = makePack();
    delete pack.rules[0].replacementTemplate;

    expect(validatePack(pack)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('$.rules[0].replacementTemplate is required'),
      ]),
    );
  });

  test('rejects a keyId that is not the 32-hex fingerprint', () => {
    const errors = validatePack(makePack({ keyId: 'fixture-1' }));

    expect(errors).toEqual(
      expect.arrayContaining([expect.stringContaining('$.keyId')]),
    );
  });

  test('enforces the pattern-length limit', () => {
    const errors = validatePack(
      makePack({ rules: [makeRule({ pattern: 'a'.repeat(LIMITS.pattern + 1) })] }),
    );

    expect(errors.some((error) => error.includes('pattern') && error.includes('512'))).toBe(true);
  });

  test('rejects a duplicate rule id', () => {
    const errors = validatePack(
      makePack({ rules: [makeRule(), makeRule({ name: 'Second project code' })] }),
    );

    expect(errors).toEqual(
      expect.arrayContaining([expect.stringContaining('rules[1].id is duplicated')]),
    );
  });

  test('accepts reserved fields structurally so the feature check can reject them', () => {
    expect(validatePack(makePack({ rules: [makeRule({ allowlist: ['PRJ-TEST'] })] }))).toEqual([]);
  });

  test('enforces the rule-count limit', () => {
    const rules = Array.from({ length: LIMITS.rules + 1 }, (_, index) =>
      makeRule({ id: `rule-${index}` }),
    );

    expect(validatePack(makePack({ rules })).some((error) => error.includes('1000'))).toBe(true);
  });
});

describe('company-secrets signature verification', () => {
  function signedFixture() {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
    const keyId = fingerprintOfPem(publicKeyPem);
    const pack = makePack({ keyId });
    const bytes = Buffer.from(`${JSON.stringify(pack, null, 2)}\n`);
    const signature = crypto.sign(null, bytes, privateKey);

    return {
      bytes,
      keyId,
      publicKeyPem,
      signatureText: `PG-SIG-1 ${keyId} ${signature.toString('base64')}\n`,
    };
  }

  test('accepts a correctly signed pack', () => {
    const { bytes, keyId, publicKeyPem, signatureText } = signedFixture();

    expect(verifyDetached(bytes, signatureText, publicKeyPem)).toEqual(
      expect.objectContaining({ valid: true, keyId }),
    );
    expect(
      classifyPack(bytes, signatureText, { trustedKeys: { [keyId]: publicKeyPem } }).status,
    ).toBe('accept');
  });

  test('rejects a tampered pack', () => {
    const { bytes, keyId, publicKeyPem, signatureText } = signedFixture();
    const tampered = Buffer.from(bytes.toString('utf8').replace('PRJ-', 'PRX-'));

    const result = classifyPack(tampered, signatureText, { trustedKeys: { [keyId]: publicKeyPem } });

    expect(result.status).toBe('reject');
    expect(result.code).toBe(ERROR_CODES.INVALID);
  });

  test('rejects a signed pack that uses a reserved feature', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
    const keyId = fingerprintOfPem(publicKeyPem);
    const pack = makePack({
      keyId,
      rules: [makeRule({ context: { keywords: ['project'], window: 40 } })],
    });
    const bytes = Buffer.from(`${JSON.stringify(pack, null, 2)}\n`);
    const signatureText = `PG-SIG-1 ${keyId} ${crypto.sign(null, bytes, privateKey).toString('base64')}\n`;

    const result = classifyPack(bytes, signatureText, { trustedKeys: { [keyId]: publicKeyPem } });

    expect(result.status).toBe('reject');
    expect(result.code).toBe(ERROR_CODES.FEATURE);
  });

  test('rejects the bare base64 signature format', () => {
    const { signatureText } = signedFixture();
    const bareBase64 = signatureText.trim().split(' ')[2];

    expect(() => parseSignature(bareBase64)).toThrow(/PG-SIG-1/);
  });
});
