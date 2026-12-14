const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  FEATURE_MIN_EXTENSION_VERSION,
  LIMITS,
  ERROR_CODES,
  exampleErrors,
  cellSemanticsErrors,
  featureFloorErrors,
  validatePack,
  fingerprintOfPem,
  parseSignature,
  verifyDetached,
  classifyPack,
} = require('../../scripts/checks/check-company-packs');

const ROOT = path.resolve(__dirname, '../..');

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

  test('accepts enforced context and allowlist structurally', () => {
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

  test('accepts a signed pack that uses context and allowlist at the version floor', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
    const keyId = fingerprintOfPem(publicKeyPem);
    const pack = makePack({
      keyId,
      rules: [makeRule({ context: { keywords: ['project'], window: 40 }, allowlist: ['PRJ-TEST'] })],
    });
    const bytes = Buffer.from(`${JSON.stringify(pack, null, 2)}\n`);
    const signatureText = `PG-SIG-1 ${keyId} ${crypto.sign(null, bytes, privateKey).toString('base64')}\n`;

    const result = classifyPack(bytes, signatureText, { trustedKeys: { [keyId]: publicKeyPem } });
    expect(result.status).toBe('accept');
  });

  test('rejects a feature pack below the minExtensionVersion floor', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
    const keyId = fingerprintOfPem(publicKeyPem);
    const pack = makePack({
      keyId,
      minExtensionVersion: '0.5.0',
      rules: [makeRule({ allowlist: ['PRJ-TEST'] })],
    });
    const bytes = Buffer.from(`${JSON.stringify(pack, null, 2)}\n`);
    const signatureText = `PG-SIG-1 ${keyId} ${crypto.sign(null, bytes, privateKey).toString('base64')}\n`;

    const result = classifyPack(bytes, signatureText, { trustedKeys: { [keyId]: publicKeyPem } });
    expect(result.status).toBe('reject');
    expect(result.code).toBe(ERROR_CODES.MALFORMED);
  });

  test('rejects the bare base64 signature format', () => {
    const { signatureText } = signedFixture();
    const bareBase64 = signatureText.trim().split(' ')[2];

    expect(() => parseSignature(bareBase64)).toThrow(/PG-SIG-1/);
  });
});

describe('company-secrets semantic gate', () => {
  test('flags examples that contradict the pattern', () => {
    const pack = makePack({
      rules: [makeRule({
        examples: { positive: ['PRJX-ALPHA'], negative: ['PRJ-ALPHA'] },
      })],
    });
    const errors = exampleErrors(pack);
    expect(errors).toEqual(expect.arrayContaining([
      expect.stringContaining('positive[0] does not match'),
      expect.stringContaining('negative[0] matches the pattern'),
    ]));
  });

  test('accepts examples that agree with the pattern', () => {
    const pack = makePack({
      rules: [makeRule({ examples: { positive: ['PRJ-ALPHA'], negative: ['PRJ-'] } })],
    });
    expect(exampleErrors(pack)).toEqual([]);
  });

  test('requires the minExtensionVersion floor for feature packs', () => {
    const withFloor = makePack({ rules: [makeRule({ allowlist: ['PRJ-TEST'] })] });
    expect(featureFloorErrors(withFloor)).toEqual([]);

    const belowFloor = makePack({
      minExtensionVersion: '0.5.0',
      rules: [makeRule({ allowlist: ['PRJ-TEST'] })],
    });
    expect(featureFloorErrors(belowFloor).length).toBeGreaterThan(0);
    expect(FEATURE_MIN_EXTENSION_VERSION).toBe('0.6.0');
  });
});

describe('company-secrets cell semantics', () => {
  const crossCellRule = makeRule({
    pattern: '\\bMuster\\s+GmbH\\b',
    examples: { positive: ['Muster\tGmbH'], negative: ['Musterhaus GmbH'] },
  });

  test('flags a TSV example that only matches across the cell boundary', () => {
    const errors = cellSemanticsErrors(makePack({ rules: [crossCellRule] }));

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('positive[0] matches only across cell boundaries');
    expect(errors[0]).toContain('ADR 0012 §3');
  });

  test('a cross-cell example is a hard rejection, not a warning', () => {
    const bytes = Buffer.from(JSON.stringify(makePack({ rules: [crossCellRule] })));

    const result = classifyPack(bytes, null);

    expect(result.status).toBe('reject');
    expect(result.code).toBe(ERROR_CODES.MALFORMED);
    expect(result.detail).toContain('across cell boundaries');
  });

  test('accepts a TSV example that matches inside a single cell', () => {
    const pack = makePack({
      rules: [makeRule({ examples: { positive: ['PRJ-ALPHA\tPRJ-BETA'], negative: ['PRJ-'] } })],
    });

    expect(cellSemanticsErrors(pack)).toEqual([]);
  });

  test('leaves flow-text examples and non-example rules alone', () => {
    const withFlowText = makePack({
      rules: [makeRule({ examples: { positive: ['Projekt PRJ-ALPHA'], negative: ['PRJ-'] } })],
    });

    expect(cellSemanticsErrors(withFlowText)).toEqual([]);
    expect(cellSemanticsErrors(makePack())).toEqual([]);
  });

  test('bad-examples fixture proves the gate', () => {
    const pack = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'packs/fixtures/bad-examples.json'), 'utf8'),
    );

    expect(cellSemanticsErrors(pack).join('\n')).toContain('across cell boundaries');
  });
});
