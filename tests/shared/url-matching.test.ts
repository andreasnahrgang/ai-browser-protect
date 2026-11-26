import { DEFAULT_CURATED_URLS } from '../../src/shared/constants';
import { isUrlOnCuratedSite } from '../../src/shared/url-matching';

describe('curated URL matching', () => {
  test.each([
    'https://chatgpt.com',
    'https://chatgpt.com/',
    'https://chatgpt.com/c/abc',
    'https://CHATGPT.COM/c/abc',
    'https://chatgpt.com.',
    'https://chatgpt.com:443/',
    'https://chatgpt.com/gateway',
    'https://chat.openai.com/',
    'https://claude.ai/chat/x',
    'https://gemini.google.com/app',
  ])('accepts %s', (url) => {
    expect(isUrlOnCuratedSite(url, DEFAULT_CURATED_URLS)).toBe(true);
  });

  test.each([
    'https://chatgpt.com.evil.tld/',
    'https://chatgpt.com.evil.tld/?next=https://chatgpt.com',
    'https://evil.tld/chatgpt.com',
    'https://chatgpt.com@evil.tld/',
    'https://user:pass@chatgpt.com/',
    'https://www.chatgpt.com/',
    'https://chatgpt.co/',
    'http://chatgpt.com/',
    'https://chatgpt.com:8443/',
    'about:blank',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'not a url',
    '',
  ])('rejects %s', (url) => {
    expect(isUrlOnCuratedSite(url, DEFAULT_CURATED_URLS)).toBe(false);
  });

  test('rejects a missing URL', () => {
    expect(isUrlOnCuratedSite(undefined, DEFAULT_CURATED_URLS)).toBe(false);
  });

  test('matches a curated path with a boundary', () => {
    const curated = ['https://example.com/app'];

    expect(isUrlOnCuratedSite('https://example.com/app', curated)).toBe(true);
    expect(isUrlOnCuratedSite('https://example.com/app/', curated)).toBe(true);
    expect(isUrlOnCuratedSite('https://example.com/app/settings', curated)).toBe(true);
    expect(isUrlOnCuratedSite('https://example.com/application', curated)).toBe(false);
    expect(isUrlOnCuratedSite('https://example.com/', curated)).toBe(false);
  });

  test('honours an explicitly configured port', () => {
    const curated = ['https://example.com:8443'];

    expect(isUrlOnCuratedSite('https://example.com:8443/rules', curated)).toBe(true);
    expect(isUrlOnCuratedSite('https://example.com/rules', curated)).toBe(false);
  });

  test('matches http only when the curated entry is http', () => {
    const curated = ['http://localhost:3000'];

    expect(isUrlOnCuratedSite('http://localhost:3000/app', curated)).toBe(true);
    expect(isUrlOnCuratedSite('https://localhost:3000/app', curated)).toBe(false);
  });

  test('ignores malformed curated entries', () => {
    expect(isUrlOnCuratedSite('https://chatgpt.com/', ['not a url', 'https://chatgpt.com'])).toBe(true);
    expect(isUrlOnCuratedSite('https://chatgpt.com/', ['not a url'])).toBe(false);
    expect(isUrlOnCuratedSite('https://chatgpt.com/', [])).toBe(false);
  });
});
