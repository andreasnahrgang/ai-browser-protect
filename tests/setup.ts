import { TextDecoder, TextEncoder } from 'node:util';

// jsdom does not expose the encoding globals. The shared helpers construct
// them lazily, but tests and production modules call them here, so provide the
// Node implementations before any test module is imported.
Object.assign(globalThis, { TextDecoder, TextEncoder });

// Mock Chrome extension APIs for testing
// The stub covers the API surface production code
// touches. Individual tests override or extend these parts with richer mocks.
(globalThis as any).chrome = {
  storage: {
    local: {
      get: jest.fn().mockResolvedValue({}),
      set: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
      getBytesInUse: jest
        .fn()
        .mockRejectedValue(new Error('chrome.storage.local.getBytesInUse is not mocked')),
      clear: jest.fn().mockResolvedValue(undefined),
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
    // Managed storage (Intune policy). No value by default — tests that need
    // tenant rules mock `get` themselves.
    managed: {
      get: jest.fn().mockResolvedValue({}),
    },
    sync: {
      get: jest.fn().mockResolvedValue({}),
      set: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
      clear: jest.fn().mockResolvedValue(undefined),
    },
    onChanged: {
      addListener: jest.fn(),
    },
  },
  runtime: {
    id: 'test-extension-id',
    getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
    getManifest: jest.fn(() => ({
      background: { service_worker: 'background/service-worker.js' },
    })),
    sendMessage: jest.fn().mockResolvedValue({}),
    onMessage: {
      addListener: jest.fn(),
    },
    // Native messaging (Company Secrets tenant rules). No host is registered
    // in the test environment; tests that exercise the native path replace
    // this dynamically.
    sendNativeMessage: jest
      .fn()
      .mockRejectedValue(new Error('Native messaging host not registered')),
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
