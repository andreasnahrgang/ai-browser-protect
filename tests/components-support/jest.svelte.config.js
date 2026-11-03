/** @type {import('jest').Config}
 * Svelte component test config. Kept separate from jest.config.js because
 * @testing-library/svelte is ESM-only while the main suite is CJS.
 * Run with: NODE_OPTIONS=--experimental-vm-modules npx jest --config tests/components-support/jest.svelte.config.js
 */
export default {
  rootDir: '..',
  testEnvironment: 'jsdom',
  testEnvironmentOptions: {
    // Svelte's runtime is browser-first; without these conditions Jest
    // resolves the node export entry points and the client runtime crashes.
    customExportConditions: ['svelte', 'browser', 'node'],
  },
  testMatch: ['<rootDir>/**/*.svelte.test.ts'],
  setupFiles: ['<rootDir>/components-support/setup.ts'],
  moduleFileExtensions: ['ts', 'js', 'svelte'],
  extensionsToTreatAsEsm: ['.svelte', '.ts'],
  transform: {
    '^.+\\.svelte(\\.(js|ts))?$': 'svelte-jester',
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: 'tsconfig.svelte-test.json',
        useESM: true,
        isolatedModules: true,
      },
    ],
  },
  // @testing-library/svelte and svelte-core ship ESM/source .svelte files
  // that must be transformed.
  transformIgnorePatterns: ['/node_modules/(?!@testing-library/(svelte|svelte-core)/)'],
};
