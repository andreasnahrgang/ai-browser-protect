import { MAX_URL_LENGTH } from '../../src/shared/protocol/constants';
import { isAllowlistedOpenOptionsPageUrl } from '../../src/background/options-page-url';

const RUNTIME_OPTIONS_URL = 'chrome-extension://abcdefgh/options/options.html';

function stubExtensionOrigin(url = RUNTIME_OPTIONS_URL): void {
  (globalThis as any).chrome = {
    runtime: {
      getURL: jest.fn(() => url),
    },
  };
}

describe('isAllowlistedOpenOptionsPageUrl', () => {
  afterEach(() => {
    delete (globalThis as any).chrome;
  });

  test.each([
    RUNTIME_OPTIONS_URL,
    `${RUNTIME_OPTIONS_URL}?allowlist=ACME%20PRJ`,
    `${RUNTIME_OPTIONS_URL}#vault-section`,
  ])('accepts the extension options page: %s', (url) => {
    stubExtensionOrigin();

    expect(isAllowlistedOpenOptionsPageUrl(url)).toBe(true);
  });

  test('normalizes a double leading slash from getURL', () => {
    stubExtensionOrigin('chrome-extension://abcdefgh//options/options.html');

    expect(isAllowlistedOpenOptionsPageUrl(RUNTIME_OPTIONS_URL)).toBe(true);
  });

  test.each([
    'https://evil.example.com/options/options.html',
    'chrome-extension://otherextension/options/options.html',
    'javascript:alert(document.domain)',
    'chrome://settings',
    '/options/options.html',
    'not a url',
  ])('rejects another origin or a non-URL: %s', (url) => {
    stubExtensionOrigin();

    expect(isAllowlistedOpenOptionsPageUrl(url)).toBe(false);
  });

  test.each([undefined, null, 42, {}, [], ''])(
    'rejects a non-string or empty value: %p',
    (value) => {
      stubExtensionOrigin();

      expect(isAllowlistedOpenOptionsPageUrl(value)).toBe(false);
    },
  );

  test('rejects a URL longer than the shared limit', () => {
    stubExtensionOrigin();
    const oversized = `${RUNTIME_OPTIONS_URL}?x=${'a'.repeat(MAX_URL_LENGTH)}`;

    expect(isAllowlistedOpenOptionsPageUrl(oversized)).toBe(false);
  });

  test('rejects when the runtime cannot resolve extension URLs', () => {
    expect(isAllowlistedOpenOptionsPageUrl(RUNTIME_OPTIONS_URL)).toBe(false);

    (globalThis as any).chrome = { runtime: {} };
    expect(isAllowlistedOpenOptionsPageUrl(RUNTIME_OPTIONS_URL)).toBe(false);
  });
});
