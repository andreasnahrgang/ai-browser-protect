import { categoryCounts, emitAuditEvent } from '../../src/shared/audit/client';
import type { AuditEventInput } from '../../src/shared/audit/types';

const ORIGINAL_CHROME = (globalThis as { chrome?: unknown }).chrome;

describe('emitAuditEvent', () => {
  beforeEach(() => {
    (globalThis as { chrome?: unknown }).chrome = ORIGINAL_CHROME;
    (chrome.runtime.sendMessage as jest.Mock).mockReset().mockResolvedValue({});
  });

  afterEach(() => {
    (globalThis as { chrome?: unknown }).chrome = ORIGINAL_CHROME;
  });

  test('sends AUDIT_APPEND with the event input and waits for the response', async () => {
    let finish!: () => void;
    const sendMessage = jest.fn(
      () => new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    (chrome.runtime.sendMessage as jest.Mock).mockImplementation(sendMessage);
    const input: AuditEventInput = { type: 'reveal', spanCount: 2 };

    let resolved = false;
    const pending = emitAuditEvent(input).then(() => {
      resolved = true;
    });

    await Promise.resolve();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'AUDIT_APPEND', payload: input });
    expect(resolved).toBe(false);

    finish();
    await pending;
    expect(resolved).toBe(true);
  });

  test('is a no-op when chrome is undefined', async () => {
    Reflect.deleteProperty(globalThis, 'chrome');

    await expect(emitAuditEvent({ type: 'reveal' })).resolves.toBeUndefined();
  });

  test('is a no-op when chrome.runtime is missing', async () => {
    (globalThis as { chrome?: unknown }).chrome = {};

    await expect(emitAuditEvent({ type: 'error' })).resolves.toBeUndefined();
  });

  test('is a no-op when runtime.sendMessage is missing', async () => {
    (globalThis as { chrome?: unknown }).chrome = { runtime: {} };

    await expect(emitAuditEvent({ type: 'error' })).resolves.toBeUndefined();
  });

  test('swallows a rejected sendMessage', async () => {
    (chrome.runtime.sendMessage as jest.Mock).mockRejectedValueOnce(
      new Error('service worker asleep'),
    );

    await expect(emitAuditEvent({ type: 'reveal' })).resolves.toBeUndefined();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'AUDIT_APPEND',
      payload: { type: 'reveal' },
    });
  });

  test('swallows a synchronous sendMessage throw', async () => {
    (chrome.runtime.sendMessage as jest.Mock).mockImplementationOnce(() => {
      throw new Error('extension context invalidated');
    });

    await expect(emitAuditEvent({ type: 'error' })).resolves.toBeUndefined();
  });
});

describe('categoryCounts', () => {
  test('returns an empty object for no spans', () => {
    expect(categoryCounts([])).toEqual({});
  });

  test('counts duplicate entity types and separates distinct types', () => {
    expect(
      categoryCounts([
        { entity_type: 'PERSON' },
        { entity_type: 'EMAIL' },
        { entity_type: 'PERSON' },
        { entity_type: 'PHONE' },
        { entity_type: 'PERSON' },
      ]),
    ).toEqual({ PERSON: 3, EMAIL: 1, PHONE: 1 });
  });

  test('returns a fresh object each call', () => {
    const first = categoryCounts([{ entity_type: 'PERSON' }]);
    const second = categoryCounts([]);

    expect(first).toEqual({ PERSON: 1 });
    expect(second).toEqual({});
  });

  // BUG(pinned): plain object count map silently drops a '__proto__' entity type (dokumentiert, nicht gefixt)
  test('drops a __proto__ entity type instead of counting it', () => {
    expect(
      categoryCounts([{ entity_type: '__proto__' }, { entity_type: '__proto__' }]),
    ).toEqual({});
  });
});
