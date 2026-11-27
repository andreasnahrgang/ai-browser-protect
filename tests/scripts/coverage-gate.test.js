const config = require('../../jest.config');

describe('coverage gate', () => {
  test('collects source files only', () => {
    expect(config.collectCoverageFrom).toEqual(['src/**/*.ts', '!src/**/*.d.ts']);
  });

  test('sets blocking global thresholds', () => {
    expect(config.coverageThreshold.global).toEqual({
      statements: 80,
      branches: 65,
      functions: 80,
      lines: 82,
    });
  });

  test('sets per-file thresholds for critical modules', () => {
    const files = Object.keys(config.coverageThreshold).filter((key) => key !== 'global');
    expect(files).toEqual(
      expect.arrayContaining([
        './src/shared/managed-policy.ts',
        './src/background/message-validation.ts',
        './src/background/vault-autolock.ts',
        './src/shared/identity-vault.ts',
        './src/shared/crypto/vault-crypto.ts',
        './src/shared/crypto/os-vault-key.ts',
        './src/shared/page-protection-status.ts',
        './src/shared/regex-safety.ts',
        './src/shared/url-matching.ts',
        './src/shared/audit/audit-log.ts',
        './src/shared/adapter-health.ts',
        './src/background/custom-sites.ts',
        './src/shared/rule-test-console.ts',
        './src/shared/enforcement.ts',
        './src/shared/rule-diagnostics.ts',
        './src/offscreen/rule-hit-recorder.ts',
        './src/shared/rule-lifecycle.ts',
        './src/shared/signed-policy.ts',
        './src/background/signed-policy-sync.ts',
        './src/shared/admin-policy.ts',
        './src/shared/company-rule-bundle.ts',
        './src/shared/company-rule-schema.ts',
        './src/background/company-secrets-sync.ts',
      ]),
    );
  });

  test('keeps lcov and json reporters for CI artifacts', () => {
    expect(config.coverageReporters).toEqual(['text-summary', 'json', 'lcov']);
  });
});
