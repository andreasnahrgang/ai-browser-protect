import type { Settings } from '../../src/shared/message-types';

jest.mock('../../src/shared/audit/audit-log', () => ({
  SIEM_CURSOR_STORAGE_KEY: 'pg_audit_siem_cursor',
  appendAuditEvent: jest.fn(),
  loadAuditCheckpoint: jest.fn(),
  loadAuditEventsSince: jest.fn(),
}));

import { appendAuditEvent, loadAuditCheckpoint, loadAuditEventsSince } from '../../src/shared/audit/audit-log';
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

describe('exportAuditBatchToSiemHost', () => {
  test('does nothing when siem is disabled or unconfigured', async () => {
    const missing = await exportAuditBatchToSiemHost(settingsWithSiem(undefined));
    expect(missing.sent).toBe(false);

    const off = await exportAuditBatchToSiemHost(settingsWithSiem({ enabled: false }));
    expect(off.sent).toBe(false);

    const noEndpoint = await exportAuditBatchToSiemHost(settingsWithSiem({ enabled: true }));
    expect(noEndpoint.sent).toBe(false);

    expect(sentMessages).toEqual([]);
    expect(loadAuditEventsSince).not.toHaveBeenCalled();
  });

  test('sends new events since the cursor and advances it', async () => {
    (loadAuditCheckpoint as jest.Mock).mockResolvedValue({ firstSequence: 1 });
    (loadAuditEventsSince as jest.Mock).mockResolvedValue([{ sequence: 3 }, { sequence: 4 }]);
    nativeResponse = { success: true, lastSequence: 4 };

    const result = await exportAuditBatchToSiemHost(
      settingsWithSiem({ enabled: true, endpoint: 'https://siem.example/ingest' }),
    );

    expect(result.sent).toBe(true);
    expect(sentMessages).toHaveLength(1);
    const message = sentMessages[0] as { type: string; events: string[]; lastSequence: number };
    expect(message.type).toBe('AUDIT_BATCH');
    expect(message.events).toEqual([JSON.stringify({ sequence: 3 }), JSON.stringify({ sequence: 4 })]);
    expect(message.lastSequence).toBe(4);
    expect(storage.get('pg_audit_siem_cursor')).toBe(4);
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
});
