import eslintParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import prettier from 'eslint-config-prettier';

const tsRules = {
  // Console is intentional in this codebase: the content script, worker and
  // offscreen document all report through console with [PG:*] prefixes.
  'no-console': 'off',
};

/** @type {import('eslint').Linter.Config[]} */
export default [
  {
    files: ['**/*.ts'],
    ignores: ['node_modules/', 'crate/pkg/', 'dist/', 'coverage/'],
    languageOptions: {
      parser: eslintParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
    },
    plugins: { '@typescript-eslint': tsPlugin },
    rules: tsRules,
  },
  {
    // Jest test files: the CJS suite uses the injected `jest` global; treat
    // Underf for safety but don't flag async tests without awaits.
    files: ['tests/**/*.ts'],
    languageOptions: {
      globals: {
        describe: 'readonly',
        test: 'readonly',
        it: 'readonly',
        expect: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        jest: 'readonly',
      },
    },
  },
  prettier,
];
