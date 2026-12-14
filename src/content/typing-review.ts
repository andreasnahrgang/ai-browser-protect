import { TYPING_REVIEW_DEBOUNCE_MS, TYPING_REVIEW_MIN_LENGTH } from '../shared/constants';
import type {
  CancelDetectionRequest,
  DetectPiiRequest,
  EntityType,
  PiiResultResponse,
  PiiSpan,
} from '../shared/message-types';
import type { ComposerSnapshot } from './composer-observer';

/** The part of {@link ComposerObserver} the review needs; the real observer
 *  fits structurally. */
export interface TypingReviewObserver {
  getSnapshot(): ComposerSnapshot | null;
  markReviewed(hash: string): void;
}

export type TypingReviewMessage = DetectPiiRequest | CancelDetectionRequest;

/** Local preview of a typing detection: counts and categories only.
 *  Span text never leaves the pipeline (ADR 0020). */
export interface TypingReviewPreview {
  readonly requestId: string;
  readonly hash: string;
  readonly length: number;
  readonly count: number;
  readonly categories: readonly EntityType[];
}

export interface TypingReviewOptions {
  /** Injected transport; the wiring supplies the runtime/offscreen bridge. */
  send: (message: TypingReviewMessage) => Promise<PiiResultResponse | undefined>;
  debounceMs?: number;
  minLength?: number;
  now?: () => number;
}

function categoriesOf(spans: readonly PiiSpan[]): EntityType[] {
  return [...new Set(spans.map((span) => span.entity_type))].sort();
}

/**
 * Debounced typing review: waits for typing to settle after the last composer
 * change, cancels a superseded detection, and keeps only a text-free preview
 * of the result. No storage, no audit, no network of its own (ADR 0020).
 */
export class TypingReview {
  private readonly observer: TypingReviewObserver;
  private readonly send: TypingReviewOptions['send'];
  private readonly debounceMs: number;
  private readonly minLength: number;
  private readonly now: () => number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: string | null = null;
  private lastHash: string | null = null;
  private preview: TypingReviewPreview | null = null;
  private sequence = 0;

  constructor(observer: TypingReviewObserver, options: TypingReviewOptions) {
    this.observer = observer;
    this.send = options.send;
    this.debounceMs = options.debounceMs ?? TYPING_REVIEW_DEBOUNCE_MS;
    this.minLength = options.minLength ?? TYPING_REVIEW_MIN_LENGTH;
    this.now = options.now ?? (() => Date.now());
  }

  /** Call on every composer change: restarts the debounce and cancels a
   *  running detection so only one detection is ever current. */
  notify(): void {
    this.cancelInFlight();
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.review();
    }, this.debounceMs);
  }

  /** Runs detection against the current snapshot right away (the send gate
   *  reuses this when the hash moved). */
  async review(): Promise<TypingReviewPreview | null> {
    this.clearTimer();
    const snapshot = this.observer.getSnapshot();
    if (!snapshot || snapshot.length < this.minLength) {
      this.preview = null;
      return null;
    }
    // Unchanged (or already reviewed) text owes no new detection.
    if (!snapshot.dirty || snapshot.hash === this.lastHash) return this.preview;

    this.cancelInFlight();
    const requestId = `typing-${(this.sequence += 1)}-${this.now()}`;
    this.inFlight = requestId;
    this.lastHash = snapshot.hash;

    let response: PiiResultResponse | undefined;
    try {
      response = await this.send({
        type: 'DETECT_PII',
        payload: { text: snapshot.text, requestId, origin: 'typing' },
      });
    } catch {
      response = undefined;
    }

    // A newer input superseded this request; its result must not land.
    if (this.inFlight !== requestId) return null;
    this.inFlight = null;
    if (!response || response.error || response.payload.requestId !== requestId) {
      this.lastHash = null;
      return null;
    }
    if (this.observer.getSnapshot()?.hash !== snapshot.hash) {
      this.lastHash = null;
      return null;
    }

    this.preview = {
      requestId,
      hash: snapshot.hash,
      length: snapshot.length,
      count: response.payload.spans.length,
      categories: categoriesOf(response.payload.spans),
    };
    this.observer.markReviewed(snapshot.hash);
    return this.preview;
  }

  getPreview(): TypingReviewPreview | null {
    return this.preview;
  }

  /** Drops timer, in-flight detection and preview (disable/unload rule). */
  stop(): void {
    this.clearTimer();
    this.cancelInFlight();
    this.preview = null;
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
  }

  private cancelInFlight(): void {
    const requestId = this.inFlight;
    if (requestId === null) return;
    this.inFlight = null;
    try {
      void Promise.resolve(
        this.send({ type: 'CANCEL_DETECTION', payload: { requestId } }),
      ).catch(() => undefined);
    } catch {
      // A failed cancel must not break the next review.
    }
  }
}
