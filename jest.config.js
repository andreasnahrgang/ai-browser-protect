/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  // The coverage reporter discovers untested files through the haste map,
  // which only crawls `roots`. If `src` is not a root, modules that no test
  // imports (the popup/options entry points) silently drop out of the
  // denominator even though collectCoverageFrom names them.
  roots: ['<rootDir>/src', '<rootDir>/tests'],
  // Tests live under `tests/` only; keeping discovery explicit stops the
  // Playwright specs in `e2e/` from being collected as Jest tests.
  testMatch: ['<rootDir>/tests/**/*.test.[tj]s'],
  moduleFileExtensions: ['ts', 'js'],
  // Restore spyOn originals between tests. Module-scope jest.fn baselines are
  // not touched by this; the suites that own them reset those explicitly.
  restoreMocks: true,
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.test.json' }],
  },
  // The Svelte runtime ships ESM and the overlay imports compiled
  // .svelte component modules + a raw CSS string — none of which Jest's
  // CJS pipeline can parse. Stub them so the wrapper class under test
  // (overlay-host.ts) loads cleanly; the lifecycle paths exercised by the
  // existing tests don't need a real Svelte renderer.
  moduleNameMapper: {
    '^svelte$': '<rootDir>/tests/mocks/svelte-stub.ts',
    '^svelte/store$': '<rootDir>/tests/mocks/svelte-store-stub.ts',
    '\\.svelte$': '<rootDir>/tests/mocks/svelte-component-stub.ts',
    '\\.css$': '<rootDir>/tests/mocks/css-stub.ts',
  },
  // Chrome API mocks are set up in test setup file
  setupFiles: ['<rootDir>/tests/setup.ts'],
  // Coverage denominator: every TypeScript module under src/, including ones
  // no test imports, so a new untested module counts against the gate instead
  // of shrinking the denominator. `check:coverage-denominator` asserts that
  // every src module actually appears in the generated report. `.svelte` files
  // are compiled by the separate component suite (`*.svelte.test.ts`) and
  // cannot be parsed by this pipeline.
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts'],
  // Ratchet over the full-src denominator. Measured 96.42 / 88.84 / 97.97 /
  // 98.03 on 2026-11-23 (C5 detection semantics) with all src modules in the
  // report; each threshold sits below that so the next regression trips
  // instead of hiding in slack. Raise these as gaps close — never lower them.
  // If a change genuinely needs more room, record the reason and the PR here
  // rather than silently loosening the gate.
  coverageThreshold: {
    global: {
      statements: 96.3,
      branches: 88.7,
      functions: 97.8,
      lines: 97.9,
    },
  },
  // Component tests run under tests/components-support/jest.svelte.config.js
  // (ESM + jsdom + real Svelte compile); the CJS pipeline cannot run them.
  // They live next to the code they cover, so the filename is the marker.
  testPathIgnorePatterns: ['/node_modules/', '\\.svelte\\.test\\.ts$'],
};
