import type { Settings } from '../../src/shared/protocol/settings-types';

import { isSupportedPageUrl } from '../../src/background/supported-page';

function settingsWith(curatedUrls: string[]): Settings {
  return { curatedUrls } as Settings;
}

const DEFAULTS = settingsWith([
  'https://chat.openai.com',
  'https://chatgpt.com',
  'https://claude.ai',
  'https://gemini.google.com',
]);

describe('isSupportedPageUrl', () => {
  test.each([
    'https://chatgpt.com/',
    'https://chatgpt.com/c/abc',
    'https://chat.openai.com/chat',
    'https://claude.ai/new',
    'https://gemini.google.com/app',
  ])('accepts a page on a curated origin: %s', (url) => {
    expect(isSupportedPageUrl(url, DEFAULTS)).toBe(true);
  });

  test.each([
    // Suffix-spoofed hosts used to pass the old string-prefix check.
    'https://chatgpt.com.evil.example/',
    'https://claude.ai.attacker.test/login',
    // Plain http is never a supported page.
    'http://chatgpt.com/',
    // A different port is a different origin.
    'https://chatgpt.com:8443/',
    'https://example.com/',
  ])('rejects an uncurated or look-alike origin: %s', (url) => {
    expect(isSupportedPageUrl(url, DEFAULTS)).toBe(false);
  });

  test.each([undefined, '', 'not a url', 'chrome-extension://test/options/options.html'])(
    'rejects a page URL that cannot match: %s',
    (url) => {
      expect(isSupportedPageUrl(url, DEFAULTS)).toBe(false);
    },
  );

  test('matches a tenant-added curated origin', () => {
    const settings = settingsWith(['https://chat.example-corp.test']);
    expect(isSupportedPageUrl('https://chat.example-corp.test/thread/1', settings)).toBe(true);
    expect(isSupportedPageUrl('https://chat.example-corp.test.evil.example/', settings)).toBe(
      false,
    );
  });

  test('trailing slashes and paths in curated entries still match by origin', () => {
    expect(
      isSupportedPageUrl('https://chatgpt.com/c/1', settingsWith(['https://chatgpt.com/'])),
    ).toBe(true);
    expect(
      isSupportedPageUrl('https://chatgpt.com/c/1', settingsWith(['https://chatgpt.com'])),
    ).toBe(true);
  });

  test('one malformed curated entry does not hide the valid ones', () => {
    const settings = settingsWith(['not a url', 'https://claude.ai']);
    expect(isSupportedPageUrl('https://claude.ai/new', settings)).toBe(true);
  });

  test('an empty curated list supports nothing', () => {
    expect(isSupportedPageUrl('https://chatgpt.com/', settingsWith([]))).toBe(false);
  });
});

describe('supported-page module', () => {
  test('importing the URL rule performs no storage I/O', async () => {
    jest.resetModules();
    const get = jest.fn().mockResolvedValue({});
    (globalThis as { chrome?: unknown }).chrome = {
      storage: { session: { get, set: jest.fn(), remove: jest.fn() } },
    };

    await import('../../src/background/supported-page');

    // Only the activity module starts hydration; importing the URL predicate
    // must stay free of storage access.
    expect(get).not.toHaveBeenCalled();
  });
});
