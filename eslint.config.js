import tseslint from 'typescript-eslint';
import svelteParser from 'svelte-eslint-parser';
import prettier from 'eslint-config-prettier';

const tsRules = {
  // Console is intentional in this codebase: the content script, worker and
  // offscreen document all report through console with [PG:*] prefixes.
  'no-console': 'off',
};

/**
 * Layers no `src/shared` module may import. The protocol and persistence
 * blocks below add their intra-shared edges to this list instead of replacing
 * it: a narrower `files` block must never lift the parent's restriction.
 */
const SHARED_LEAF_FORBIDDEN = [
  '**/background/**',
  '**/content/**',
  '**/offscreen/**',
  '**/system-check/**',
  '**/popup/**',
  '**/options/**',
  '**/ui/**',
];

/**
 * Rules every `src/content` module inherits. Subpackage blocks below build on
 * this list instead of replacing it: a narrower `files` block that repeated
 * only its own edge would lift the content-script restrictions entirely.
 */
const CONTENT_FORBIDDEN = [
  {
    group: ['**/background/**'],
    message: 'Content scripts must talk to the background through runtime messages.',
  },
  {
    group: ['**/offscreen/**', '**/system-check/**', '**/popup/**', '**/options/**'],
    message: 'Content scripts import their own tree plus src/shared and src/ui/shared.',
  },
];

const contentRestrictions = (extraPatterns = []) => [
  'error',
  { patterns: [...CONTENT_FORBIDDEN, ...extraPatterns] },
];

