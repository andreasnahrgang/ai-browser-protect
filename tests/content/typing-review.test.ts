/** @jest-environment jsdom */

import { TypingReview, type TypingReviewMessage } from '../../src/content/typing-review';
import type { ComposerSnapshot } from '../../src/content/composer-observer';
import type {
  CancelDetectionRequest,
  DetectPiiRequest,
  EntityType,
  PiiResultResponse,
  PiiSpan,
} from '../../src/shared/message-types';
import {
  TYPING_REVIEW_DEBOUNCE_MS,
  TYPING_REVIEW_MIN_LENGTH,
} from '../../src/shared/constants';

// Opaque per-text hash, like the observer's FNV-1a: never carries the text.
let nextHash = 0;
const hashes = new Map<string, string>();

function hashOf(text: string): string {
  let hash = hashes.get(text);
  if (!hash) {
    nextHash += 1;
    hash = `h${nextHash}`;
    hashes.set(text, hash);
  }
  return hash;
}

function snapshot(text: string): ComposerSnapshot {
  return { text, hash: hashOf(text), length: text.length, at: 0, generation: 1, dirty: true };
}

function span(text: string, entity_type: EntityType): PiiSpan {
  return { start: 0, end: text.length, entity_type, score: 0.9, text, source: 'regex' };
}

function result(requestId: string, spans: PiiSpan[]): PiiResultResponse {
  return { type: 'PII_RESULT', payload: { requestId, spans } };
}

/** Lets the review's promise chain settle after the timer fired. */
async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

interface Harness {
  review: TypingReview;
  detects: DetectPiiRequest[];
  cancels: CancelDetectionRequest[];
  markReviewed: jest.Mock;
  setText(text: string): void;
  currentHash(): string;
}

function setup(
  text: string,
  respond?: (request: DetectPiiRequest) => Promise<PiiResultResponse | undefined>,
): Harness {
  let current: ComposerSnapshot | null = snapshot(text);
  const markReviewed = jest.fn();
  const detects: DetectPiiRequest[] = [];
  const cancels: CancelDetectionRequest[] = [];
  const send = jest.fn((message: TypingReviewMessage) => {
    if (message.type === 'CANCEL_DETECTION') {
      cancels.push(message);
      return Promise.resolve(undefined);
    }
    detects.push(message);
    return respond
      ? respond(message)
      : Promise.resolve(result(message.payload.requestId, [span('Max Mustermann', 'PERSON')]));
  });

  const review = new TypingReview(
    { getSnapshot: () => current, markReviewed },
    { send },
  );

  return {
    review,
    detects,
    cancels,
    markReviewed,
    setText: (next: string) => {
      current = snapshot(next);
    },
    currentHash: () => current!.hash,
  };
}

