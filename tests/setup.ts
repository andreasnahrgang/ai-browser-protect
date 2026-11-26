// Mock Chrome extension APIs for testing
(globalThis as any).chrome = {
  storage: {
    local: {
      get: jest.fn().mockResolvedValue({}),
      set: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
    },
    // Where conversation records go for a profile with cross-session memory
    // switched off. Present here because production code must degrade rather
    // than fail when it is missing — tests that need it to be absent delete it
    // explicitly.
    session: {
      get: jest.fn().mockResolvedValue({}),
      set: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
      setAccessLevel: jest.fn().mockResolvedValue(undefined),
    },
    // Enterprise policy. Empty by default; tests that exercise managed policy
    // override the resolved value.
    managed: {
      get: jest.fn().mockResolvedValue({}),
    },
    sync: {
      get: jest.fn().mockResolvedValue({}),
      set: jest.fn().mockResolvedValue(undefined),
    },
    onChanged: {
      addListener: jest.fn(),
      removeListener: jest.fn(),
    },
  },
  runtime: {
    id: 'test-extension-id',
    getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
    sendMessage: jest.fn().mockResolvedValue({}),
    sendNativeMessage: jest.fn(),
  },
  tabs: {
    query: jest.fn().mockResolvedValue([]),
    sendMessage: jest.fn().mockResolvedValue(undefined),
  },
  alarms: {
    create: jest.fn(),
    clear: jest.fn().mockResolvedValue(undefined),
    onAlarm: {
      addListener: jest.fn(),
    },
  },
};
