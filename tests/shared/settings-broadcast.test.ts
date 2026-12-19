import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { broadcastSettings } from '../../src/shared/settings-broadcast';

const ORIGINAL_CHROME = (globalThis as { chrome?: unknown }).chrome;

describe('broadcastSettings', () => {
  beforeEach(() => {
    (globalThis as { chrome?: unknown }).chrome = ORIGINAL_CHROME;
    jest.clearAllMocks();
    (chrome.tabs.query as jest.Mock).mockReset().mockResolvedValue([]);
    (chrome.tabs.sendMessage as jest.Mock).mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    (globalThis as { chrome?: unknown }).chrome = ORIGINAL_CHROME;
  });

  test('is a no-op when chrome is undefined', async () => {
    Reflect.deleteProperty(globalThis, 'chrome');

    await expect(broadcastSettings(DEFAULT_SETTINGS)).resolves.toBeUndefined();
  });

  test('is a no-op when chrome.tabs or tabs.query is missing', async () => {
    (globalThis as { chrome?: unknown }).chrome = {};
    await expect(broadcastSettings(DEFAULT_SETTINGS)).resolves.toBeUndefined();

    (globalThis as { chrome?: unknown }).chrome = { tabs: {} };
    await expect(broadcastSettings(DEFAULT_SETTINGS)).resolves.toBeUndefined();
  });

  test('sends SETTINGS_UPDATED to every tab with a truthy id and skips the rest', async () => {
    const query = chrome.tabs.query as jest.Mock;
    const sendMessage = chrome.tabs.sendMessage as jest.Mock;
    query.mockResolvedValue([{ id: 1 }, { id: 2 }, {}, { id: 0 }, { id: null }]);
    const settings = { ...DEFAULT_SETTINGS };

    await broadcastSettings(settings);

    expect(query).toHaveBeenCalledWith({});
    expect(sendMessage).toHaveBeenCalledTimes(2);
    for (const id of [1, 2]) {
      expect(sendMessage).toHaveBeenCalledWith(id, {
        type: 'SETTINGS_UPDATED',
        payload: settings,
      });
    }
    expect(sendMessage.mock.calls[0][1].payload).toBe(settings);
  });

  test('resolves without sending when there are no tabs', async () => {
    await expect(broadcastSettings(DEFAULT_SETTINGS)).resolves.toBeUndefined();
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
  });

  test('waits for every tab send to settle before resolving', async () => {
    const query = chrome.tabs.query as jest.Mock;
    const sendMessage = chrome.tabs.sendMessage as jest.Mock;
    const resolvers: Array<() => void> = [];
    sendMessage.mockImplementation(
      () => new Promise<void>((resolve) => {
        resolvers.push(resolve);
      }),
    );
    query.mockResolvedValue([{ id: 1 }, { id: 2 }]);

    let resolved = false;
    const pending = broadcastSettings(DEFAULT_SETTINGS).then(() => {
      resolved = true;
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(resolvers).toHaveLength(2);
    expect(resolved).toBe(false);

    resolvers[0]();
    await Promise.resolve();
    expect(resolved).toBe(false);

    resolvers[1]();
    await pending;
    expect(resolved).toBe(true);
  });

  test('swallows a rejected sendMessage and still delivers to other tabs', async () => {
    const query = chrome.tabs.query as jest.Mock;
    const sendMessage = chrome.tabs.sendMessage as jest.Mock;
    query.mockResolvedValue([{ id: 1 }, { id: 2 }]);
    sendMessage.mockImplementation(async (id: number) => {
      if (id === 1) throw new Error('Receiving end does not exist');
      return undefined;
    });

    await expect(broadcastSettings(DEFAULT_SETTINGS)).resolves.toBeUndefined();
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  test('propagates a tabs.query failure', async () => {
    (chrome.tabs.query as jest.Mock).mockRejectedValueOnce(new Error('tabs unavailable'));

    await expect(broadcastSettings(DEFAULT_SETTINGS)).rejects.toThrow('tabs unavailable');
  });
});
