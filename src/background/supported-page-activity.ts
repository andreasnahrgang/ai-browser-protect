import { LOCAL_AI_ACTIVITY_WINDOW_MS } from '../shared/local-ai/activity-window';
import { serializeAfter } from '../shared/persistence/mutation-chain';
import type { Settings } from '../shared/protocol/settings-types';
import { isSupportedPageUrl } from './supported-page';

/**
 * The supported-page activity record and its one writer.
 *
 * The record says which curated page the user is currently working on. It is
 * mirrored into session storage because a suspended worker forgets module
 * state; this module is the only writer, and
 * {@link recordSupportedPageVisibility} in `supported-page-activity-handler.ts`
 * is the message handler that drives it. The URL rule the record matches
 * against lives in `supported-page.ts`.
 */

/**
 * Session-storage key for the visibility record. A service worker is suspended
 * between events, so module state alone would make every wake look like the
 * user just opened the browser: the record is mirrored here and restored on
 * the next worker lifetime.
 *
 * The key predates the visibility naming; it is session-scoped, so renaming it
 * would only discard one wake-up's record after an extension update.
 */
const ACTIVITY_STORAGE_KEY = 'pg_supported_page_activity';

interface PersistedVisibility {
  tabId: number;
  at: number;
}

/** One supported-page activity snapshot. */
export interface SupportedPageVisibility {
  /** The tracked tab, or null when no supported page is active. */
  readonly tabId: number | null;
  /** When visibility was last recorded, 0 when there was none. */
  readonly at: number;
}

let lastVisibilityAt = 0;
let trackedTabId: number | null = null;
// A note/clear that races the restore must win: it reflects what this worker
// observed after waking, while the stored record predates it.
let stateChangedLocally = false;
let hydration: Promise<void> | null = null;
let persistenceQueue: Promise<void> = Promise.resolve();

/**
 * The tab currently counted as a visible, actively-worked supported page, if
 * any. Callers reschedule the offscreen idle policy after this: a visible page
 * can keep the runtime loaded, so a change can make an idle close due — or
 * postpone it.
 */
export function noteSupportedPageVisibility(tabId: number): void {
  lastVisibilityAt = Date.now();
  trackedTabId = tabId;
  stateChangedLocally = true;
  queuePersistence({ tabId, at: lastVisibilityAt });
}

/** Forget the tracked tab (optionally only when it still matches). */
export function clearSupportedPageVisibility(tabId?: number): void {
  if (tabId !== undefined && trackedTabId !== tabId) return;
  trackedTabId = null;
  stateChangedLocally = true;
  queuePersistence(null);
}

/**
 * Restore the record the previous worker lifetime left behind and return the
 * settled snapshot. Callers read the activity through this value instead of a
 * sync getter, so a reader cannot observe the empty pre-hydration state.
 */
export async function ensureSupportedPageVisibilityLoaded(): Promise<SupportedPageVisibility> {
  hydration ??= readPersistedVisibility().then((record) => {
    if (!record || stateChangedLocally) return;
    trackedTabId = record.tabId;
    lastVisibilityAt = record.at;
  });
  await hydration;
  return { tabId: trackedTabId, at: lastVisibilityAt };
}

/**
 * True when a supported page was recently reported visible and is still the
 * foreground tab. `keepLocalAiLoadedWhileActive` is what turns the recorded
 * visibility into a reason to keep the model resident.
 */
export async function hasRecentForegroundSupportedPageVisibility(
  settings: Settings,
  visibility: SupportedPageVisibility,
): Promise<boolean> {
  if (!settings.keepLocalAiLoadedWhileActive) return false;
  if (!visibility.tabId) return false;
  if (Date.now() - visibility.at > LOCAL_AI_ACTIVITY_WINDOW_MS) return false;

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return Boolean(activeTab?.id === visibility.tabId && isSupportedPageUrl(activeTab.url, settings));
}

async function readPersistedVisibility(): Promise<PersistedVisibility | null> {
  try {
    const stored = await chrome.storage?.session?.get(ACTIVITY_STORAGE_KEY);
    const value = stored?.[ACTIVITY_STORAGE_KEY] as Partial<PersistedVisibility> | undefined;
    if (!value || typeof value.tabId !== 'number' || typeof value.at !== 'number') return null;
    return { tabId: value.tabId, at: value.at };
  } catch {
    // Session storage is unavailable in some embedding contexts; the worker
    // then falls back to what it observes in this lifetime.
    return null;
  }
}

/**
 * Writes run in call order so a note followed by a clear cannot leave the
 * cleared record behind. Failures are best effort: losing the persisted copy
 * only costs one wake-up's worth of accuracy, never correctness.
 */
function queuePersistence(visibility: PersistedVisibility | null): void {
  const session = chrome.storage?.session;
  if (!session) return;
  persistenceQueue = serializeAfter(persistenceQueue, () =>
    visibility
      ? session.set({ [ACTIVITY_STORAGE_KEY]: visibility })
      : session.remove(ACTIVITY_STORAGE_KEY),
  ).tail;
}
