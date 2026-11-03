/**
 * @jest-environment jsdom
 */

/**
 * Boot-order pin: `content-script.ts` is the bundle entry while
 * `content-session.ts` stays import-safe, so loading the entry must start
 * exactly one session and register its runtime message listener synchronously,
 * before any awaited state restoration. Review is disabled in the stored
 * settings here so startup stops before it wires the page, keeping the
 * assertion focused on the boot call.
 */
describe('content session entry', () => {
  test('loading the entry starts one session and registers its listener', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValue({
      pg_settings: { enabled: false },
    });

    await import('../../../src/content/content-script');

    expect(chrome.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
  });
});
