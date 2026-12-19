import { DEFAULT_SETTINGS } from '../../src/shared/constants';

type MessageListener = (message: any, sender: any, sendResponse: (response: any) => void) => boolean;

const NO_RESPONSE = Symbol('no-response');
const SETTINGS_KEY = 'pg_settings';
const AUDIT_STORAGE_KEY = 'pg_audit_log';
const OPTIONS_SENDER = {
  id: 'test-extension-id',
  url: 'chrome-extension://test-extension-id/options/options.html',
};
const CONTENT_SENDER = {
  id: 'test-extension-id',
  url: 'https://chatgpt.com/c/1',
  tab: { id: 7, url: 'https://chatgpt.com/c/1' },
};
const EXISTING_EVENT = {
  version: 1, id: 'evt_existing', sequence: 1, timestamp: 1_700_000_000_000,
  type: 'policy.changed', severity: 'warning', source: 'background',
  actorId: 'actor', deviceId: 'device', prevHash: 'GENESIS', hash: 'a'.repeat(64),
};

async function setupHarness(opts: {
  settings?: Record<string, unknown>;
  stored?: Record<string, unknown>;
} = {}) {
  jest.resetModules();
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, ...opts.settings },
    ...opts.stored,
  };
  let listener: MessageListener | undefined;

  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async (key: string) => ({ [key]: store[key] })),
        set: jest.fn(async (value: Record<string, unknown>) => { Object.assign(store, value); }),
        remove: jest.fn(async (key: string) => { delete store[key]; }),
      },
      onChanged: { addListener: jest.fn() },
    },
    runtime: {
      id: 'test-extension-id',
      onMessage: { addListener: jest.fn((fn: MessageListener) => { listener = fn; }) },
      sendMessage: jest.fn(async () => ({})),
      getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
    },
    tabs: { create: jest.fn(), query: jest.fn().mockResolvedValue([]), sendMessage: jest.fn() },
  };

  const { registerBackgroundMessageRouter } = await import('../../src/background/message-router');
  registerBackgroundMessageRouter();

  return {
    store,
    localGet: (globalThis as any).chrome.storage.local.get as jest.Mock,
    send: (message: any, sender: any = OPTIONS_SENDER) => new Promise<any>((resolve) => {
      const keepChannel = listener?.(message, sender, resolve);
      if (keepChannel === false) resolve(NO_RESPONSE);
    }),
  };
}

