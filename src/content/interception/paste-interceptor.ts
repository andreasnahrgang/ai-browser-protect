import type { SiteAdapter } from '../site-adapters/site-adapter';
import { insertTextCompat, isTextFormControl } from '../site-adapters/site-adapter';
import type {
  CancelDetectionRequest,
  ComposerMatchState,
  DetectionTimings,
  DetectPiiRequest,
  NerRunFailure,
  PiiSpan,
} from '../../shared/protocol/message-types';
import type { CancelDecision } from '../../shared/protocol/settings-types';
import { applyExplicitCancelOutcome } from './explicit-cancel-outcome';

import {
  isBackgroundOperationError,
  sendMessageTyped,
  sendRuntimeMessageBestEffort,
} from '../../shared/protocol/runtime-transport';
import { MIN_PASTE_LENGTH } from '../constants';
import { errorMessage } from '../../shared/protocol/error-message';
import { isTransientMessagingError } from '../../shared/protocol/transient-errors';
import { createLogger, fireAndForget } from '../../shared/logging';
import { CONTENTEDITABLE_SELECTOR } from '../ui/shared/editable-region';

const logger = createLogger('PG:content');

export interface PasteInterceptorCallbacks {
  onAnalyzing: () => void;
  /**
   * `nerFailure` is set when the result came from pattern detection alone —
   * the page must not report a clean scan in that case.
   */
  onNoPii: (text: string, nerFailure?: NerRunFailure) => void;
  onPiiDetected: (
    text: string,
    spans: PiiSpan[],
    timings?: DetectionTimings,
    nerFailure?: NerRunFailure,
  ) => void;
  onError: (error: string) => void;
  onCanceled: (explicitUserCancel?: boolean) => void;
  /**
   * A qualifying paste arrived while another one was still being detected or
   * reviewed. The interceptor already suppressed it; the page must say so
   * rather than let the clipboard contents disappear silently.
   */
  onPasteBlocked?: () => void;
  onExplicitCancelDecision?: (text: string) => Promise<CancelDecision> | CancelDecision;
  /**
   * Reports how the page's message box was found, each time it matters.
   *
   * `adapter` is proof on its own and clears any standing warning — a
   * supported site can stop matching for one route or one moment of a page's
   * build and match again afterwards. The other two are only reported for a
   * paste that mattered: enough text to have been reviewed, aimed at
   * something that could have accepted it.
   */
  onComposerLookup?: (match: ComposerMatchState) => void;
}

export interface PasteInterceptorOptions {
  /** Delays detection until the content script has restored its local state. */
  waitForReady?: () => Promise<void>;
}

/**
 * Saved cursor/selection state so we can restore it after async detection.
 * `<textarea>` composers (ChatGPT's current client) keep their caret on
 * `selectionStart`/`selectionEnd`, which no DOM Range can describe, so the
 * two cases are tracked separately.
 */
type SavedSelection =
  | { kind: 'range'; range: Range; inputElement: HTMLElement }
  | {
      kind: 'formControl';
      start: number;
      end: number;
      inputElement: HTMLTextAreaElement | HTMLInputElement;
    };

/**
 * One paste's context, alive from the paste event until its text is inserted
 * or its review is dropped. The target and text live here rather than in
 * fields overwritten by the next paste: review is asynchronous, and its text
 * must land where it was taken from.
 */
interface PendingPaste {
  text: string;
  selection: SavedSelection | null;
  /** Set while the detection request is in flight; null before and after. */
  requestId: string | null;
}

/**
 * Manages paste event interception on a monitored LLM chat page.
 */
export class PasteInterceptor {
  private adapter: SiteAdapter;
  private callbacks: PasteInterceptorCallbacks;
  private enabled = true;
  private requestCounter = 0;
  private pendingPaste: PendingPaste | null = null;
  private canceledRequestIds = new Set<string>();
  private waitForReady: () => Promise<void>;

