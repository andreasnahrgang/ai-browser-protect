import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import type { Settings } from '../../src/shared/message-types';
import { loadSettings, saveSettings } from '../../src/shared/storage';

/** `typingReview` is the S2 setting the send gate reads; a stored value that is
 *  not one of the four modes must never reach the gate (ADR 0020). */
describe('typing review setting normalization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test.each(['off', 'assistive', 'warn', 'block'] as const)(
    'keeps the valid mode %s',
    async (mode) => {
      (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
        pg_settings: { ...DEFAULT_SETTINGS, typingReview: mode },
      });

      await expect(loadSettings()).resolves.toEqual(
        expect.objectContaining({ typingReview: mode }),
      );
    },
  );

  test.each([['shout'], [''], [1], [null], [undefined]])(
    'falls back to off for the invalid stored value %p',
    async (stored) => {
      (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
        pg_settings: { ...DEFAULT_SETTINGS, typingReview: stored },
      });

      await expect(loadSettings()).resolves.toEqual(
        expect.objectContaining({ typingReview: DEFAULT_SETTINGS.typingReview }),
      );
    },
  );

  test('refuses to save an invalid mode as anything but off', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValueOnce({
      pg_settings: DEFAULT_SETTINGS,
    });

    // Simulates a hand-edited or migrated store, not a typed call site.
    await saveSettings({ typingReview: 'shout' } as unknown as Partial<Settings>);

    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      pg_settings: expect.objectContaining({ typingReview: 'off' }),
    });
  });
});
