const {
  classifyStoreUrlStatus,
  exitCodeFor,
  listingTargets,
} = require('../../scripts/check-store-urls.js');

describe('check-store-urls', () => {
  test('treats 200 as ok', () => {
    expect(classifyStoreUrlStatus(200)).toBe('ok');
  });

  test.each([403, 429, 503])('treats %i as unknown, not missing', (status) => {
    expect(classifyStoreUrlStatus(status)).toBe('unknown');
  });

  test.each([404, 410])('treats %i as missing', (status) => {
    expect(classifyStoreUrlStatus(status)).toBe('missing');
  });

  test('treats any other status as error', () => {
    expect(classifyStoreUrlStatus(500)).toBe('error');
    expect(classifyStoreUrlStatus(302)).toBe('error');
  });

  test('collects only channels that have a listing URL', () => {
    const targets = listingTargets({
      channels: {
        'chrome-web-store': {
          status: 'unknown',
          dashboard: 'https://chromewebstore.google.com/devconsole',
          listing: 'https://chromewebstore.google.com/detail/abc',
        },
        'edge-add-ons': {
          status: 'unknown',
          dashboard: 'https://partner.microsoft.com/dashboard/microsoftedge/overview',
        },
      },
    });
    expect(targets).toEqual([
      { channel: 'chrome-web-store', url: 'https://chromewebstore.google.com/detail/abc' },
    ]);
  });

  test('passes when every outcome is ok or unknown', () => {
    expect(
      exitCodeFor([
        { channel: 'chrome-web-store', outcome: 'ok' },
        { channel: 'edge-add-ons', outcome: 'unknown' },
      ])
    ).toBe(0);
  });

  test('fails on a missing listing', () => {
    expect(exitCodeFor([{ channel: 'chrome-web-store', outcome: 'missing' }])).toBe(1);
  });

  test('fails on an error', () => {
    expect(exitCodeFor([{ channel: 'edge-add-ons', outcome: 'error' }])).toBe(1);
  });

  test('passes with nothing to check', () => {
    expect(exitCodeFor([])).toBe(0);
  });
});
