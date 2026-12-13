import {
  AUDIT_STORAGE_KEY,
  AUDIT_KEY_STORAGE_KEY,
  AUDIT_IDENTITY_STORAGE_KEY,
  AuditChainError,
  AuditValidationError,
  appendAuditEvent,
  buildAuditExport,
  clearAuditLog,
  loadAuditCheckpoint,
  loadAuditEvents,
  loadAuditEventsSince,
  resetAuditQueueForTests,
  sanitizeAuditInput,
  verifyAuditChain,
} from '../../src/shared/audit/audit-log';
import {
  AUDIT_GENESIS_HASH,
  AUDIT_LOG_VERSION,
  type AuditCheckpoint,
  type AuditEvent,
} from '../../src/shared/audit/types';

const CONFIG = { retentionDays: 90, maxEntries: 1_000 };

interface Store {
  version: number;
  events: AuditEvent[];
  checkpoint: AuditCheckpoint;
}

describe('audit log', () => {
  const backing: Record<string, unknown> = {};

  beforeEach(() => {
    for (const key of Object.keys(backing)) delete backing[key];
    resetAuditQueueForTests();
    (chrome.storage.local.get as jest.Mock).mockImplementation(async (key: string) => {
      const result: Record<string, unknown> = {};
      if (key in backing) result[key] = backing[key];
      return result;
    });
    (chrome.storage.local.set as jest.Mock).mockImplementation(async (data: Record<string, unknown>) => {
      Object.assign(backing, data);
    });
    (chrome.storage.local.remove as jest.Mock).mockImplementation(async (key: string) => {
      delete backing[key];
    });
  });

  const store = (): Store => backing[AUDIT_STORAGE_KEY] as Store;

  async function seed(count: number): Promise<AuditEvent[]> {
    const events: AuditEvent[] = [];
    for (let i = 0; i < count; i += 1) {
      const event = await appendAuditEvent(
        {
          type: 'detection.completed',
          severity: 'info',
          spanCount: i + 1,
          categories: { PERSON: i + 1 },
        },
        CONFIG,
        1_700_000_000_000 + i * 1_000,
      );
      if (!event) throw new Error('expected an event');
      events.push(event);
    }
    return events;
  }

  test('appends a valid hash chain and verifies it', async () => {
    const events = await seed(3);

    expect(events.map((event) => event.sequence)).toEqual([1, 2, 3]);
    expect(events[0].prevHash).toBe(AUDIT_GENESIS_HASH);
    expect(events[1].prevHash).toBe(events[0].hash);
    expect(events[2].prevHash).toBe(events[1].hash);
    expect(events[0].actorId).toMatch(/^[0-9a-f]{64}$/);
    expect(events[0].deviceId).toMatch(/^[0-9a-f]{64}$/);
    expect(events[0].actorId).toBe(events[2].actorId);

    await expect(verifyAuditChain()).resolves.toMatchObject({
      ok: true,
      count: 3,
      checkpointOk: true,
    });
  });

  test('wraps the audit key with the OS keystore when the native host offers one', async () => {
    let wrappedDataKey = '';
    const sendNativeMessage = jest.fn(
      async (_host: string, request: Record<string, unknown>) => {
        if (request.type === 'VAULT_KEY_STATUS') {
          return { success: true, osKeystoreAvailable: true, provider: 'keychain' };
        }
        if (request.type === 'WRAP_VAULT_KEY') {
          wrappedDataKey = String(request.dataKey);
          return {
            success: true,
            provider: 'keychain',
            keyId: request.keyId,
            wrappedKey: 'wrapped-audit-key',
          };
        }
        if (request.type === 'UNWRAP_VAULT_KEY') {
          return { success: true, dataKey: wrappedDataKey };
        }
        return { success: false, error: 'unexpected request' };
      },
    );
    const chromeMock = chrome as unknown as {
      runtime?: { sendNativeMessage?: jest.Mock };
    };
    if (!chromeMock.runtime) chromeMock.runtime = {};
    const original = chromeMock.runtime.sendNativeMessage;
    chromeMock.runtime.sendNativeMessage = sendNativeMessage;
    try {
      await seed(1);

      const keyRecord = backing[AUDIT_KEY_STORAGE_KEY] as { key?: string; osWrap?: unknown };
      expect(keyRecord.osWrap).toEqual({
        provider: 'keychain',
        keyId: expect.any(String),
        wrappedKey: 'wrapped-audit-key',
      });
      expect(keyRecord.key).toBeUndefined();
      await expect(verifyAuditChain()).resolves.toMatchObject({ ok: true, checkpointOk: true });
    } finally {
      chromeMock.runtime.sendNativeMessage = original;
    }
  });

  function mockNativeHost(
    handler: (request: Record<string, unknown>) => unknown,
  ): () => void {
    const chromeMock = chrome as unknown as {
      runtime?: { sendNativeMessage?: unknown };
    };
    if (!chromeMock.runtime) chromeMock.runtime = {};
    const original = chromeMock.runtime.sendNativeMessage;
    chromeMock.runtime.sendNativeMessage = jest.fn(
      async (_host: string, request: Record<string, unknown>) => handler(request),
    );
    return () => {
      chromeMock.runtime!.sendNativeMessage = original;
    };
  }

  test('anchors the checkpoint head after each append', async () => {
    const anchored: AuditCheckpoint[] = [];
    const restore = mockNativeHost((request) => {
      if (request.type === 'ANCHOR_AUDIT_CHECKPOINT') {
        anchored.push(request.auditAnchor as AuditCheckpoint);
        return { success: true, auditAnchor: request.auditAnchor };
      }
      return { success: false };
    });
    try {
      await seed(2);

      expect(anchored).toHaveLength(2);
      expect(anchored[1]).toMatchObject({
        count: 2,
        headHash: store().checkpoint.headHash,
        keyId: store().checkpoint.keyId,
      });
    } finally {
      restore();
    }
  });

  test('verifies when the stored anchor matches the checkpoint', async () => {
    let anchor: AuditCheckpoint | null = null;
    const restore = mockNativeHost((request) => {
      if (request.type === 'ANCHOR_AUDIT_CHECKPOINT') {
        anchor = request.auditAnchor as AuditCheckpoint;
        return { success: true };
      }
      if (request.type === 'GET_AUDIT_ANCHOR') {
        return { success: true, auditAnchor: anchor ?? undefined };
      }
      return { success: false };
    });
    try {
      await seed(3);

      await expect(verifyAuditChain()).resolves.toMatchObject({
        ok: true,
        count: 3,
        checkpointOk: true,
      });
    } finally {
      restore();
    }
  });

  test('reports anchor-mismatch when the stored anchor head differs', async () => {
    let anchor: AuditCheckpoint | null = null;
    const restore = mockNativeHost((request) => {
      if (request.type === 'ANCHOR_AUDIT_CHECKPOINT') {
        anchor = request.auditAnchor as AuditCheckpoint;
        return { success: true };
      }
      if (request.type === 'GET_AUDIT_ANCHOR') {
        return { success: true, auditAnchor: { ...(anchor as AuditCheckpoint), headHash: 'f'.repeat(64) } };
      }
      return { success: false };
    });
    try {
      await seed(2);

      const result = await verifyAuditChain();
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('anchor-mismatch');
    } finally {
      restore();
    }
  });

  test('reports anchor-missing when the log has events but the host has none', async () => {
    const restore = mockNativeHost((request) =>
      request.type === 'GET_AUDIT_ANCHOR' ? { success: true } : { success: false },
    );
    try {
      await seed(1);

      const result = await verifyAuditChain();
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('anchor-missing');
    } finally {
      restore();
    }
  });

  test('appends and verifies without failing when the native host is missing', async () => {
    const chromeMock = chrome as unknown as {
      runtime?: { sendNativeMessage?: unknown };
    };
    const original = chromeMock.runtime?.sendNativeMessage;
    if (chromeMock.runtime) delete chromeMock.runtime.sendNativeMessage;
    try {
      await seed(1);

      await expect(verifyAuditChain()).resolves.toMatchObject({ ok: true, count: 1 });
    } finally {
      if (chromeMock.runtime) chromeMock.runtime.sendNativeMessage = original;
    }
  });

  test('stores counts and identifiers but no caller content', async () => {    const event = await appendAuditEvent(
      {
        type: 'reveal',
        spanCount: 2,
        categories: { EMAIL: 1, PERSON: 1 },
        // Deliberately try to smuggle content through a field the schema does
        // not define. It must not reach storage.
        prompt: 'Alice Example alice@example.com',
      } as never,
      CONFIG,
    );

    const serialized = JSON.stringify(event);
    expect(serialized).not.toContain('Alice Example');
    expect(serialized).not.toContain('alice@example.com');
    expect(event?.categories).toEqual({ EMAIL: 1, PERSON: 1 });
  });

  test('rejects invalid event types, codes, and category keys', () => {
    expect(() => sanitizeAuditInput({ type: 'unknown' } as never)).toThrow(AuditValidationError);
    expect(() => sanitizeAuditInput({ type: 'error', errorCode: 'has spaces' })).toThrow(
      AuditValidationError,
    );
    expect(() =>
      sanitizeAuditInput({ type: 'reveal', categories: { 'not a category': 1 } }),
    ).toThrow(AuditValidationError);
    expect(() =>
      sanitizeAuditInput({ type: 'policy.changed', policyKeys: ['minConfidence; drop'] }),
    ).toThrow(AuditValidationError);
  });

  test('detects an edited event', async () => {
    await seed(3);
    const tampered = store();
    tampered.events[1].spanCount = 99;

    const result = await verifyAuditChain();
    expect(result.ok).toBe(false);
    expect(result.firstBadSequence).toBe(2);
  });

  test('detects a deleted middle event', async () => {
    await seed(3);
    const tampered = store();
    tampered.events.splice(1, 1);

    const result = await verifyAuditChain();
    expect(result.ok).toBe(false);
    expect(['sequence', 'prev-hash', 'checkpoint-count']).toContain(result.reason);
  });

  test('detects reordered events', async () => {
    await seed(3);
    const tampered = store();
    [tampered.events[1], tampered.events[2]] = [tampered.events[2], tampered.events[1]];

    const result = await verifyAuditChain();
    expect(result.ok).toBe(false);
  });

  test('detects a deleted tail through the checkpoint', async () => {
    await seed(3);
    const tampered = store();
    tampered.events.pop();

    const result = await verifyAuditChain();
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('checkpoint-count');
  });

  test('detects a modified checkpoint', async () => {
    await seed(2);
    const tampered = store();
    tampered.checkpoint.headHash = 'f'.repeat(64);

    const result = await verifyAuditChain();
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('checkpoint-invalid');
  });

  test('refuses to append after the log no longer matches its checkpoint', async () => {
    await seed(2);
    store().events.pop();

    await expect(appendAuditEvent({ type: 'error' }, CONFIG)).rejects.toBeInstanceOf(AuditChainError);
  });

  test('prunes by age and keeps the chain verifiable', async () => {
    const old = 1_700_000_000_000;
    await appendAuditEvent({ type: 'error' }, CONFIG, old);
    await appendAuditEvent({ type: 'error' }, CONFIG, old + 1000);

    const now = old + 100 * 24 * 60 * 60 * 1000;
    await appendAuditEvent({ type: 'error' }, CONFIG, now);

    const events = await loadAuditEvents();
    expect(events).toHaveLength(1);
    await expect(verifyAuditChain()).resolves.toMatchObject({ ok: true, count: 1 });
  });

  test('caps the number of entries and keeps the chain verifiable', async () => {
    for (let i = 0; i < 5; i += 1) {
      await appendAuditEvent({ type: 'error' }, { retentionDays: 0, maxEntries: 3 }, i);
    }

    const events = await loadAuditEvents();
    expect(events).toHaveLength(3);
    expect(events[0].sequence).toBe(3);
    await expect(verifyAuditChain()).resolves.toMatchObject({ ok: true, count: 3 });
  });

  test('returns null when auditing is disabled', async () => {
    await expect(
      appendAuditEvent({ type: 'error' }, { ...CONFIG, enabled: false }),
    ).resolves.toBeNull();
    expect(await loadAuditEvents()).toEqual([]);
  });

  test('exports events, checkpoint, and an HMAC signature', async () => {
    await seed(2);
    const exported = await buildAuditExport(1_700_000_100_000);

    expect(exported.version).toBe(AUDIT_LOG_VERSION);
    expect(exported.events).toHaveLength(2);
    expect(exported.checkpoint?.count).toBe(2);
    expect(exported.signature?.algorithm).toBe('HMAC-SHA-256');
    expect(exported.signature?.value).toMatch(/^[0-9a-f]{64}$/);
  });

  test('clears the log, key, and identity', async () => {
    await seed(1);
    await clearAuditLog();

    expect(backing[AUDIT_STORAGE_KEY]).toBeUndefined();
    expect(backing[AUDIT_KEY_STORAGE_KEY]).toBeUndefined();
    expect(backing[AUDIT_IDENTITY_STORAGE_KEY]).toBeUndefined();
    await expect(verifyAuditChain()).resolves.toMatchObject({ ok: true, count: 0 });
  });

  test('loads events since a sequence cursor and the checkpoint', async () => {
    await seed(4);

    const sinceTwo = await loadAuditEventsSince(2);
    expect(sinceTwo.map((event) => event.sequence)).toEqual([3, 4]);

    const sinceHead = await loadAuditEventsSince(4);
    expect(sinceHead).toEqual([]);

    const checkpoint = await loadAuditCheckpoint();
    expect(checkpoint?.count).toBe(4);
    expect(checkpoint?.firstSequence).toBe(1);
  });

  test('reports a null checkpoint for an empty log', async () => {
    await expect(loadAuditCheckpoint()).resolves.toBeNull();
  });
});
