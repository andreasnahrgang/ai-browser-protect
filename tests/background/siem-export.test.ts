import type { Settings } from '../../src/shared/message-types';

jest.mock('../../src/shared/audit/audit-log', () => ({
  SIEM_CURSOR_STORAGE_KEY: 'pg_audit_siem_cursor',
  appendAuditEvent: jest.fn(),
  loadAuditCheckpoint: jest.fn(),
  loadAuditEvents: jest.fn(),
  loadAuditEventsSince: jest.fn(),
}));

import { appendAuditEvent, loadAuditCheckpoint, loadAuditEvents, loadAuditEventsSince } from '../../src/shared/audit/audit-log';
import { exportAuditBatchToSiemHost } from '../../src/background/siem-export';

const storage = new Map<string, unknown>();
const sentMessages: unknown[] = [];
let nativeResponse: unknown;

beforeEach(() => {
  jest.resetAllMocks();
  storage.clear();
  sentMessages.length = 0;
  nativeResponse = { success: true, lastSequence: 0 };
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: async (key: string) => (storage.has(key) ? { [key]: storage.get(key) } : {}),
        set: async (values: Record<string, unknown>) => {
          Object.entries(values).forEach(([key, value]) => storage.set(key, value));
        },
      },
    },
    runtime: {
      sendNativeMessage: async (_host: string, message: unknown) => {
        sentMessages.push(message);
        return nativeResponse;
      },
    },
  };
});

function settingsWithSiem(siem: Settings['siem']): Settings {
  return { siem, customSites: [], curatedUrls: [] } as unknown as Settings;
}

function markCursorInitialized(): void {
  storage.set('pg_audit_siem_cursor_initialized', true);
}