/** @type {import('eslint').Linter.Config[]} */
export default [
  {
    // Generated output is not source: wasm-bindgen writes `crate/pkg`, the lcov
    // reporters write the coverage trees, and webpack writes `dist`. Each ships
    // its own `eslint-disable` header, so linting them makes the unused-directive
    // check warn on every run. One global block, because `ignores` only applies
    // across all configs when the object carries nothing else.
    ignores: ['node_modules/', 'crate/pkg/', 'dist/', 'coverage/', 'tests/coverage/'],
  },
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
    },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: tsRules,
  },
  {
    // Svelte components hold the popup/options/overlay page logic, so they
    // must be parsed for the import-direction blocks below to see their
    // `<script lang="ts">` imports. The TypeScript parser handles the script
    // block; svelte-eslint-parser handles the template.
    files: ['**/*.svelte'],
    languageOptions: {
      parser: svelteParser,
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.svelte'],
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
    },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: tsRules,
  },
  {
    // `tsc` only checks that a name resolves, so an import left behind when a
    // symbol moves to a leaf module stays silent — and in shipped code it
    // drags the old module into the bundle. Tests are exempt: an unused import
    // there costs nothing at runtime and test files are edited in place often.
    files: ['src/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          args: 'after-used',
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          ignoreRestSiblings: true,
          caughtErrors: 'none',
        },
      ],
    },
  },
  {
    // Import-direction contract, mirrored in docs/developer/architecture.md.
    // src/shared is the leaf layer: browser- and UI-specific code may depend on
    // it, never the reverse.
    files: ['src/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: SHARED_LEAF_FORBIDDEN,
              message: 'src/shared is the leaf layer and must not import a browser or UI layer.',
            },
          ],
        },
      ],
    },
  },
  {
    // The protocol is the contract leaf inside src/shared: detection and
    // persistence depend on it so the wire types can be stored and computed
    // from, never the reverse (that direction is what produced cycles).
    files: ['src/shared/protocol/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...SHARED_LEAF_FORBIDDEN, '**/detection/**', '**/persistence/**'],
              message:
                'src/shared/protocol is the contract leaf; detection and persistence depend on it, not the reverse.',
            },
          ],
        },
      ],
    },
  },
  {
    // Persistence is the storage facility detection builds on. The reverse
    // edge pulls a detection dependency into every storage consumer (and
    // closes a package cycle), so the direction stays detection -> persistence.
    files: ['src/shared/persistence/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...SHARED_LEAF_FORBIDDEN, '**/detection/**'],
              message: 'Persistence must not import detection; detection consumes persistence.',
            },
          ],
        },
      ],
    },
  },
  {
    // The company-secrets domain is pure policy over the wire contract. It
    // may use protocol and other shared leaves; detection and persistence may
    // depend on it, never the reverse. The parent shared-leaf rule still
    // applies, so a narrower block must build on SHARED_LEAF_FORBIDDEN.
    files: ['src/shared/company-secrets/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...SHARED_LEAF_FORBIDDEN, '**/detection/**', '**/persistence/**'],
              message:
                'src/shared/company-secrets is a pure domain leaf; detection and persistence depend on it, not the reverse.',
            },
          ],
        },
      ],
    },
  },
  {
    // The service worker talks to every other runtime context over runtime
    // messages or offscreen lifecycle calls, never by importing their modules:
    // those modules assume a DOM the worker does not have.
    files: ['src/background/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/content/**',
                '**/offscreen/**',
                '**/system-check/**',
                '**/popup/**',
                '**/options/**',
                '**/ui/**',
              ],
              message:
                'The background worker reaches other runtime contexts through messages, not imports.',
            },
          ],
        },
      ],
    },
  },
  {
    // The offscreen document is an internal backend, not a UI peer, and only
    // the background drives it. The system-check document is its peer backend,
    // so neither may import the other.
    files: ['src/offscreen/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/background/**',
                '**/content/**',
                '**/system-check/**',
                '**/popup/**',
                '**/options/**',
                '**/ui/**',
              ],
              message:
                'Offscreen documents are internal backends driven by the background; they import src/shared only.',
            },
          ],
        },
      ],
    },
  },
  {
    // Same contract for the ephemeral system-check document: it is a peer of
    // the offscreen backend, not a consumer of it.
    files: ['src/system-check/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/background/**',
                '**/content/**',
                '**/offscreen/**',
                '**/popup/**',
                '**/options/**',
                '**/ui/**',
              ],
              message:
                'The system-check document is an internal backend driven by the background; it imports src/shared only.',
            },
          ],
        },
      ],
    },
  },
  {
    // Cross-surface primitives: content, popup and options all render them,
    // so the dependency only runs inward to src/shared.
    files: ['src/ui/**/*.ts', 'src/ui/**/*.svelte'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/background/**',
                '**/content/**',
                '**/offscreen/**',
                '**/system-check/**',
                '**/popup/**',
                '**/options/**',
              ],
              message: 'src/ui is shared by every surface and imports src/shared only.',
            },
          ],
        },
      ],
    },
  },
  {
    // Content scripts reach privileged work through runtime messages, never by
    // importing background modules. In-page widgets live in *.svelte, so the
    // rule has to cover both extensions or the widgets escape the layer table.
    files: ['src/content/**/*.ts', 'src/content/**/*.svelte'],
    rules: {
      'no-restricted-imports': contentRestrictions(),
    },
  },
  {
    // The four content subpackages run inward, so a module never gains a
    // back-edge into the orchestrator or a peer it should not know about.
    // See docs/developer/architecture.md for the role of each owner.
    files: ['src/content/conversation/**/*.ts', 'src/content/conversation/**/*.svelte'],
    rules: {
      'no-restricted-imports': contentRestrictions([
        {
          group: ['**/content/session/**', '**/content/interception/**'],
          message: 'conversation/ owns transcript scoping; session/ and interception/ consume it.',
        },
      ]),
    },
  },
  {
    files: ['src/content/interception/**/*.ts', 'src/content/interception/**/*.svelte'],
    rules: {
      'no-restricted-imports': contentRestrictions([
        {
          group: ['**/content/session/**', '**/content/conversation/**'],
          message: 'interception/ owns the copy triggers; session/ and conversation/ consume it.',
        },
      ]),
    },
  },
  {
    files: ['src/content/site-adapters/**/*.ts', 'src/content/site-adapters/**/*.svelte'],
    rules: {
      'no-restricted-imports': contentRestrictions([
        {
          group: [
            '**/content/conversation/**',
            '**/content/interception/**',
            '**/content/session/**',
            '**/content/ui/**',
          ],
          message: 'site-adapters/ is the selector leaf; the other content packages depend on it.',
        },
      ]),
    },
  },
  {
    files: ['src/content/ui/**/*.ts', 'src/content/ui/**/*.svelte'],
    rules: {
      'no-restricted-imports': contentRestrictions([
        {
          group: [
            '**/content/conversation/**',
            '**/content/interception/**',
            '**/content/session/**',
            '**/content/site-adapters/**',
          ],
          message: 'content/ui/ is the widget leaf; the session layer wires widgets to page state.',
        },
      ]),
    },
  },
  {
    // The clipboard page patch runs in the page's MAIN world: no chrome.* API
    // exists there, and isolated-world modules assume both the extension APIs
    // and its DOM. Only chrome-free leaf modules are importable, and the
    // content block's restrictions stay repeated because this narrower block
    // replaces them for this path.
    files: ['src/content/interception/clipboard-interceptor-page.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'chrome', message: 'MAIN-world code cannot use extension APIs.' },
        { name: 'browser', message: 'MAIN-world code cannot use extension APIs.' },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/background/**',
                '**/content/**',
                '**/offscreen/**',
                '**/system-check/**',
                '**/popup/**',
                '**/options/**',
                '**/ui/**',
                '**/shared/detection/**',
                '**/shared/persistence/**',
                '**/shared/project-links',
                '**/shared/protocol/message-authorization',
                '**/shared/protocol/message-types',
                '**/shared/protocol/message-validation',
                '**/shared/protocol/runtime-transport',
              ],
              message: 'The MAIN-world clipboard entry may import only chrome-free leaf modules.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/popup/**/*.ts', 'src/popup/**/*.svelte'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/options/**'],
              message:
                'The popup and options page are independent surfaces; share through src/shared.',
            },
            {
              group: ['**/background/**', '**/content/**', '**/offscreen/**', '**/system-check/**'],
              message: 'The popup may import src/shared and src/ui only.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/options/**/*.ts', 'src/options/**/*.svelte'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/popup/**'],
              message:
                'The popup and options page are independent surfaces; share through src/shared.',
            },
            {
              group: ['**/background/**', '**/content/**', '**/offscreen/**', '**/system-check/**'],
              message: 'The options page may import src/shared and src/ui only.',
            },
          ],
        },
      ],
    },
  },
  {
    // Jest test files: the CJS suite uses the injected `jest` global; treat
    // Underf for safety but don't flag async tests without awaits.
    files: ['tests/**/*.ts'],
    languageOptions: {
      globals: {
        describe: 'readonly',
        test: 'readonly',
        expect: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        jest: 'readonly',
      },
    },
    rules: {
      // One test-declaration vocabulary across the suites.
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='it']",
          message: 'Use test() and test.each() in Jest suites.',
        },
      ],
    },
  },
  prettier,
];
