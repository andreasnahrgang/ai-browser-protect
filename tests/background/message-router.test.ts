import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { SYSTEM_CHECK_STORAGE_KEY, buildSystemCheckResult } from '../../src/shared/system-check-storage';
import { ADAPTER_HEALTH_STORAGE_KEY } from '../../src/shared/adapter-health';

jest.mock('../../src/background/company-secrets-sync', () => ({
  rollbackCompanyRules: jest.fn(),
  reapplyCachedCompanyRules: jest.fn(async () => 0),
}));

type MessageListener = (
  message: any,
  sender: any,
  sendResponse: (response: any) => void,
) => boolean;

const SETTINGS_KEY = 'pg_settings';
const FEEDBACK_KEY = 'pg_feedback';
const NO_RESPONSE = Symbol('no-response');

interface Harness {
  send: (message: any, sender?: any) => Promise<any>;
  store: Record<string, unknown>;
  sendMessage: jest.Mock;
  createDocument: jest.Mock;
  closeDocument: jest.Mock;
  hasDocument: jest.Mock;
}

async function setupHarness(opts: {
  settings?: Record<string, unknown>;
  systemStatus?: unknown;
  sendMessage?: (message: any) => unknown;
  nativeResponse?: (message: any) => unknown;
} = {}): Promise<Harness> {
  jest.resetModules();
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, ...opts.settings },
  };
  if (opts.systemStatus) store[SYSTEM_CHECK_STORAGE_KEY] = opts.systemStatus;

  let listener: MessageListener | undefined;

  const sendMessage = jest.fn(async (message: any) => {
    if (opts.sendMessage) {
      const result = opts.sendMessage(message);
      if (result !== undefined) return result;
    }
    if (message?.type === 'OFFSCREEN_PING') return { type: 'OFFSCREEN_PONG' };
    if (message?.type === 'DETECT_PII') {
      return { type: 'PII_RESULT', payload: { requestId: message.payload.requestId, spans: [] } };
    }
    if (message?.type === 'GET_NER_STATUS') {
      return { type: 'NER_STATUS', payload: { mode: 'transformers', state: 'idle' } };
    }
    return {};
  });

  const createDocument = jest.fn().mockResolvedValue(undefined);
  const closeDocument = jest.fn().mockResolvedValue(undefined);
  const hasDocument = jest.fn().mockResolvedValue(false);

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
      sendMessage,
      sendNativeMessage: jest.fn(async (_host: string, message: any) =>
        opts.nativeResponse ? opts.nativeResponse(message) : {}
      ),
      getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
    },
    tabs: {
      create: jest.fn(),
      query: jest.fn().mockResolvedValue([]),
      sendMessage: jest.fn(),
    },
    offscreen: { hasDocument, createDocument, closeDocument },
  };

  const { registerBackgroundMessageRouter } = await import('../../src/background/message-router');
  registerBackgroundMessageRouter();

  return {
    send: (message: any, sender?: any) => new Promise<any>((resolve) => {
      const type = message?.type;
      const senderForType = sender ?? (
        ['DETECT_PII', 'CANCEL_DETECTION', 'LOG_FEEDBACK', 'SUPPORTED_PAGE_ACTIVITY', 'ADAPTER_HEALTH', 'DISMISS_CRITICAL_LOCAL_AI_MODAL', 'VAULT_ACTIVITY'].includes(type)
          ? { id: 'test-extension-id', url: 'https://chatgpt.com/c/1', tab: { id: 7, url: 'https://chatgpt.com/c/1' } }
          : { id: 'test-extension-id', url: 'chrome-extension://test-extension-id/options/options.html' }
      );
      const keepChannel = listener?.(message, senderForType, resolve);
      if (keepChannel === false) resolve(NO_RESPONSE);
    }),
    store,
    sendMessage,
    createDocument,
    closeDocument,
    hasDocument,
  };
}

/** The stored audit events, in append order. */
function auditEvents(h: Harness): Array<{ type: string }> {
  const log = h.store['pg_audit_log'] as { events?: Array<{ type: string }> } | undefined;
  return log?.events ?? [];
}