  constructor(
    adapter: SiteAdapter,
    callbacks: PasteInterceptorCallbacks,
    options: PasteInterceptorOptions = {},
  ) {
    this.adapter = adapter;
    this.callbacks = callbacks;
    this.waitForReady = options.waitForReady ?? (() => Promise.resolve());
  }

  /** Start listening for paste events on the input element. */
  start(): void {
    // Capture on window so a page-level document listener cannot insert the
    // clipboard contents before the asynchronous review flow holds the paste.
    window.addEventListener('paste', this.handlePaste, true);
  }

  /** Stop listening for paste events. */
  stop(): void {
    window.removeEventListener('paste', this.handlePaste, true);
  }

  /** Enable or disable interception. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  cancelActiveDetection(): void {
    const pending = this.pendingPaste;
    if (!pending?.requestId) return;

    const requestId = pending.requestId;
    // The context stays owned by this paste until the cancel decision
    // resolves; only the in-flight request id is cleared.
    pending.requestId = null;
    this.canceledRequestIds.add(requestId);

    const request: CancelDetectionRequest = {
      type: 'CANCEL_DETECTION',
      payload: { requestId },
    };
    // CANCEL_DETECTION does answer, but `canceledRequestIds` already owns the
    // decision locally, so the acknowledgment has nothing to report back.
    sendRuntimeMessageBestEffort(request);

    this.callbacks.onCanceled(true);
    void fireAndForget(this.resolveExplicitCancellation(pending), 'explicit cancellation', logger);
  }

  /**
   * Release a paste context whose review ended without inserting anything
   * (the user chose to drop it). Called by the owner of the review; a plain
   * insert releases through {@link insertIntoComposer}.
   */
  discardPendingPaste(): void {
    this.pendingPaste = null;
  }

  /**
   * Consume a pending cancellation: true when this request was canceled.
   *
   * The id is removed on the first check so the three steps that can observe a
   * cancellation (before sending, after the response, in the error path) each
   * see it at most once, and a late step does not re-handle it.
   */
  private consumeCancellation(requestId: string): boolean {
    if (!this.canceledRequestIds.has(requestId)) return false;
    this.canceledRequestIds.delete(requestId);
    return true;
  }

  private handlePaste = (event: ClipboardEvent): void => {
    if (!this.enabled) return;

    const target = composedTarget(event);
    const adapterInput = this.adapter.getInputElement();

    // A successful lookup is evidence about the adapter regardless of where
    // this paste is aimed, so it is reported before anything else and clears
    // a standing warning even for a paste this interceptor will ignore.
    if (adapterInput) this.callbacks.onComposerLookup?.('adapter');

    const adapterOwnsTarget =
      !!adapterInput && (adapterInput === target || adapterInput.contains(target as Node | null));

    let inputElement: HTMLElement;
    let degraded = false;

    if (adapterOwnsTarget) {
      inputElement = adapterInput as HTMLElement;
    } else if (isPlausibleComposerTarget(target)) {
      // The adapter either found nothing or found something this paste is not
      // going into. Both are the same situation from here: a plausible
      // message box in front of us that the adapter does not vouch for.
      // Taking it is what keeps a vendor redesign from leaving pastes
      // unreviewed; saying so is what keeps that invisible from being fine.
      inputElement = editableHostOf(target) ?? (target as HTMLElement);
      degraded = true;
    } else {
      // A stray Ctrl+V, or a paste into a search or settings field. Neither
      // says anything about this page's message box.
      return;
    }

    const text = event.clipboardData?.getData('text/plain');
    if (!text || text.length < MIN_PASTE_LENGTH) return;

    if (degraded) this.callbacks.onComposerLookup?.('generic');

    // One paste at a time. A review still holds the composer target and text
    // it was started for; letting this paste replace them would make the
    // earlier review insert into the wrong place. Suppress it and say why.
    if (this.pendingPaste) {
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onPasteBlocked?.();
      return;
    }

    const pending: PendingPaste = {
      text,
      // Saved before preventing default, so detection can restore the caret.
      selection: this.captureSelection(inputElement),
      requestId: null,
    };
    this.pendingPaste = pending;

    event.preventDefault();
    event.stopPropagation();

    void fireAndForget(this.awaitReadyThenAnalyze(pending), 'paste processing', logger);
  };

