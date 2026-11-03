import { createLogger } from '../shared/logging';

const logger = createLogger('PG:background');

/**
 * Let content scripts reach `chrome.storage.session`.
 *
 * Session storage is where conversation records go for a profile with
 * cross-session memory switched off: the pairs are the only copy of those
 * originals, and a setting named for not remembering across sessions must not
 * leave them in durable storage. Content scripts are untrusted contexts and
 * cannot read that area until this is granted, and the access level does not
 * survive a service-worker restart, so the grant is started from module scope
 * rather than from an install hook.
 *
 * The promise is memoized because the first content script also races it: its
 * session read follows an activation round-trip, so that handler awaits this
 * same promise and replies only once content scripts are allowed in. Without
 * the shared promise the read can reject and silently degrade to "not
 * remembered" even though the grant was in flight.
 */
let accessGrant: Promise<void> | null = null;

export function ensureContentScriptSessionAccess(): Promise<void> {
  if (!accessGrant) {
    accessGrant = grantSessionAccess().catch(() => {
      // A failed grant must not latch for the worker lifetime: the next
      // caller retries it instead of inheriting one transient failure.
      accessGrant = null;
    });
  }
  return accessGrant;
}

async function grantSessionAccess(): Promise<void> {
  const session = chrome.storage?.session as
    | (chrome.storage.StorageArea & {
        setAccessLevel?: (options: { accessLevel: string }) => Promise<void>;
      })
    | undefined;
  if (!session?.setAccessLevel) return;

  try {
    await session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' });
  } catch (err) {
    // Restoration still works for the life of the page; only persistence
    // across a reload is lost. Report it so a failing grant is diagnosable
    // instead of hiding behind the read path's deliberate degradation. The
    // rejection is what lets the caller retry, so it must not be swallowed.
    logger.warn('Failed to grant content scripts session storage access', err);
    throw err;
  }
}
