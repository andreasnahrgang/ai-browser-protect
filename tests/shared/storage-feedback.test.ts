import { clearFeedback, getFeedbackLog, logFeedback } from '../../src/shared/storage';
import type { FeedbackEntry } from '../../src/shared/message-types';

/**
 * Characterization of the feedback log persisted by `storage.ts`: append-only,
 * capped at 1000 entries, stored under `pg_feedback` in `chrome.storage.local`.
 */
const FEEDBACK_KEY = 'pg_feedback';

let store: Record<string, unknown>;

function entry(timestamp: number): FeedbackEntry {
  return {
    text: `text-${timestamp}`,
    detectedType: 'PERSON',
    correctedType: 'NOT_PII',
    context: 'ctx',
    timestamp,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  store = {};
  (chrome.storage.local.get as jest.Mock).mockImplementation(async (key: string) => ({
    [key]: store[key],
  }));
  (chrome.storage.local.set as jest.Mock).mockImplementation(async (patch: Record<string, unknown>) => {
    Object.assign(store, patch);
  });
  (chrome.storage.local.remove as jest.Mock).mockImplementation(async (key: string) => {
    delete store[key];
  });
});

describe('feedback log', () => {
  it('appends entries in insertion order under pg_feedback', async () => {
    await logFeedback(entry(1));
    await logFeedback(entry(2));

    expect(store[FEEDBACK_KEY]).toEqual([entry(1), entry(2)]);
    await expect(getFeedbackLog()).resolves.toEqual([entry(1), entry(2)]);
  });

  it('returns an empty log when nothing has been stored', async () => {
    await expect(getFeedbackLog()).resolves.toEqual([]);
  });

  it('keeps only the newest 1000 entries', async () => {
    const seeded = Array.from({ length: 1000 }, (_, i) => entry(i));
    store[FEEDBACK_KEY] = seeded;

    await logFeedback(entry(1000));

    const log = store[FEEDBACK_KEY] as FeedbackEntry[];
    expect(log).toHaveLength(1000);
    expect(log[0]).toEqual(entry(1));
    expect(log[999]).toEqual(entry(1000));
  });

  it('clears the stored log', async () => {
    await logFeedback(entry(1));

    await clearFeedback();

    expect(store[FEEDBACK_KEY]).toBeUndefined();
    await expect(getFeedbackLog()).resolves.toEqual([]);
  });
});
