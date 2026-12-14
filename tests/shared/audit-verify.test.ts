import { createHmac } from 'node:crypto';
import {
  AUDIT_STORAGE_KEY,
  AUDIT_KEY_STORAGE_KEY,
  appendAuditEvent,
  buildAuditExport,
  canonicalAuditCheckpoint,
  resetAuditQueueForTests,
  verifyAuditStore,
} from '../../src/shared/audit/audit-log';
import { readAuditAnchor } from '../../src/shared/audit/audit-anchor';
import type { AuditCheckpoint, AuditEvent } from '../../src/shared/audit/types';

const CONFIG = { retentionDays: 90, maxEntries: 1_000 };

interface Store {
  version: 1;
  events: AuditEvent[];
  checkpoint: AuditCheckpoint;
}

describe('audit store verification', () => {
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
  const rawKey = (): Buffer =>
    Buffer.from((backing[AUDIT_KEY_STORAGE_KEY] as { key: string }).key, 'base64');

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

  function signedCheckpoint(patch: Partial<AuditCheckpoint>): AuditCheckpoint {
    const { hmac: _hmac, ...base } = { ...store().checkpoint, ...patch };
    const hmac = createHmac('sha256', rawKey()).update(canonicalAuditCheckpoint(base)).digest('hex');
    return { ...base, hmac };
  }

  function verify(
    events?: AuditEvent[],
    checkpoint?: AuditCheckpoint | null,
  ) {
    const current = store();
    return verifyAuditStore(
      {
        ...current,
        events: events ?? current.events,
        checkpoint: checkpoint === undefined ? current.checkpoint : checkpoint,
      },
      Uint8Array.from(rawKey()),
    );
  }

  test('accepts an untouched store', async () => {
    await seed(3);

    await expect(verify()).resolves.toMatchObject({ ok: true, count: 3, checkpointOk: true });
  });

  test('reports checkpoint-count when the checkpoint claims events the store does not have', async () => {
    await seed(2);

    await expect(verify([])).resolves.toMatchObject({
      ok: false,
      count: 0,
      checkpointOk: false,
      reason: 'checkpoint-count',
    });
  });

  test('reports checkpoint-missing when events exist without a checkpoint', async () => {
    await seed(2);

    await expect(verify(undefined, null)).resolves.toMatchObject({
      ok: false,
      count: 2,
      checkpointOk: false,
      reason: 'checkpoint-missing',
    });
  });

  test('reports checkpoint-invalid when the checkpoint hmac does not match', async () => {
    await seed(2);

    await expect(
      verify(undefined, { ...store().checkpoint, hmac: '0'.repeat(64) }),
    ).resolves.toMatchObject({ ok: false, checkpointOk: false, reason: 'checkpoint-invalid' });
  });

  test('reports shape with the first bad sequence', async () => {
    const events = await seed(2);
    const broken = [{ ...events[0] }, { ...events[1], hash: 42 as unknown as string }];

    await expect(verify(broken)).resolves.toMatchObject({
      ok: false,
      firstBadSequence: events[1].sequence,
      reason: 'shape',
    });
  });

  test('reports sequence when a sequence number is skipped', async () => {
    const events = await seed(2);

    await expect(
      verify([events[0], { ...events[1], sequence: events[1].sequence + 5 }]),
    ).resolves.toMatchObject({
      ok: false,
      firstBadSequence: events[1].sequence + 5,
      reason: 'sequence',
    });
  });

  test('reports prev-hash when the chain is broken', async () => {
    const events = await seed(2);

    await expect(
      verify([events[0], { ...events[1], prevHash: 'f'.repeat(64) }]),
    ).resolves.toMatchObject({
      ok: false,
      firstBadSequence: events[1].sequence,
      reason: 'prev-hash',
    });
  });

  test('reports hash when an event was modified', async () => {
    const events = await seed(2);

    await expect(
      verify([events[0], { ...events[1], timestamp: events[1].timestamp + 1 }]),
    ).resolves.toMatchObject({
      ok: false,
      firstBadSequence: events[1].sequence,
      reason: 'hash',
    });
  });

  test('reports checkpoint-count when the signed checkpoint count differs from the events', async () => {
    await seed(2);

    await expect(verify(undefined, signedCheckpoint({ count: 3 }))).resolves.toMatchObject({
      ok: false,
      reason: 'checkpoint-count',
    });
  });

  // 'checkpoint-first' is unreachable by construction: the event loop already
  // requires the first event to match the checkpoint's firstSequence and
  // firstPrevHash before the explicit first-event comparison runs.
  test('reports checkpoint-head when the signed checkpoint head differs from the last event', async () => {
    await seed(2);

    await expect(
      verify(undefined, signedCheckpoint({ headHash: 'f'.repeat(64) })),
    ).resolves.toMatchObject({ ok: false, reason: 'checkpoint-head' });
  });

  function mockNativeHost(handler: (request: Record<string, unknown>) => unknown): () => void {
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

  test('exports without a signature when the audit key is OS-wrapped', async () => {
    const restore = mockNativeHost((request) => {
      if (request.type === 'VAULT_KEY_STATUS') {
        return { success: true, osKeystoreAvailable: true, provider: 'keychain' };
      }
      if (request.type === 'WRAP_VAULT_KEY') {
        return { success: true, provider: 'keychain', keyId: request.keyId, wrappedKey: 'wrapped' };
      }
      return { success: false };
    });
    try {
      await seed(1);
      expect((backing[AUDIT_KEY_STORAGE_KEY] as { key?: string }).key).toBeUndefined();

      const exported = await buildAuditExport(1_700_000_000_000);

      expect(exported.signature).toBeNull();
      expect(exported.events).toHaveLength(1);
      expect(exported.checkpoint).not.toBeNull();
    } finally {
      restore();
    }
  });

  test('signs the export with the stored audit key', async () => {
    await seed(1);

    const exported = await buildAuditExport(1_700_000_000_000);

    expect(exported.signature).toMatchObject({ algorithm: 'HMAC-SHA-256' });
    expect(exported.signature?.value).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('readAuditAnchor', () => {
  function mockNativeHost(handler: (request: Record<string, unknown>) => unknown): () => void {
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

  test.each([
    ['missing head hash', { count: 1, keyId: 'k' }],
    ['negative count', { count: -1, headHash: 'a'.repeat(64), keyId: 'k' }],
    ['non-finite count', { count: Number.POSITIVE_INFINITY, headHash: 'a'.repeat(64), keyId: 'k' }],
    ['empty key id', { count: 1, headHash: 'a'.repeat(64), keyId: '' }],
    ['non-object', ['not-an-anchor']],
  ])('parses an anchor with %s as null', async (_label, value) => {
    const restore = mockNativeHost(() => ({ success: true, auditAnchor: value }));
    try {
      await expect(readAuditAnchor()).resolves.toEqual({ available: true, anchor: null });
    } finally {
      restore();
    }
  });

  test('returns a valid anchor', async () => {
    const anchor = { count: 2, headHash: 'a'.repeat(64), keyId: 'k' };
    const restore = mockNativeHost(() => ({ success: true, auditAnchor: anchor }));
    try {
      await expect(readAuditAnchor()).resolves.toEqual({ available: true, anchor });
    } finally {
      restore();
    }
  });

  test('reports unavailable when the host refuses', async () => {
    const restore = mockNativeHost(() => ({ success: false }));
    try {
      await expect(readAuditAnchor()).resolves.toEqual({ available: false });
    } finally {
      restore();
    }
  });
});