describe('background message router', () => {
  test('forwards DETECT_PII with config resolved from settings and relays the result', async () => {
    const h = await setupHarness({ settings: { nerProvider: 'transformers' } });

    const response = await h.send({
      type: 'DETECT_PII',
      payload: { text: 'hello', requestId: 'r1' },
    });

    expect(response).toEqual({
      type: 'PII_RESULT',
      payload: { requestId: 'r1', spans: [] },
    });
    expect(h.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'DETECT_PII',
      payload: expect.objectContaining({
        requestId: 'r1',
        text: 'hello',
        config: expect.objectContaining({ ner_provider: 'transformers' }),
      }),
    }));
    expect(h.createDocument).toHaveBeenCalledTimes(1);
  });

  test('translates a DETECT_PII forwarding failure into an empty PII_RESULT with the error', async () => {
    const h = await setupHarness({
      sendMessage: (message) => {
        if (message?.type === 'DETECT_PII') throw new Error('offscreen exploded');
        return undefined;
      },
    });

    const response = await h.send({
      type: 'DETECT_PII',
      payload: { text: 'hello', requestId: 'r2' },
    });

    expect(response).toEqual({
      type: 'PII_RESULT',
      payload: { requestId: 'r2', spans: [], timings: { totalMs: 0 } },
      error: 'offscreen exploded',
    });
  });

  test('runs a typing-origin detection but writes no audit event for it', async () => {
    const h = await setupHarness();

    const response = await h.send({
      type: 'DETECT_PII',
      payload: { text: 'max@example.com', requestId: 'typing-1', origin: 'typing' },
    });

    expect(response).toEqual({
      type: 'PII_RESULT',
      payload: { requestId: 'typing-1', spans: [] },
    });
    expect(h.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'DETECT_PII', payload: expect.objectContaining({ origin: 'typing' }) }),
    );
    expect(auditEvents(h)).toHaveLength(0);
  });

  test('writes no audit event when a typing-origin detection fails', async () => {
    const h = await setupHarness({
      sendMessage: (message) => {
        if (message?.type === 'DETECT_PII') throw new Error('offscreen exploded');
        return undefined;
      },
    });

    const response = await h.send({
      type: 'DETECT_PII',
      payload: { text: 'max@example.com', requestId: 'typing-2', origin: 'typing' },
    });

    expect(response).toMatchObject({ type: 'PII_RESULT', error: 'offscreen exploded' });
    expect(auditEvents(h)).toHaveLength(0);
  });

  test('keeps auditing paste and pre-send detections', async () => {
    const h = await setupHarness();

    await h.send({
      type: 'DETECT_PII',
      payload: { text: 'hello', requestId: 'paste-1', origin: 'paste' },
    });
    await h.send({
      type: 'DETECT_PII',
      payload: { text: 'hello', requestId: 'pre-send-1', origin: 'pre-send' },
    });
    await h.send({ type: 'DETECT_PII', payload: { text: 'hello', requestId: 'plain-1' } });

    expect(auditEvents(h).map((event) => event.type)).toEqual([
      'detection.completed',
      'detection.completed',
      'detection.completed',
    ]);
  });

  test('a canceled request id turns a later forwarding failure into DETECTION_CANCELED', async () => {
    jest.useFakeTimers();
    try {
      let failDetection = false;
      const h = await setupHarness({
        sendMessage: (message) => {
          if (message?.type === 'DETECT_PII' && failDetection) throw new Error('channel closed');
          return undefined;
        },
      });

      const canceled = await h.send({
        type: 'CANCEL_DETECTION',
        payload: { requestId: 'r3' },
      });
      expect(canceled).toEqual({
        type: 'DETECTION_CANCELED',
        payload: { requestId: 'r3' },
      });

      failDetection = true;
      const response = await h.send({
        type: 'DETECT_PII',
        payload: { text: 'hello', requestId: 'r3' },
      });

      expect(response).toEqual({
        type: 'DETECTION_CANCELED',
        payload: { requestId: 'r3' },
      });
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('logs feedback and acknowledges', async () => {
    const h = await setupHarness();

    const response = await h.send({
      type: 'LOG_FEEDBACK',
      payload: {
        text: 'Alice',
        detectedType: 'PERSON',
        correctedType: 'NOT_PII',
        context: 'ctx',
        timestamp: 1,
      },
    });

    expect(response).toEqual({ ok: true });
    expect(h.store[FEEDBACK_KEY]).toEqual([
      expect.objectContaining({ text: 'Alice', correctedType: 'NOT_PII' }),
    ]);
  });

  test('rejects company rule rollback when the kill switch is active', async () => {
    const h = await setupHarness({ settings: { enabled: false } });
    const rollback = jest.requireMock('../../src/background/company-secrets-sync')
      .rollbackCompanyRules as jest.Mock;

    const response = await h.send({ type: 'ROLLBACK_COMPANY_RULES' });

    expect(response).toMatchObject({
      type: 'ROLLBACK_COMPANY_RULES_RESULT',
      payload: {
        success: false,
        applied: 0,
        error: 'Company rules are disabled or locked by the kill switch.',
      },
    });
    expect(rollback).not.toHaveBeenCalled();
  });

  test('rolls back company rules on the admin path and audits the change', async () => {
    const h = await setupHarness({ settings: { companySecrets: { enabled: true } } });
    const rollback = jest.requireMock('../../src/background/company-secrets-sync')
      .rollbackCompanyRules as jest.Mock;
    rollback.mockResolvedValue({ applied: 2, skipped: 1 });

    const response = await h.send({ type: 'ROLLBACK_COMPANY_RULES' });

    expect(rollback).toHaveBeenCalledTimes(1);
    expect(response).toEqual({
      type: 'ROLLBACK_COMPANY_RULES_RESULT',
      payload: { success: true, applied: 2, skipped: 1 },
    });
    const audit = h.store['pg_audit_log'] as
      | { events?: Array<{ reasonCode?: string }> }
      | undefined;
    expect(audit?.events?.some((event) => event.reasonCode === 'company-rules-rollback')).toBe(
      true,
    );
  });

  test('returns a rollback failure as a payload error', async () => {
    const h = await setupHarness({ settings: { companySecrets: { enabled: true } } });
    const rollback = jest.requireMock('../../src/background/company-secrets-sync')
      .rollbackCompanyRules as jest.Mock;
    rollback.mockRejectedValue(new Error('No cached rules available for rollback'));

    const response = await h.send({ type: 'ROLLBACK_COMPANY_RULES' });

    expect(response).toMatchObject({
      type: 'ROLLBACK_COMPANY_RULES_RESULT',
      payload: {
        success: false,
        applied: 0,
        error: 'No cached rules available for rollback',
      },
    });
  });

  test('opens the requested options URL in a new tab', async () => {
    const h = await setupHarness();

    const response = await h.send({
      type: 'OPEN_OPTIONS_PAGE',
      payload: { url: 'chrome-extension://test-extension-id/options/options.html#vault-section' },
    });

    expect(response).toEqual({ ok: true });
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: 'chrome-extension://test-extension-id/options/options.html#vault-section',
    });
  });

  test('returns the stored system compatibility status', async () => {
    const stored = buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, 100);
    const h = await setupHarness({ systemStatus: stored });

    const response = await h.send({ type: 'GET_SYSTEM_COMPATIBILITY_STATUS' });

    expect(response).toEqual({
      type: 'SYSTEM_COMPATIBILITY_STATUS',
      payload: expect.objectContaining({ tier: 'ok', browserMemoryGb: 32 }),
    });
    expect(h.sendMessage).not.toHaveBeenCalled();
  });

  test('does not listen for message types outside the background router', async () => {
    const h = await setupHarness();

    const response = await h.send({ type: 'GET_PAGE_PROTECTION_STATE' });

    expect(response).toBe(NO_RESPONSE);
  });

  test('records adapter health reports', async () => {
    const h = await setupHarness();
    const response = await h.send({
      type: 'ADAPTER_HEALTH',
      payload: {
        host: 'chatgpt.com',
        adapter: 'ChatGPT',
        status: 'ok',
        inputFound: true,
        responseCount: 1,
        userMessageCount: 1,
        checkedAt: 10,
      },
    });

    expect(response).toEqual({ success: true });
    expect(h.store[ADAPTER_HEALTH_STORAGE_KEY]).toEqual(
      expect.objectContaining({ 'chatgpt.com': expect.objectContaining({ status: 'ok' }) }),
    );
  });

  test('relays GET_SIEM_STATUS to the native host and returns metadata only', async () => {
    const h = await setupHarness({
      settings: { siem: { enabled: true, authMode: 'mtls' } },
      nativeResponse: (message) => {
        if (message.type !== 'GET_SIEM_STATUS') return {};
        return {
          success: true,
          siemStatus: {
            enabled: true,
            authMode: 'mtls',
            endpointHost: 'siem.example:443',
            certPresent: true,
            certDaysLeft: 45,
            rotationWarning: false,
            spoolEntries: 2,
            spoolDropped: 0,
            authToken: 'must-not-reach-options',
            certFile: 'C:\\pki\\client.pem',
          },
        };
      },
    });

    const response = await h.send({ type: 'GET_SIEM_STATUS' });

    expect(response.type).toBe('SIEM_STATUS');
    expect(response.payload.status).toEqual({
      enabled: true,
      authMode: 'mtls',
      endpointHost: 'siem.example:443',
      certPresent: true,
      certDaysLeft: 45,
      rotationWarning: false,
      spoolEntries: 2,
      spoolDropped: 0,
    });
    expect(JSON.stringify(response.payload)).not.toContain('must-not-reach-options');
    expect(JSON.stringify(response.payload)).not.toContain('client.pem');
    expect(chrome.runtime.sendNativeMessage).toHaveBeenCalledWith(
      'com.privacyguardrail.secrets',
      { type: 'GET_SIEM_STATUS', siem: { enabled: true, authMode: 'mtls' } },
    );
  });

  test('relays VALIDATE_SIEM_CONFIG to the native host and returns metadata only', async () => {
    const h = await setupHarness({
      settings: { siem: { enabled: true, authMode: 'mtls' } },
      nativeResponse: (message) => {
        if (message.type !== 'VALIDATE_SIEM_CONFIG') return {};
        return {
          success: true,
          siemValidation: {
            valid: false,
            errors: ['cert_missing'],
            warnings: ['cert_expiring'],
            certFile: 'C:\\pki\\client.pem',
            authToken: 'must-not-reach-options',
          },
        };
      },
    });

    const response = await h.send({ type: 'VALIDATE_SIEM_CONFIG' });

    expect(response.type).toBe('SIEM_VALIDATION');
    expect(response.payload.validation).toEqual({
      valid: false,
      errors: ['cert_missing'],
      warnings: ['cert_expiring'],
    });
    expect(JSON.stringify(response.payload)).not.toContain('must-not-reach-options');
    expect(JSON.stringify(response.payload)).not.toContain('client.pem');
    expect(chrome.runtime.sendNativeMessage).toHaveBeenCalledWith(
      'com.privacyguardrail.secrets',
      { type: 'VALIDATE_SIEM_CONFIG', siem: { enabled: true, authMode: 'mtls' } },
    );
  });

  test('syncs custom sites', async () => {
    const h = await setupHarness();
    const response = await h.send({ type: 'SYNC_CUSTOM_SITES' });
    expect(response).toEqual({ success: true, registered: [] });
  });

  test('answers audit query with the stored events', async () => {
    const h = await setupHarness();
    const response = await h.send({ type: 'AUDIT_QUERY', payload: { limit: 10 } });
    expect(response.type).toBe('AUDIT_QUERY_RESULT');
    expect(Array.isArray(response.payload.events)).toBe(true);
  });

  test('touches the vault auto-lock on activity', async () => {
    const h = await setupHarness();
    const response = await h.send({ type: 'VAULT_ACTIVITY' });
    expect(response).toEqual({ ok: true });
  });

  test('returns NER status for a content sender', async () => {
    const h = await setupHarness();
    const response = await h.send({ type: 'GET_NER_STATUS' });
    expect(response.type).toBe('NER_STATUS');
  });

  test('acks supported page activity', async () => {
    const h = await setupHarness();
    const response = await h.send({
      type: 'SUPPORTED_PAGE_ACTIVITY',
      payload: { visible: true },
    });
    expect(response).toEqual({ ok: true });
  });

  test('acks enabling local AI', async () => {
    const h = await setupHarness({
      systemStatus: buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, 100),
    });
    const response = await h.send({
      type: 'SET_LOCAL_AI_DETECTION',
      payload: { enabled: true },
    });
    expect(response).toEqual(expect.objectContaining({ type: 'SYSTEM_COMPATIBILITY_STATUS' }));
  });

});