describe('background message router audit arms', () => {
  test('AUDIT_APPEND appends the payload with source derived from the sender', async () => {
    const h = await setupHarness();

    const response = await h.send({
      type: 'AUDIT_APPEND',
      payload: {
        type: 'detection.completed', severity: 'warning', source: 'background',
        spanCount: 2, categories: { PERSON: 2 }, text: 'must be dropped',
      },
    }, CONTENT_SENDER);

    expect(response).toEqual({
      type: 'AUDIT_APPEND_RESULT',
      payload: { accepted: true, sequence: 1 },
    });
    const log = h.store[AUDIT_STORAGE_KEY] as { events: Array<Record<string, unknown>> };
    expect(log.events).toHaveLength(1);
    expect(log.events[0]).toMatchObject({
      version: 1, sequence: 1, type: 'detection.completed', severity: 'warning',
      source: 'content', spanCount: 2, categories: { PERSON: 2 }, prevHash: 'GENESIS',
    });
    expect(log.events[0].text).toBeUndefined();
  });

  test('AUDIT_APPEND reports accepted without a sequence when auditing is disabled', async () => {
    const h = await setupHarness({ settings: { auditEnabled: false } });

    const response = await h.send({
      type: 'AUDIT_APPEND', payload: { type: 'policy.changed' },
    }, OPTIONS_SENDER);

    expect(response).toEqual({ type: 'AUDIT_APPEND_RESULT', payload: { accepted: true } });
    expect(h.store[AUDIT_STORAGE_KEY]).toBeUndefined();
  });

  test('AUDIT_APPEND maps audit validation errors to accepted false', async () => {
    const h = await setupHarness();

    const response = await h.send({
      type: 'AUDIT_APPEND', payload: { type: 'not.an-audit-event' },
    }, OPTIONS_SENDER);

    expect(response).toEqual({ type: 'AUDIT_APPEND_RESULT', payload: { accepted: false } });
    expect(h.store[AUDIT_STORAGE_KEY]).toBeUndefined();
  });

  test('AUDIT_APPEND maps a broken store to accepted false without rewriting it', async () => {
    const existing = { version: 1, events: [EXISTING_EVENT], checkpoint: null };
    const h = await setupHarness({ stored: { [AUDIT_STORAGE_KEY]: existing } });

    const response = await h.send({
      type: 'AUDIT_APPEND', payload: { type: 'policy.changed' },
    }, OPTIONS_SENDER);

    expect(response).toEqual({ type: 'AUDIT_APPEND_RESULT', payload: { accepted: false } });
    expect(h.store[AUDIT_STORAGE_KEY]).toEqual(existing);
  });

  test('AUDIT_VERIFY returns the empty-store verification result', async () => {
    const h = await setupHarness();

    const response = await h.send({ type: 'AUDIT_VERIFY' }, OPTIONS_SENDER);

    expect(response).toEqual({
      type: 'AUDIT_VERIFY_RESULT',
      payload: { ok: true, count: 0, checkpointOk: true, reason: 'empty' },
    });
  });

  test('AUDIT_VERIFY returns checkpoint-missing for events without a checkpoint', async () => {
    const h = await setupHarness({
      stored: { [AUDIT_STORAGE_KEY]: { version: 1, events: [EXISTING_EVENT], checkpoint: null } },
    });

    const response = await h.send({ type: 'AUDIT_VERIFY' }, OPTIONS_SENDER);

    expect(response).toEqual({
      type: 'AUDIT_VERIFY_RESULT',
      payload: { ok: false, count: 1, checkpointOk: false, reason: 'checkpoint-missing' },
    });
  });

  test('AUDIT_VERIFY maps target failures to error envelopes with instanceof mapping', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const errorHarness = await setupHarness();
      errorHarness.localGet.mockRejectedValueOnce(new Error('verify exploded'));
      expect(await errorHarness.send({ type: 'AUDIT_VERIFY' }, OPTIONS_SENDER))
        .toEqual({ error: 'verify exploded' });

      const stringHarness = await setupHarness();
      stringHarness.localGet.mockRejectedValueOnce('plain failure');
      expect(await stringHarness.send({ type: 'AUDIT_VERIFY' }, OPTIONS_SENDER))
        .toEqual({ error: 'plain failure' });
    } finally {
      errorSpy.mockRestore();
    }
  });

  test('AUDIT_EXPORT returns the empty-store export envelope', async () => {
    const h = await setupHarness();
    const now = 1_700_000_000_000;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const response = await h.send({ type: 'AUDIT_EXPORT' }, OPTIONS_SENDER);
      expect(response).toEqual({
        type: 'AUDIT_EXPORT_RESULT',
        payload: { version: 1, exportedAt: now, checkpoint: null, events: [], signature: null },
      });
    } finally {
      nowSpy.mockRestore();
    }
  });

  test('AUDIT_EXPORT maps target failures to an error envelope', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const h = await setupHarness();
      h.localGet.mockRejectedValueOnce(new Error('export exploded'));
      expect(await h.send({ type: 'AUDIT_EXPORT' }, OPTIONS_SENDER))
        .toEqual({ error: 'export exploded' });
    } finally {
      errorSpy.mockRestore();
    }
  });

  // INTENT (confirmed 2026-12-19): PII_RESULT is deliberately absent from ALLOWED_CONTEXTS;
  // the never-reachable router arm was removed. This pin keeps the rejection as a regression guard.
  test('rejects PII_RESULT as unknown-type before routing', async () => {
    const h = await setupHarness();

    const response = await h.send({
      type: 'PII_RESULT',
      payload: { requestId: 'req-1', spans: [], timings: { totalMs: 0 } },
    }, OPTIONS_SENDER);

    expect(response).toBe(NO_RESPONSE);
  });
});