describe('exportAuditBatchToSiemHost', () => {
  test('does nothing when siem is missing or disabled', async () => {
    const missing = await exportAuditBatchToSiemHost(settingsWithSiem(undefined));
    expect(missing.sent).toBe(false);

    const off = await exportAuditBatchToSiemHost(settingsWithSiem({ enabled: false }));
    expect(off.sent).toBe(false);

    expect(sentMessages).toEqual([]);
    expect(loadAuditEventsSince).not.toHaveBeenCalled();
  });

  test('sends new events since the cursor and advances it', async () => {
    markCursorInitialized();
    (loadAuditCheckpoint as jest.Mock).mockResolvedValue({ firstSequence: 1 });
    (loadAuditEventsSince as jest.Mock).mockResolvedValue([{ sequence: 3 }, { sequence: 4 }]);
    nativeResponse = { success: true, lastSequence: 4 };

    const result = await exportAuditBatchToSiemHost(
      settingsWithSiem({
        enabled: true,
        endpoint: 'https://siem.example/ingest',
        authToken: 'legacy-token',
        authMode: 'bearer',
      }),
    );

    expect(result.sent).toBe(true);
    expect(sentMessages).toHaveLength(1);
    const message = sentMessages[0] as {
      type: string;
      events: string[];
      lastSequence: number;
      siem: Record<string, unknown>;
    };
    expect(message.type).toBe('AUDIT_BATCH');
    expect(message.events).toEqual([JSON.stringify({ sequence: 3 }), JSON.stringify({ sequence: 4 })]);
    expect(message.lastSequence).toBe(4);
    // ADR 0021 §2 (T50): endpoint and token are host-local, never on the wire.
    expect(message.siem).toEqual({ enabled: true, authMode: 'bearer' });
    expect(storage.get('pg_audit_siem_cursor')).toBe(4);
  });

  test('exports when the endpoint is host-local only', async () => {
    markCursorInitialized();
    (loadAuditCheckpoint as jest.Mock).mockResolvedValue({ firstSequence: 1 });
    (loadAuditEventsSince as jest.Mock).mockResolvedValue([{ sequence: 1 }]);

    await exportAuditBatchToSiemHost(settingsWithSiem({ enabled: true }));

    const message = sentMessages[0] as { siem: Record<string, unknown> };
    expect(message.siem).toEqual({ enabled: true });
  });

  test('keeps the cursor when the host rejects the batch', async () => {
    storage.set('pg_audit_siem_cursor', 3);
    (loadAuditCheckpoint as jest.Mock).mockResolvedValue({ firstSequence: 1 });
    (loadAuditEventsSince as jest.Mock).mockResolvedValue([{ sequence: 4 }]);
    nativeResponse = { success: false, error: 'siem forwarding disabled' };

    const result = await exportAuditBatchToSiemHost(
      settingsWithSiem({ enabled: true, endpoint: 'https://siem.example/ingest' }),
    );

    expect(result.sent).toBe(false);
    expect(result.error).toBe('siem forwarding disabled');
    expect(storage.get('pg_audit_siem_cursor')).toBe(3);
  });

  test('records a gap instead of silently resuming after pruning', async () => {
    storage.set('pg_audit_siem_cursor', 2);
    (loadAuditCheckpoint as jest.Mock).mockResolvedValue({ firstSequence: 5 });
    (loadAuditEventsSince as jest.Mock).mockResolvedValue([]);

    const result = await exportAuditBatchToSiemHost(
      settingsWithSiem({ enabled: true, endpoint: 'https://siem.example/ingest' }),
    );

    expect(appendAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'error', errorCode: 'siem_export_gap' }),
    );
    expect(loadAuditEventsSince).toHaveBeenCalledWith(5);
    expect(result.sent).toBe(false);
  });

  test('caps a batch at 500 events and keeps order', async () => {
    markCursorInitialized();
    (loadAuditCheckpoint as jest.Mock).mockResolvedValue({ firstSequence: 1 });
    (loadAuditEventsSince as jest.Mock).mockResolvedValue(
      Array.from({ length: 600 }, (_, index) => ({ sequence: index + 1 })),
    );
    nativeResponse = { success: true, lastSequence: 500 };

    await exportAuditBatchToSiemHost(
      settingsWithSiem({ enabled: true, endpoint: 'https://siem.example/ingest' }),
    );

    const message = sentMessages[0] as { events: string[]; lastSequence: number };
    expect(message.events).toHaveLength(500);
    expect(message.lastSequence).toBe(500);
  });

  test('returns an error result instead of throwing on a transport failure', async () => {
    markCursorInitialized();
    (loadAuditCheckpoint as jest.Mock).mockResolvedValue(null);
    (loadAuditEventsSince as jest.Mock).mockResolvedValue([{ sequence: 1 }]);
    (globalThis as any).chrome.runtime.sendNativeMessage = async () => {
      throw new Error('native host unreachable');
    };

    const result = await exportAuditBatchToSiemHost(
      settingsWithSiem({ enabled: true, endpoint: 'https://siem.example/ingest' }),
    );

    expect(result.sent).toBe(false);
    expect(result.error).toBe('native host unreachable');
  });

  test('initializes the cursor to the audit head on the first export', async () => {
    (loadAuditCheckpoint as jest.Mock).mockResolvedValue({ firstSequence: 1 });
    (loadAuditEvents as jest.Mock).mockResolvedValue([{ sequence: 6 }, { sequence: 7 }]);
    (loadAuditEventsSince as jest.Mock).mockResolvedValue([]);

    const result = await exportAuditBatchToSiemHost(settingsWithSiem({ enabled: true }));

    expect(loadAuditEventsSince).toHaveBeenCalledWith(7);
    expect(storage.get('pg_audit_siem_cursor')).toBe(7);
    expect(storage.get('pg_audit_siem_cursor_initialized')).toBe(true);
    expect(sentMessages).toEqual([]);
    expect(result.sent).toBe(false);
  });

  test('marks the cursor initialized on an empty log', async () => {
    (loadAuditCheckpoint as jest.Mock).mockResolvedValue(null);
    (loadAuditEvents as jest.Mock).mockResolvedValue([]);
    (loadAuditEventsSince as jest.Mock).mockResolvedValue([{ sequence: 1 }]);

    await exportAuditBatchToSiemHost(settingsWithSiem({ enabled: true }));

    expect(loadAuditEventsSince).toHaveBeenCalledWith(0);
    expect(storage.get('pg_audit_siem_cursor_initialized')).toBe(true);
  });

  test('adopts an existing cursor instead of jumping to the head', async () => {
    storage.set('pg_audit_siem_cursor', 3);
    (loadAuditCheckpoint as jest.Mock).mockResolvedValue({ firstSequence: 1 });
    (loadAuditEvents as jest.Mock).mockResolvedValue([{ sequence: 9 }]);
    (loadAuditEventsSince as jest.Mock).mockResolvedValue([{ sequence: 4 }]);

    await exportAuditBatchToSiemHost(settingsWithSiem({ enabled: true }));

    expect(loadAuditEvents).not.toHaveBeenCalled();
    expect(loadAuditEventsSince).toHaveBeenCalledWith(3);
    expect(storage.get('pg_audit_siem_cursor_initialized')).toBe(true);
  });
});