describe('TypingReview', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    hashes.clear();
    nextHash = 0;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps the debounce inside the ADR 0020 latency budget', () => {
    expect(TYPING_REVIEW_DEBOUNCE_MS).toBeGreaterThanOrEqual(400);
    expect(TYPING_REVIEW_DEBOUNCE_MS).toBeLessThanOrEqual(600);
  });

  it('sends one detection only after the last input settled', async () => {
    const harness = setup('Hallo Max Mustermann');

    harness.review.notify();
    jest.advanceTimersByTime(TYPING_REVIEW_DEBOUNCE_MS - 100);
    expect(harness.detects).toHaveLength(0);

    harness.review.notify();
    jest.advanceTimersByTime(TYPING_REVIEW_DEBOUNCE_MS - 100);
    await flush();
    expect(harness.detects).toHaveLength(0);

    jest.advanceTimersByTime(100);
    await flush();
    expect(harness.detects).toHaveLength(1);
    expect(harness.detects[0].payload).toMatchObject({
      text: 'Hallo Max Mustermann',
      origin: 'typing',
    });
    expect(harness.detects[0].payload.requestId).toEqual(expect.any(String));
  });

  it('skips an unchanged hash and marks the reviewed text', async () => {
    const harness = setup('Hallo Max Mustermann');

    harness.review.notify();
    jest.advanceTimersByTime(TYPING_REVIEW_DEBOUNCE_MS);
    await flush();
    expect(harness.detects).toHaveLength(1);
    expect(harness.markReviewed).toHaveBeenCalledWith(harness.currentHash());

    harness.review.notify();
    jest.advanceTimersByTime(TYPING_REVIEW_DEBOUNCE_MS);
    await flush();
    expect(harness.detects).toHaveLength(1);
  });

  it('cancels a running detection on new input and ignores the late result', async () => {
    let resolveFirst: (value: PiiResultResponse | undefined) => void = () => undefined;
    const first = new Promise<PiiResultResponse | undefined>((resolve) => {
      resolveFirst = resolve;
    });
    let calls = 0;
    const harness = setup('Hallo Max Mustermann', (request) => {
      calls += 1;
      return calls === 1
        ? first
        : Promise.resolve(result(request.payload.requestId, [span('neu@example.com', 'EMAIL')]));
    });

    harness.review.notify();
    jest.advanceTimersByTime(TYPING_REVIEW_DEBOUNCE_MS);
    await flush();
    expect(harness.detects).toHaveLength(1);
    const firstId = harness.detects[0].payload.requestId;

    harness.setText('Neue Eingabe mit PII');
    harness.review.notify();
    expect(harness.cancels).toEqual([
      { type: 'CANCEL_DETECTION', payload: { requestId: firstId } },
    ]);

    jest.advanceTimersByTime(TYPING_REVIEW_DEBOUNCE_MS);
    await flush();
    expect(harness.detects).toHaveLength(2);
    expect(harness.review.getPreview()?.categories).toEqual(['EMAIL']);

    resolveFirst(result(firstId, [span('Max Mustermann', 'PERSON')]));
    await flush();
    expect(harness.review.getPreview()?.categories).toEqual(['EMAIL']);
  });

  it('stays silent below the minimum length', async () => {
    const harness = setup('a'.repeat(TYPING_REVIEW_MIN_LENGTH - 1));

    harness.review.notify();
    jest.advanceTimersByTime(TYPING_REVIEW_DEBOUNCE_MS);
    await flush();

    expect(harness.detects).toHaveLength(0);
    expect(harness.review.getPreview()).toBeNull();
  });

  it('returns a preview with counts and categories but no span text', async () => {
    const harness = setup('Hallo Max Mustermann', (request) =>
      Promise.resolve(
        result(request.payload.requestId, [
          span('Max Mustermann', 'PERSON'),
          span('max@example.com', 'EMAIL'),
          span('Max Mustermann', 'PERSON'),
        ]),
      ),
    );

    harness.review.notify();
    jest.advanceTimersByTime(TYPING_REVIEW_DEBOUNCE_MS);
    await flush();

    const preview = harness.review.getPreview();
    expect(preview).toMatchObject({
      hash: harness.currentHash(),
      length: 'Hallo Max Mustermann'.length,
      count: 3,
      categories: ['EMAIL', 'PERSON'],
    });
    expect(Object.keys(preview!)).not.toContain('text');
    expect(JSON.stringify(preview)).not.toContain('Max Mustermann');
    expect(JSON.stringify(preview)).not.toContain('example.com');
    expect(chrome.storage.local.set).not.toHaveBeenCalled();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  it('reports no preview on a detection error and retries the same text', async () => {
    const harness = setup('Hallo Max Mustermann', (request) =>
      Promise.resolve({
        type: 'PII_RESULT',
        error: 'detection failed',
        payload: { requestId: request.payload.requestId, spans: [] },
      }),
    );

    harness.review.notify();
    jest.advanceTimersByTime(TYPING_REVIEW_DEBOUNCE_MS);
    await flush();

    expect(harness.review.getPreview()).toBeNull();
    expect(harness.markReviewed).not.toHaveBeenCalled();

    harness.review.notify();
    jest.advanceTimersByTime(TYPING_REVIEW_DEBOUNCE_MS);
    await flush();
    expect(harness.detects).toHaveLength(2);
  });

  it('stop cancels the in-flight detection and drops the preview', async () => {
    let resolvePending: (value: PiiResultResponse | undefined) => void = () => undefined;
    const pending = new Promise<PiiResultResponse | undefined>((resolve) => {
      resolvePending = resolve;
    });
    const harness = setup('Hallo Max Mustermann', () => pending);

    harness.review.notify();
    jest.advanceTimersByTime(TYPING_REVIEW_DEBOUNCE_MS);
    await flush();
    const requestId = harness.detects[0].payload.requestId;

    harness.review.stop();
    expect(harness.cancels).toEqual([
      { type: 'CANCEL_DETECTION', payload: { requestId } },
    ]);
    expect(harness.review.getPreview()).toBeNull();

    resolvePending(result(requestId, [span('Max Mustermann', 'PERSON')]));
    await flush();
    expect(harness.review.getPreview()).toBeNull();
  });
});
