// Route-level coverage for the CANCEL_DETECTION contract. The pieces are
// unit-tested separately (owner map, tombstones, offscreen forwarding), but the
// composition is what the extension actually depends on: only the tab that
// started a detection may cancel it, the cancel is forwarded to the offscreen
// executor with that tab's scope, and a channel that breaks after a cancel is
// reported as DETECTION_CANCELED rather than as a failed detection.

import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import { detectionCanceledResponse } from '../../src/shared/protocol/message-types';
import { SETTINGS_KEY } from '../../src/shared/persistence/storage';

jest.mock('../../src/background/company-secrets/company-secrets-runtime', () => ({
  initializeCompanySecrets: jest.fn(async () => undefined),
  initializeCompanySecretsWithin: jest.fn(async () => ({ settled: true })),
  syncCompanySecretsOnAlarm: jest.fn(async () => undefined),
}));

const RUNTIME_ID = 'abcdefgh';
const REQUEST_ID = 'req-1';

const CONTENT_SENDER = {
  id: RUNTIME_ID,
  tab: { id: 3, url: 'https://chatgpt.com/' },
} as chrome.runtime.MessageSender;
const OTHER_TAB_SENDER = {
  id: RUNTIME_ID,
  tab: { id: 9, url: 'https://chatgpt.com/' },
} as chrome.runtime.MessageSender;

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(reason: unknown): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let store: Record<string, unknown>;
let messageListener:
  ((message: unknown, sender: unknown, sendResponse: (r: unknown) => void) => boolean) | undefined;
let detectForwarded: Deferred<void>;
let detectionReply: Deferred<unknown>;
let forwardedCancels: Array<{ type: string; payload: Record<string, unknown> }>;

async function importWorker(): Promise<void> {
  jest.resetModules();
  // No idle-unload timer: its setTimeout would outlive the test run.
  store = { [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, localAiUnloadTimeoutMs: null } };
  messageListener = undefined;
  detectForwarded = deferred<void>();
  detectionReply = deferred<unknown>();
  forwardedCancels = [];

  const hasDocument = jest.fn(async () => false);
  const createDocument = jest.fn(async () => undefined);
  const closeDocument = jest.fn(async () => undefined);

  const sendMessage = jest.fn(
    (message: { type?: string; payload?: { requestId?: string } }): Promise<unknown> => {
      switch (message?.type) {
        case 'OFFSCREEN_PING':
          return Promise.resolve({ type: 'OFFSCREEN_PONG' });
        case 'CANCEL_DETECTION':
          forwardedCancels.push(message as (typeof forwardedCancels)[number]);
          return Promise.resolve(detectionCanceledResponse(message.payload?.requestId ?? ''));
        case 'DETECT_PII':
          detectForwarded.resolve(undefined);
          return detectionReply.promise;
        default:
          return Promise.resolve({});
      }
    },
  );

  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async (key: string) => ({ [key]: store[key] })),
        set: jest.fn(async (value: Record<string, unknown>) => {
          Object.assign(store, value);
        }),
        remove: jest.fn(async (key: string) => {
          delete store[key];
        }),
      },
      onChanged: { addListener: jest.fn() },
    },
    runtime: {
      id: RUNTIME_ID,
      sendMessage,
      onMessage: {
        addListener: jest.fn((listener: unknown) => {
          messageListener = listener as typeof messageListener;
        }),
      },
      onInstalled: { addListener: jest.fn() },
      onStartup: { addListener: jest.fn() },
      getURL: jest.fn((path: string) => `chrome-extension://abcdefgh/${path}`),
    },
    offscreen: {
      hasDocument,
      createDocument,
      closeDocument,
    },
    tabs: {
      query: jest.fn().mockResolvedValue([]),
      get: jest.fn(),
      create: jest.fn(),
      onActivated: { addListener: jest.fn() },
      onUpdated: { addListener: jest.fn() },
    },
    action: { setIcon: jest.fn(), setBadgeText: jest.fn() },
    alarms: {
      create: jest.fn(),
      clear: jest.fn().mockResolvedValue(undefined),
      onAlarm: { addListener: jest.fn() },
    },
  };

  await import('../../src/background/service-worker');
}

function dispatch(message: unknown, sender: chrome.runtime.MessageSender): Promise<unknown> {
  return new Promise<unknown>((resolve) => {
    messageListener?.(message, sender, resolve);
  });
}

const detectRequest = (requestId: string): unknown => ({
  type: 'DETECT_PII',
  payload: { text: 'Email ada@example.com', requestId },
});

const cancelRequest = (requestId: string): unknown => ({
  type: 'CANCEL_DETECTION',
  payload: { requestId },
});

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('condition was not met in time');
}

describe('background cancellation routes', () => {
  beforeEach(importWorker);

  test('forwards a cancellation from the owning tab with that tab scope', async () => {
    const detection = dispatch(detectRequest(REQUEST_ID), CONTENT_SENDER);
    await detectForwarded.promise;

    await expect(dispatch(cancelRequest(REQUEST_ID), CONTENT_SENDER)).resolves.toEqual(
      detectionCanceledResponse(REQUEST_ID),
    );

    await waitFor(() => forwardedCancels.length === 1);
    expect(forwardedCancels[0]).toEqual({
      type: 'CANCEL_DETECTION',
      payload: { requestId: REQUEST_ID, ownerScope: 'tab:3:0' },
    });

    detectionReply.reject(new Error('Receiving end does not exist'));
    await detection;
  });

  test('rejects a cancellation from another tab without forwarding it', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const detection = dispatch(detectRequest(REQUEST_ID), CONTENT_SENDER);
    await detectForwarded.promise;

    await expect(dispatch(cancelRequest(REQUEST_ID), OTHER_TAB_SENDER)).resolves.toEqual({
      ok: false,
      error: 'Unauthorized sender',
    });
    expect(forwardedCancels).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(
      '[PG:background] Rejected cancellation from a non-owning caller',
      expect.objectContaining({
        requestId: REQUEST_ID,
        senderScope: 'tab:9:0',
        ownerScopes: ['tab:3:0'],
      }),
    );

    detectionReply.reject(new Error('Receiving end does not exist'));

    // No tombstone was armed, so the broken channel is still a failed
    // detection rather than a cancellation.
    await expect(detection).resolves.toEqual({ ok: false, error: expect.any(String) });
    warn.mockRestore();
  });

  test('reports a channel broken after a cancel as canceled, not failed', async () => {
    const detection = dispatch(detectRequest(REQUEST_ID), CONTENT_SENDER);
    await detectForwarded.promise;

    await dispatch(cancelRequest(REQUEST_ID), CONTENT_SENDER);
    await waitFor(() => forwardedCancels.length === 1);

    detectionReply.reject(new Error('Receiving end does not exist'));

    await expect(detection).resolves.toEqual(detectionCanceledResponse(REQUEST_ID));
  });
});
