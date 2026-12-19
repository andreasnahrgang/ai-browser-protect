const { validateStoreStatus } = require('../../scripts/check-store-status.js');

const TODAY = '2026-12-19';

function snapshot(overrides = {}) {
  return {
    version: 1,
    channels: {
      'chrome-web-store': {
        status: 'unknown',
        dashboard: 'https://chromewebstore.google.com/devconsole',
      },
      'edge-add-ons': {
        status: 'unknown',
        dashboard: 'https://partner.microsoft.com/dashboard/microsoftedge/overview',
      },
      'vs-code-marketplace': {
        status: 'unknown',
        dashboard: 'https://marketplace.visualstudio.com/manage',
      },
      ...overrides,
    },
  };
}

function errorsOf(data) {
  return validateStoreStatus(data, { now: TODAY });
}

describe('check-store-status', () => {
  test('accepts a snapshot where every channel is unknown', () => {
    expect(errorsOf(snapshot())).toEqual([]);
  });

  test('accepts a captured channel with a future expiry', () => {
    const data = snapshot({
      'chrome-web-store': {
        status: 'in-review',
        capturedAt: '2026-12-18',
        capturedBy: 'product',
        dashboard: 'https://chromewebstore.google.com/devconsole',
        expiresAt: '2027-03-31',
      },
    });
    expect(errorsOf(data)).toEqual([]);
  });

  test('rejects a wrong version', () => {
    expect(errorsOf({ ...snapshot(), version: 2 })).toEqual([
      'version must be 1',
    ]);
  });

  test('rejects a snapshot missing a channel', () => {
    const data = snapshot();
    delete data.channels['edge-add-ons'];
    expect(errorsOf(data)).toEqual([
      'missing channel "edge-add-ons"',
    ]);
  });

  test('rejects an unknown channel key', () => {
    const data = snapshot({
      'firefox-addons': {
        status: 'unknown',
        dashboard: 'https://addons.mozilla.org/developers/',
      },
    });
    expect(errorsOf(data)).toEqual([
      'unknown channel "firefox-addons"',
    ]);
  });

  test('rejects an invalid status', () => {
    expect(
      errorsOf(
        snapshot({
          'edge-add-ons': {
            status: 'pending',
            capturedAt: '2026-12-18',
            capturedBy: 'product',
            dashboard: 'https://partner.microsoft.com/dashboard/microsoftedge/overview',
            expiresAt: '2027-03-31',
          },
        })
      )
    ).toEqual(['edge-add-ons: invalid status "pending"']);
  });

  test('requires capturedAt, capturedBy and expiresAt for a claimed status', () => {
    expect(
      errorsOf(
        snapshot({
          'vs-code-marketplace': {
            status: 'live',
            dashboard: 'https://marketplace.visualstudio.com/manage',
          },
        })
      )
    ).toEqual([
      'vs-code-marketplace: capturedAt is required unless status is unknown',
      'vs-code-marketplace: capturedBy is required unless status is unknown',
      'vs-code-marketplace: expiresAt is required unless status is unknown',
    ]);
  });

  test('rejects a capturedAt in the future', () => {
    expect(
      errorsOf(
        snapshot({
          'chrome-web-store': {
            status: 'approved',
            capturedAt: '2026-12-20',
            capturedBy: 'product',
            dashboard: 'https://chromewebstore.google.com/devconsole',
            expiresAt: '2027-03-31',
          },
        })
      )
    ).toEqual(['chrome-web-store: capturedAt must not be in the future']);
  });

  test('rejects an expired capture', () => {
    expect(
      errorsOf(
        snapshot({
          'chrome-web-store': {
            status: 'live',
            capturedAt: '2026-09-01',
            capturedBy: 'product',
            dashboard: 'https://chromewebstore.google.com/devconsole',
            expiresAt: '2026-12-18',
          },
        })
      )
    ).toEqual([
      'chrome-web-store: capture expired on 2026-12-18, re-capture or set status to unknown',
    ]);
  });

  test('rejects a non-https dashboard', () => {
    expect(
      errorsOf(
        snapshot({
          'edge-add-ons': {
            status: 'unknown',
            dashboard: 'partner.microsoft.com',
          },
        })
      )
    ).toEqual(['edge-add-ons: dashboard must be an https URL']);
  });

  test('rejects a non-https listing', () => {
    expect(
      errorsOf(
        snapshot({
          'edge-add-ons': {
            status: 'unknown',
            dashboard: 'https://partner.microsoft.com/dashboard/microsoftedge/overview',
            listing: 'chromewebstore.google.com/detail/abc',
          },
        })
      )
    ).toEqual(['edge-add-ons: listing must be an https URL']);
  });
});
