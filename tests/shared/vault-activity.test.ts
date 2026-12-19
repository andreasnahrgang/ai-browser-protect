const ORIGINAL_CHROME = (globalThis as { chrome?: unknown }).chrome;

describe('touchVaultActivity', () => {
  let currentNow: number;
  let touchVaultActivity: () => Promise<void>;

  beforeEach(() => {
    (globalThis as { chrome?: unknown }).chrome = ORIGINAL_CHROME;
    (chrome.runtime.sendMessage as jest.Mock).mockReset().mockResolvedValue({});
    currentNow = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => currentNow);
    jest.resetModules();
    ({ touchVaultActivity } = require('../../src/shared/crypto/vault-activity'));
  });

  afterEach(() => {
    (globalThis as { chrome?: unknown }).chrome = ORIGINAL_CHROME;
    jest.restoreAllMocks();
  });

  test('is a no-op when chrome is undefined', async () => {
    Reflect.deleteProperty(globalThis, 'chrome');

    await expect(touchVaultActivity()).resolves.toBeUndefined();
  });

  test('is a no-op when runtime.sendMessage is unavailable', async () => {
    (globalThis as { chrome?: unknown }).chrome = {};
    await expect(touchVaultActivity()).resolves.toBeUndefined();

    (globalThis as { chrome?: unknown }).chrome = { runtime: {} };
    await expect(touchVaultActivity()).resolves.toBeUndefined();
  });

  test('sends VAULT_ACTIVITY on the first touch', async () => {
    const sendMessage = chrome.runtime.sendMessage as jest.Mock;

    await touchVaultActivity();

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'VAULT_ACTIVITY' });
  });

  test('suppresses touches within the 15 second window and allows the boundary', async () => {
    const sendMessage = chrome.runtime.sendMessage as jest.Mock;
    currentNow = 100_000;

    await touchVaultActivity();
    expect(sendMessage).toHaveBeenCalledTimes(1);

    currentNow = 100_000 + 14_999;
    await touchVaultActivity();
    expect(sendMessage).toHaveBeenCalledTimes(1);

    currentNow = 100_000 + 15_000;
    await touchVaultActivity();
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  test('swallows send failures and allows an immediate retry', async () => {
    const sendMessage = chrome.runtime.sendMessage as jest.Mock;
    sendMessage.mockRejectedValueOnce(new Error('service worker asleep'));
    currentNow = 200_000;

    await expect(touchVaultActivity()).resolves.toBeUndefined();
    expect(sendMessage).toHaveBeenCalledTimes(1);

    await touchVaultActivity();
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  test('swallows synchronous send errors and resets the throttle', async () => {
    const sendMessage = chrome.runtime.sendMessage as jest.Mock;
    sendMessage.mockImplementationOnce(() => {
      throw new Error('extension context invalidated');
    });
    currentNow = 300_000;

    await expect(touchVaultActivity()).resolves.toBeUndefined();
    await touchVaultActivity();
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });
});
