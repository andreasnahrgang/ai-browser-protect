import type { Settings, FeedbackEntry } from '../protocol/settings-types';

import { isEntityType } from '../protocol/entity-types';
import { errorMessage } from '../protocol/error-message';
import { statusFailure, statusOk, type StatusRead } from '../protocol/status-read';
import { parseSettings } from './settings-schema';
import { mutateKey } from './mutation-chain';

/** Local settings record; cross-context consumers import this key. */
export const SETTINGS_KEY = 'pg_settings';
export const FEEDBACK_KEY = 'pg_feedback';

/** Feedback log cap — oldest entries are dropped past this. */
const MAX_FEEDBACK_ENTRIES = 1000;

/**
 * Load extension settings from chrome.storage.local.
 *
 * Throws when the storage read rejects: settings are the merge base for
 * mutations and for cross-context adoption, so a silent empty substitute would
 * be indistinguishable from first-run defaults. Display-only readers that can
 * degrade to an empty snapshot use a catching loader instead.
 */
export async function loadSettings(): Promise<Settings> {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  return parseSettings(result[SETTINGS_KEY]);
}

/**
 * Persist a partial settings change.
 *
 * Each call merges its partial onto the settings read at the head of its own
 * context's write chain (see {@link mutateKey}), so two saves issued in the
 * same context never lose each other's fields; overlapping fields follow call
 * order.
 *
 * That chain is per JS realm. A save from another context can read the record
 * between this call's read and its write, and the later write then wins for
 * every field, including fields it did not touch. Saves are user-driven and
 * sparse, so the window is narrow in practice; a caller that needs a value to
 * survive a concurrent write across contexts must re-read after writing. If
 * that ever proves insufficient, the fix is a stored revision that makes a
 * stale read retry.
 *
 * Cross-context delivery is left to `chrome.storage.onChanged`: every context
 * (content scripts and extension pages) already subscribes to the stored
 * record, so an explicit message broadcast would only duplicate that delivery.
 *
 * This is a storage primitive, not an authorization point: every context can
 * import it, and any context holding `chrome.storage.local` can write the
 * record without it. Callers that accept untrusted input must go through the
 * background handler that applies the caller policy and field allowlist.
 */
export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  await mutateKey(SETTINGS_KEY, async () => {
    const current = await loadSettings();
    const merged = parseSettings({ ...current, ...patch });
    await chrome.storage.local.set({ [SETTINGS_KEY]: merged });
  });
}

/** Outcome of writing a settings patch and reading the stored record back. */
export type SettingsSaveResult = Readonly<StatusRead<Settings>>;

/**
 * Persist a settings patch, then read back the stored record.
 *
 * The read-back is the contract: {@link saveSettings} merges the patch onto
 * the current record and normalizes it, so the patch is not what was stored.
 * A failure is returned rather than thrown so each page model can route it to
 * its own error state without repeating the try/catch.
 */
export async function saveSettingsAndReload(patch: Partial<Settings>): Promise<SettingsSaveResult> {
  try {
    await saveSettings(patch);
    return statusOk(await loadSettings());
  } catch (err) {
    return statusFailure(errorMessage(err));
  }
}

/** True for a feedback record the log can append to and the UI can render. */
function isFeedbackEntry(value: unknown): value is FeedbackEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.text === 'string' &&
    typeof entry.context === 'string' &&
    typeof entry.timestamp === 'number' &&
    Number.isFinite(entry.timestamp) &&
    (entry.detectedType === null || isEntityType(entry.detectedType)) &&
    (entry.correctedType === 'NOT_PII' || isEntityType(entry.correctedType))
  );
}

/**
 * Coerce a stored feedback log, dropping entries that do not match
 * {@link FeedbackEntry}. Stored logs are shared across versions, so callers
 * must not append to — or render — an unvalidated array.
 */
export function parseFeedbackLog(raw: unknown): FeedbackEntry[] {
  return Array.isArray(raw) ? raw.filter(isFeedbackEntry) : [];
}

/** Append a feedback entry to the log. */
export async function logFeedback(entry: FeedbackEntry): Promise<void> {
  await mutateKey(FEEDBACK_KEY, async () => {
    const result = await chrome.storage.local.get(FEEDBACK_KEY);
    const log = parseFeedbackLog(result[FEEDBACK_KEY]);
    log.push(entry);
    // Keep the most recent entries so the log stays bounded.
    if (log.length > MAX_FEEDBACK_ENTRIES) {
      log.splice(0, log.length - MAX_FEEDBACK_ENTRIES);
    }
    await chrome.storage.local.set({ [FEEDBACK_KEY]: log });
  });
}

/** Load all feedback entries. Throws when the storage read rejects. */
export async function loadFeedbackLog(): Promise<FeedbackEntry[]> {
  const result = await chrome.storage.local.get(FEEDBACK_KEY);
  return parseFeedbackLog(result[FEEDBACK_KEY]);
}

/**
 * Clear all feedback entries.
 *
 * Queued behind {@link logFeedback} so an entry logged concurrently cannot
 * land after the removal and resurrect a log the user just cleared.
 */
export async function clearFeedback(): Promise<void> {
  await mutateKey(FEEDBACK_KEY, async () => {
    await chrome.storage.local.remove(FEEDBACK_KEY);
  });
}