  private captureSelection(inputElement: HTMLElement): SavedSelection | null {
    if (isTextFormControl(inputElement)) {
      return {
        kind: 'formControl',
        start: inputElement.selectionStart ?? inputElement.value.length,
        end: inputElement.selectionEnd ?? inputElement.value.length,
        inputElement,
      };
    }

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    return {
      kind: 'range',
      range: selection.getRangeAt(0).cloneRange(),
      inputElement,
    };
  }

  private async awaitReadyThenAnalyze(pending: PendingPaste): Promise<void> {
    const { text } = pending;
    try {
      await this.waitForReady();
    } catch (error) {
      this.callbacks.onError(errorMessage(error));
      this.insertIntoComposer(text);
      return;
    }

    // Settings can disable interception while the synchronous guard holds an
    // initial page-load paste. Restore that paste once the preference is known.
    if (!this.enabled) {
      this.insertIntoComposer(text);
      return;
    }

    this.callbacks.onAnalyzing();
    await this.analyze(text);
  }

  private async analyze(text: string): Promise<void> {
    // Direct callers (and tests) may analyze without a paste event; give
    // them their own context so cancellation still has an owner.
    const pending =
      this.pendingPaste ?? ({ text, selection: null, requestId: null } satisfies PendingPaste);
    this.pendingPaste = pending;

    const requestId = `pg_${++this.requestCounter}_${Date.now()}`;
    pending.requestId = requestId;

    try {
      // Detection options are resolved in the background from persisted
      // settings, so the content side sends text only.
      const request: DetectPiiRequest = {
        type: 'DETECT_PII',
        payload: { text, requestId },
      };

      const response = await sendMessageTyped(request);

      if (this.consumeCancellation(requestId)) {
        // The explicit-cancellation flow owns the context until its decision
        // resolves; releasing here would let a new paste remap the target.
        return;
      }

      if (isBackgroundOperationError(response)) {
        logger.error('Detection pipeline error:', response.error);
        this.callbacks.onError(`Detection failed: ${response.error}`);
        this.insertIntoComposer(text);
        return;
      }

      if (response.type === 'DETECTION_CANCELED') {
        this.finishPending(pending);
        this.callbacks.onCanceled(false);
        return;
      }

      const { spans, timings, nerFailure } = response.payload;

      if (spans.length === 0) {
        this.callbacks.onNoPii(text, nerFailure);
        // The no-PII handler inserts the text; releasing here also covers a
        // handler that chooses not to, so the page cannot stay paste-blocked.
        this.finishPending(pending);
      } else {
        // The review overlay owns the context until the user confirms,
        // pastes the original, or drops it.
        this.callbacks.onPiiDetected(text, spans, timings, nerFailure);
      }
    } catch (err) {
      if (this.consumeCancellation(requestId)) {
        return;
      }

      const message = errorMessage(err);

      if (isTransientMessagingError(message)) {
        logger.warn('Extension reloaded; refresh this page to reattach Privacy Guardrail.');
        this.finishPending(pending);
        this.callbacks.onError('Extension reloaded. Refresh this page and paste again.');
        return;
      }

      logger.error('Detection error:', err);
      this.callbacks.onError(message);
      this.insertIntoComposer(text);
    } finally {
      if (pending.requestId === requestId) pending.requestId = null;
    }
  }

  private async resolveExplicitCancellation(pending: PendingPaste): Promise<void> {
    try {
      if (pending.text && this.callbacks.onExplicitCancelDecision) {
        const decision = await this.callbacks.onExplicitCancelDecision(pending.text);
        applyExplicitCancelOutcome(decision, pending.text, {
          insertText: (text) => this.insertIntoComposer(text),
          discardPendingPaste: () => this.discardPendingPaste(),
        });
      }
    } catch (error) {
      logger.error('Cancel decision failed:', error);
    } finally {
      this.finishPending(pending);
    }
  }

