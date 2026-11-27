describe('service worker wiring', () => {
  beforeEach(() => {
    jest.resetModules();
    (globalThis as any).chrome = {
      storage: {
        local: {
          get: jest.fn().mockResolvedValue({}),
          set: jest.fn().mockResolvedValue(undefined),
          remove: jest.fn().mockResolvedValue(undefined),
        },
        session: {
          get: jest.fn().mockResolvedValue({}),
          set: jest.fn().mockResolvedValue(undefined),
          remove: jest.fn().mockResolvedValue(undefined),
          setAccessLevel: jest.fn().mockResolvedValue(undefined),
        },
        managed: { get: jest.fn().mockResolvedValue({}) },
        sync: {
          get: jest.fn().mockResolvedValue({}),
          set: jest.fn().mockResolvedValue(undefined),
        },
        onChanged: { addListener: jest.fn(), removeListener: jest.fn() },
      },
      runtime: {
        id: 'test-extension-id',
        getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
        sendMessage: jest.fn().mockResolvedValue({}),
        sendNativeMessage: jest.fn(),
        onMessage: { addListener: jest.fn() },
        onInstalled: { addListener: jest.fn() },
        onStartup: { addListener: jest.fn() },
      },
      tabs: {
        query: jest.fn().mockResolvedValue([]),
        get: jest.fn(),
        create: jest.fn(),
        sendMessage: jest.fn().mockResolvedValue(undefined),
        onActivated: { addListener: jest.fn() },
        onUpdated: { addListener: jest.fn() },
      },
      action: {
        setIcon: jest.fn(),
        setBadgeText: jest.fn(),
      },
      alarms: {
        create: jest.fn(),
        clear: jest.fn().mockResolvedValue(undefined),
        onAlarm: { addListener: jest.fn() },
      },
      offscreen: {
        hasDocument: jest.fn().mockResolvedValue(false),
        createDocument: jest.fn().mockResolvedValue(undefined),
        closeDocument: jest.fn().mockResolvedValue(undefined),
      },
    };
  });

  test('registers exactly one listener per async concern', async () => {
    await import('../../src/background/service-worker');

    expect((chrome.runtime.onMessage.addListener as jest.Mock)).toHaveBeenCalledTimes(1);
    expect((chrome.runtime.onInstalled.addListener as jest.Mock)).toHaveBeenCalledTimes(1);
    expect((chrome.runtime.onStartup.addListener as jest.Mock)).toHaveBeenCalledTimes(1);
    expect((chrome.alarms.onAlarm.addListener as jest.Mock)).toHaveBeenCalledTimes(1);
    expect((chrome.storage.onChanged.addListener as jest.Mock)).toHaveBeenCalledTimes(1);
  });
});
