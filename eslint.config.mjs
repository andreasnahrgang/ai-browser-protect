// QA-2 decision (issue #229, 2026-12-03): ESLint as a correctness gate for the
// enterprise build. No Prettier: introducing a formatter would re-churn every
// file without a behaviour change, so formatting stays out of the gate.
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**', 'dist-admin/**', 'coverage/**', 'node_modules/**',
      'crate/pkg/**', 'packs/**', 'examples/**', '**/*.svelte',
      '**/*.d.ts', 'sbom.cyclonedx.json',
    ],
  },
  {
    files: ['**/*.ts'],
    extends: [...tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      // The codebase predates the gate; `any` at the chrome/WASM boundaries is
      // narrowed by tests, and rewriting those types is behaviour risk.
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    files: ['tests/**/*.ts'],
    languageOptions: {
      globals: {
        describe: 'readonly', it: 'readonly', test: 'readonly', expect: 'readonly',
        beforeEach: 'readonly', afterEach: 'readonly', beforeAll: 'readonly',
        afterAll: 'readonly', jest: 'readonly',
      },
    },
    rules: {
      // Tests deliberately use require() for CJS interop with fixtures and
      // jest.mock hoisting; forcing ESM rewrites here is behaviour risk.
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    files: ['scripts/**/*.js', 'benchmark/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        require: 'readonly', module: 'readonly', process: 'readonly',
        console: 'readonly', Buffer: 'readonly', __dirname: 'readonly',
        URL: 'readonly', fetch: 'readonly',
      },
    },
  },
);
