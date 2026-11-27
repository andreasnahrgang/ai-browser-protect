import type { FeedbackEntry } from './message-types';

const FEEDBACK_KEY = 'pg_feedback';

/** Append a feedback entry to the log. */
export async function logFeedback(entry: FeedbackEntry): Promise<void> {
  const result = await chrome.storage.local.get(FEEDBACK_KEY);
  const log: FeedbackEntry[] = result[FEEDBACK_KEY] || [];
  log.push(entry);
  // Keep last 1000 entries to avoid unbounded growth
  if (log.length > 1000) {
    log.splice(0, log.length - 1000);
  }
  await chrome.storage.local.set({ [FEEDBACK_KEY]: log });
}

/** Get all feedback entries. */
export async function getFeedbackLog(): Promise<FeedbackEntry[]> {
  const result = await chrome.storage.local.get(FEEDBACK_KEY);
  return result[FEEDBACK_KEY] || [];
}

/** Clear all feedback entries. */
export async function clearFeedback(): Promise<void> {
  await chrome.storage.local.remove(FEEDBACK_KEY);
}
