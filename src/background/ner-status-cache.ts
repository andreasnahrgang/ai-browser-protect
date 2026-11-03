/**
 * Privacy Guardrail — Recorded NER runtime status (background)
 *
 * The detection document owns the live NER status, but asking it means opening
 * that document — a status question would boot the whole pipeline. The
 * background therefore records the status the document reports, and the
 * boot-free status route answers from this record.
 *
 * Session storage is the right lifetime: the status describes a runtime that
 * outlives the service worker but not the browser session, and the detection
 * document is closed when the browser closes. The in-memory mirror keeps a
 * record made in this worker authoritative before its storage write lands.
 */

import type { NerStatus } from '../shared/protocol/message-types';
import { isNerStatus } from '../shared/protocol/message-validation';
import { createLogger } from '../shared/logging';

const logger = createLogger('PG:background');

export const NER_STATUS_STORAGE_KEY = 'pg_ner_status';

let latest: NerStatus | null = null;
/** One hydration read per worker lifetime; the document outlives the worker. */
let hydration: Promise<void> | null = null;
/**
 * Set by a clear and only lifted by a newer recorded status. A hydration that
 * started before the clear, or a retried read that races the storage removal,
 * must never write a pre-clear record back into memory.
 */
let cleared = false;

/** The session area when this browser implements it, otherwise null. */
function sessionArea(): chrome.storage.StorageArea | null {
  const session = chrome.storage?.session as chrome.storage.StorageArea | undefined;
  return typeof session?.get === 'function' && typeof session.set === 'function' ? session : null;
}

function hydrate(): Promise<void> {
  hydration ??= (async () => {
    const area = sessionArea();
    if (!area) return;
    try {
      const stored = (await area.get(NER_STATUS_STORAGE_KEY))[NER_STATUS_STORAGE_KEY];
      // A record that landed while this read was in flight wins: it describes
      // a newer transition than the stored value being read, and a clear wins
      // over both because the document it described is gone.
      if (!cleared && latest === null && isNerStatus(stored)) latest = stored;
    } catch (err) {
      logger.warn('NER status cache read failed:', err);
      // Do not latch the failure: the next status read retries the hydration.
      hydration = null;
    }
  })();
  return hydration;
}

/** Record a status the detection document just reported. */
export async function recordNerStatus(status: NerStatus): Promise<void> {
  latest = status;
  cleared = false;
  // A record supersedes hydration: settling it prevents a late read from
  // resurrecting the older stored value over this one.
  hydration ??= Promise.resolve();
  const area = sessionArea();
  if (!area) return;
  try {
    await area.set({ [NER_STATUS_STORAGE_KEY]: status });
  } catch (err) {
    logger.warn('NER status cache write failed:', err);
  }
}

/** The last recorded status, or null when none has been observed. */
export async function loadNerStatus(): Promise<NerStatus | null> {
  await hydrate();
  return latest;
}

/**
 * Forget the record when the detection document is torn down: no document
 * means no loaded model, so the previous status no longer describes anything.
 */
export async function clearNerStatus(): Promise<void> {
  latest = null;
  cleared = true;
  // An in-flight hydration cannot be cancelled; the cleared flag makes its
  // result irrelevant, while a read that has not started yet stays suppressed.
  hydration ??= Promise.resolve();
  const area = sessionArea();
  if (!area || typeof area.remove !== 'function') return;
  try {
    await area.remove(NER_STATUS_STORAGE_KEY);
  } catch (err) {
    logger.warn('NER status cache clear failed:', err);
  }
}
