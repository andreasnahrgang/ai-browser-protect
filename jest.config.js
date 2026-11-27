/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  moduleFileExtensions: ['ts', 'js'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.test.json' }],
  },
  // The Svelte runtime ships ESM and the overlay imports compiled
  // .svelte component modules + a raw CSS string — none of which Jest's
  // CJS pipeline can parse. Stub them so the wrapper class under test
  // (overlay.ts) loads cleanly; the lifecycle paths exercised by the
  // existing tests don't need a real Svelte renderer.
  moduleNameMapper: {
    '^svelte$': '<rootDir>/tests/mocks/svelte-stub.ts',
    '^svelte/store$': '<rootDir>/tests/mocks/svelte-store-stub.ts',
    '\\.svelte$': '<rootDir>/tests/mocks/svelte-component-stub.ts',
    '\\.css$': '<rootDir>/tests/mocks/css-stub.ts',
  },
  // Chrome API mocks are set up in test setup file
  setupFiles: ['<rootDir>/tests/setup.ts'],
  // Measure source files, not the tests themselves. The gates below are
  // enforced whenever Jest runs with --coverage (CI does).
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
  ],
  coverageReporters: ['text-summary', 'json', 'lcov'],
  coverageThreshold: {
    global: {
      statements: 80,
      branches: 65,
      functions: 80,
      lines: 82,
    },
    './src/shared/managed-policy.ts': {
      statements: 80,
      branches: 35,
      functions: 65,
      lines: 80,
    },
    './src/background/message-validation.ts': {
      statements: 85,
      branches: 35,
      functions: 80,
      lines: 85,
    },
    './src/background/vault-autolock.ts': {
      statements: 95,
      branches: 95,
      functions: 95,
      lines: 95,
    },
    './src/shared/identity-vault.ts': {
      statements: 85,
      branches: 35,
      functions: 95,
      lines: 85,
    },
    './src/shared/crypto/vault-crypto.ts': {
      statements: 90,
      branches: 30,
      functions: 95,
      lines: 90,
    },
    './src/shared/crypto/os-vault-key.ts': {
      statements: 90,
      branches: 10,
      functions: 95,
      lines: 90,
    },
    './src/shared/page-protection-status.ts': {
      statements: 95,
      branches: 80,
      functions: 95,
      lines: 95,
    },
    './src/shared/regex-safety.ts': {
      statements: 95,
      branches: 95,
      functions: 95,
      lines: 95,
    },
    './src/shared/url-matching.ts': {
      statements: 85,
      branches: 45,
      functions: 95,
      lines: 90,
    },
    './src/shared/audit/audit-log.ts': {
      statements: 80,
      branches: 20,
      functions: 95,
      lines: 80,
    },
    './src/shared/adapter-health.ts': {
      statements: 90,
      branches: 18,
      functions: 100,
      lines: 90,
    },
    './src/background/custom-sites.ts': {
      statements: 95,
      branches: 70,
      functions: 100,
      lines: 95,
    },
    './src/shared/rule-test-console.ts': {
      statements: 95,
      branches: 40,
      functions: 100,
      lines: 95,
    },
    './src/shared/enforcement.ts': {
      statements: 95,
      branches: 20,
      functions: 100,
      lines: 95,
    },
    './src/shared/rule-diagnostics.ts': {
      statements: 95,
      branches: 14,
      functions: 100,
      lines: 95,
    },
    './src/offscreen/rule-hit-recorder.ts': {
      statements: 95,
      branches: 90,
      functions: 100,
      lines: 95,
    },
    './src/shared/rule-lifecycle.ts': {
      statements: 85,
      branches: 25,
      functions: 95,
      lines: 85,
    },
    './src/shared/signed-policy.ts': {
      statements: 90,
      branches: 35,
      functions: 85,
      lines: 90,
    },
    './src/background/signed-policy-sync.ts': {
      statements: 90,
      branches: 30,
      functions: 95,
      lines: 90,
    },
    './src/shared/admin-policy.ts': {
      statements: 85,
      branches: 25,
      functions: 95,
      lines: 85,
    },
    './src/shared/company-rule-bundle.ts': {
      statements: 70,
      branches: 20,
      functions: 95,
      lines: 70,
    },
    './src/shared/company-rule-schema.ts': {
      statements: 80,
      branches: 20,
      functions: 95,
      lines: 80,
    },
    './src/background/company-secrets-sync.ts': {
      statements: 85,
      branches: 35,
      functions: 95,
      lines: 85,
    },
  },
};