  /** Restore the saved cursor position so text inserts at the original caret. */
  private restoreSelection(saved: SavedSelection): void {
    saved.inputElement.focus();

    if (saved.kind === 'formControl') {
      try {
        saved.inputElement.setSelectionRange(saved.start, saved.end);
      } catch {
        // Input types such as `email` reject setSelectionRange; the insert
        // still lands, just at the caret the browser chose on focus.
      }
      return;
    }

    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(saved.range);
    }
  }

  /**
   * Insert into the message box the paste came from.
   *
   * The target comes from the selection saved at paste time, not from a fresh
   * adapter lookup. Review is asynchronous, and asking the adapter again
   * afterwards means the insert can land somewhere else than the text was
   * taken from — or nowhere, if the adapter has stopped matching in between,
   * which is exactly when reviewed text must not be dropped.
   *
   * The adapter is consulted only when there is no saved selection, which is
   * an insert with no paste behind it.
   */
  insertIntoComposer(text: string): void {
    const pending = this.pendingPaste;
    const input = pending?.selection?.inputElement ?? this.adapter.getInputElement();
    if (!input) {
      // Report the miss rather than returning silently: reviewed text must
      // never disappear without the user knowing.
      this.callbacks.onComposerLookup?.('none');
      this.finishPending(pending);
      return;
    }

    if (pending?.selection) this.restoreSelection(pending.selection);
    insertTextCompat(input, text);
    this.finishPending(pending);
  }

  /** Release the context only while it is still the one being finished. */
  private finishPending(pending: PendingPaste | null): void {
    if (pending && this.pendingPaste === pending) {
      this.pendingPaste = null;
    }
  }
}

/**
 * The paste's real target.
 *
 * `event.target` is retargeted at the shadow host for a composer inside a
 * shadow root, which reads as "the message box is missing" when it is merely
 * encapsulated. `composedPath()[0]` is the node the user actually typed into.
 */
function composedTarget(event: ClipboardEvent): EventTarget | null {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
  return path[0] ?? event.target;
}

/**
 * The editable element `target` belongs to: itself for a form control, the
 * `contenteditable` host for a node inside a rich editor. Insertion has to
 * address the host, not the paragraph the caret happened to be in.
 */
function editableHostOf(target: EventTarget | null): HTMLElement | null {
  const element = target as HTMLElement | null;
  if (!element || typeof element.closest !== 'function') return null;
  if (element.tagName === 'TEXTAREA' || element.tagName === 'INPUT') return element;
  return (
    element.closest<HTMLElement>(CONTENTEDITABLE_SELECTOR) ??
    (element.isContentEditable ? element : null)
  );
}

/**
 * True when this paste target could plausibly be this page's message box —
 * the precondition for taking a paste the adapter did not vouch for.
 *
 * Two things are excluded. A target that accepts no text at all: a stray
 * Ctrl+V outside any field still reaches this listener, and says nothing
 * about the adapter. And a single-line `<input>`: every composer on every
 * supported site is a textarea or a contenteditable, so a paste into a search
 * or settings field is not evidence that the site's message box moved.
 *
 * Duck-typed rather than `instanceof`-checked so it also holds for elements
 * from another realm, matching `isTextFormControl`.
 */
function isPlausibleComposerTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.closest !== 'function') return false;
  if (element.tagName === 'TEXTAREA') return true;
  // `isContentEditable` is the direct answer — and the only one that holds
  // for `contenteditable="plaintext-only"` or an inner node of an editable
  // host — but it is not implemented everywhere the tests run, so the
  // attribute lookup backs it up.
  if (element.isContentEditable) return true;
  return element.closest(CONTENTEDITABLE_SELECTOR) !== null;
}
