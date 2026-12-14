import type { ComposerSnapshot } from './composer-observer';
import type { PiiSpan, TypingReviewMode } from '../shared/message-types';

/**
 * Pre-send gate (ADR 0020).
 *
 * Holds a send that would carry text nobody has reviewed yet, runs the
 * detection once, and releases the send through a one-time token. Text is
 * never persisted: only the last hash and the in-flight request live here.
 */

export type SendAction = 'enter' | 'submit' | 'click';

/** What the scan produced; `undefined` means the check failed or timed out. */
export interface SendGateDetection {
  spans: PiiSpan[];
  timings?: { totalMs: number };
}

export interface SendGateReviewInput {
  text: string;
  hash: string;
  spans: PiiSpan[];
  timings?: { totalMs: number };
  action: SendAction;
}

/** The slice of {@link ComposerObserver} the gate needs. */
export interface SendGateObserver {
  getSnapshot(): ComposerSnapshot | null;
  hash(text: string): string;
  suppressNext(generation: number): void;
  markReviewed(hash: string): void;
  start(): void;
  stop(): void;
}

export interface SendGateAuditInput {
  reasonCode: 'send-blocked' | 'send-override';
  severity: 'warning' | 'critical';
  /** True for a refusal, false for an explicit override. */
  blocked: boolean;
}

export interface SendGateDeps {
  observer: SendGateObserver;
  getComposer: () => HTMLElement | null;
  /** Runs the existing detection pipeline for the composer text. */
  scan: (text: string) => Promise<SendGateDetection | undefined>;
  /** Assistive/block: the existing review overlay. Resolution comes back via
   *  {@link SendGate.applyReplacement}, {@link SendGate.releaseOriginal} or
   *  {@link SendGate.cancel}. */
  presentReview: (input: SendGateReviewInput) => void;
  /** Warn: explicit confirmation before the original may go out. */
  confirmSend: (input: { text: string; spans: PiiSpan[] }) => Promise<boolean>;
  audit?: (input: SendGateAuditInput) => void;
  hint?: (message: string) => void;
  /** Re-triggers the send that was held; false means the user must send again. */
  replay?: (action: SendAction) => boolean;
  now?: () => number;
}

/** A replay token is short-lived: the send it releases happens right after it. */
const TOKEN_TTL_MS = 2_000;
const UNPROTECTED_HINT_INTERVAL_MS = 10_000;

interface PendingSend {
  text: string;
  hash: string;
  action: SendAction;
}

function eventTarget(event: Event): EventTarget | null {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
  return path[0] ?? event.target;
}

function targetInside(target: EventTarget | null, composer: HTMLElement): boolean {
  return target === composer || (target instanceof Node && composer.contains(target));
}

function isEditableTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.closest !== 'function') return false;
  if (element.tagName === 'TEXTAREA') return true;
  if (element.isContentEditable) return true;
  return element.closest('[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]') !== null;
}

/** Read the composer's current text; the observer uses the same extraction. */
export function readComposerText(composer: HTMLElement): string {
  if (composer.tagName === 'TEXTAREA' || composer.tagName === 'INPUT') {
    return (composer as HTMLTextAreaElement).value;
  }
  return composer.innerText ?? composer.textContent ?? '';
}

const BUTTON_SELECTOR = 'button,[role="button"],input[type="submit"],input[type="button"]';

/**
 * The accessible labels a composer's send control carries, exactly.
 *
 * A phrase that only contains one of them ("Send feedback", "Send email to
 * support") is a different button on purpose, not a variant of this one.
 */
const SEND_LABELS = new Set([
  'send',
  'send button',
  'send message',
  'send prompt',
  'send your message',
  'senden',
  'nachricht senden',
  'absenden',
  'submit',
]);

/** How far above the composer a send control may sit when no form bounds it. */
const COMPOSER_CONTAINER_DEPTH = 3;

function normalizeLabel(value: string): string {
  return value
    .replace(/[\s_-]+/g, ' ')
    .trim()
    .replace(/[.!…:]+$/, '')
    .toLowerCase();
}

function accessibleLabel(button: HTMLElement): string {
  const aria = button.getAttribute('aria-label');
  if (aria) return normalizeLabel(aria);
  const title = button.getAttribute('title');
  if (title) return normalizeLabel(title);
  const testId = button.getAttribute('data-testid');
  if (testId) return normalizeLabel(testId);
  if (button.tagName === 'INPUT') return normalizeLabel((button as HTMLInputElement).value);
  return normalizeLabel(button.textContent ?? '');
}

function isSendLabel(button: HTMLElement): boolean {
  return SEND_LABELS.has(accessibleLabel(button));
}

/**
 * True when the button belongs to this composer's send path: the same form, a
 * sibling beside it, or inside the nearest block around it.
 *
 * Site chrome ("Send feedback", "Send email") sits outside those bounds, and
 * that is the point: holding a foreign button means deciding about a send that
 * is not this composer's. A "Send" button that is a direct sibling of the
 * composer is still accepted — that is the generic textarea-plus-button layout.
 */
function isOwnedByComposer(button: HTMLElement, composer: HTMLElement): boolean {
  const form = composer.closest('form');
  if (form) return button.closest('form') === form;

  if (button.parentElement === composer.parentElement) return true;

  let node: HTMLElement | null = composer;
  for (let depth = 0; depth < COMPOSER_CONTAINER_DEPTH; depth += 1) {
    const parent: HTMLElement | null = node?.parentElement ?? null;
    if (!parent || parent === document.body || parent === document.documentElement) return false;
    if (parent.contains(button)) return true;
    node = parent;
  }
  return false;
}

/**
 * Heuristic for the composer's send button: it has to belong to the composer
 * (see {@link isOwnedByComposer}) and carry an exact send label — or be an
 * `<input type="submit">` inside that same region.
 */
export function isSendButton(target: EventTarget | null, composer: HTMLElement): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.closest !== 'function') return false;
  if (element.closest('[aria-disabled="true"],[disabled]')) return false;

  const button = element.closest<HTMLElement>(BUTTON_SELECTOR);
  if (!button || !isOwnedByComposer(button, composer)) return false;

  if (button.tagName === 'INPUT' && (button as HTMLInputElement).type === 'submit') return true;
  return isSendLabel(button);
}

/** Find the composer's send button for a replay. */
export function findSendButton(composer: HTMLElement): HTMLElement | null {
  for (const candidate of Array.from(document.querySelectorAll<HTMLElement>(BUTTON_SELECTOR))) {
    if (isSendButton(candidate, composer)) return candidate;
  }
  return null;
}

function setNativeValue(control: HTMLTextAreaElement | HTMLInputElement, value: string): void {
  const prototype = control.tagName === 'TEXTAREA'
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
  if (descriptor?.set) descriptor.set.call(control, value);
  else control.value = value;
}

/**
 * Replace the whole composer text in place.
 *
 * A textarea goes through `setRangeText` on the full range, so the caret ends
 * up after the replacement instead of drifting by the length difference.
 * A contenteditable is selected as a whole Range first, then `insertText`
 * keeps the site's editor state in sync. Offsets are never carried across the
 * replacement: the full text is replaced, so there is nothing to drift.
 */
export function replaceComposerText(composer: HTMLElement, text: string): void {
  if (composer.tagName === 'TEXTAREA' || composer.tagName === 'INPUT') {
    const control = composer as HTMLTextAreaElement;
    control.focus();
    try {
      control.setRangeText(text, 0, control.value.length, 'end');
    } catch {
      // Older engines reject setRangeText on some input types; the value is
      // still what the user sees.
      setNativeValue(control, text);
    }
    control.dispatchEvent(
      new InputEvent('input', {
        inputType: 'insertReplacementText',
        data: text,
        bubbles: true,
        cancelable: true,
      }),
    );
    return;
  }

  composer.focus();
  const selection = window.getSelection();
  if (selection) {
    const range = document.createRange();
    range.selectNodeContents(composer);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  const inserted = typeof document.execCommand === 'function'
    && document.execCommand('insertText', false, text);
  if (inserted) return;

  // execCommand is deprecated and absent in some environments. The text is
  // still replaced; only the editor's own undo state is lost.
  composer.textContent = text;
  composer.dispatchEvent(
    new InputEvent('input', {
      inputType: 'insertReplacementText',
      data: text,
      bubbles: true,
      cancelable: true,
    }),
  );
}

export class SendGate {
  private readonly deps: SendGateDeps;
  private readonly now: () => number;
  private mode: TypingReviewMode = 'off';
  private running = false;
  private pending: PendingSend | null = null;
  private token: { hash: string; at: number } | null = null;
  /** Text a paste review already scanned and put into the composer. */
  private lastReviewed: { text: string; hash: string } | null = null;
  private lastUnprotectedHintAt = 0;

  constructor(deps: SendGateDeps) {
    this.deps = deps;
    this.now = deps.now ?? (() => Date.now());
  }

  /** `off` removes every listener and the observer's snapshot (ADR 0020). */
  setMode(mode: TypingReviewMode): void {
    this.mode = mode;
    if (mode === 'off') {
      this.stop();
      return;
    }
    this.start();
  }

  getMode(): TypingReviewMode {
    return this.mode;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    window.addEventListener('keydown', this.handleKeyDown, true);
    window.addEventListener('click', this.handleClick, true);
    window.addEventListener('submit', this.handleSubmit, true);
    this.deps.observer.start();
  }

  stop(): void {
    if (this.running) {
      window.removeEventListener('keydown', this.handleKeyDown, true);
      window.removeEventListener('click', this.handleClick, true);
      window.removeEventListener('submit', this.handleSubmit, true);
      this.running = false;
    }
    this.deps.observer.stop();
    this.pending = null;
    this.token = null;
    this.lastReviewed = null;
  }

  /**
   * A paste review already scanned this text and put it into the composer.
   *
   * The gate keeps it by hash and content so the same send is not reviewed
   * twice (ADR 0020). Only an exact match counts: one more character and the
   * text owes its own check.
   */
  noteReviewedText(text: string): void {
    const hash = this.deps.observer.hash(text);
    this.lastReviewed = { text, hash };
    this.deps.observer.markReviewed(hash);
  }

  /** The overlay's "original on request" path. In block this never sends. */
  releaseOriginal(): boolean {
    const pending = this.pending;
    if (!pending) return false;

    if (this.mode === 'block') {
      this.deps.audit?.({ reasonCode: 'send-blocked', severity: 'critical', blocked: true });
      this.deps.hint?.('\u26D4 Sending the original is blocked by policy');
      this.pending = null;
      return false;
    }

    this.deps.audit?.({ reasonCode: 'send-override', severity: 'warning', blocked: false });
    this.release(pending.hash, pending.action);
    return true;
  }

  /** Replace the held composer text, then replay outside block mode. */
  applyReplacement(text: string): boolean {
    const pending = this.pending;
    if (!pending) return false;
    const composer = this.deps.getComposer();

    if (composer && this.replaceIfCurrent(composer, pending.hash, text)) {
      this.pending = null;
      if (this.mode === 'block') {
        this.deps.hint?.('\u2713 Replaced \u2014 press send again');
        return true;
      }
      this.release(this.deps.observer.hash(text), pending.action);
      return true;
    }

    // The composer moved while the overlay was open. Do not write offsets from
    // the reviewed text into newer text; detect the current text instead.
    this.pending = null;
    const current = composer ? readComposerText(composer) : '';
    if (!composer || current.length === 0) {
      this.deps.hint?.('Text changed \u2014 send again to check the new text');
      return false;
    }
    this.pending = {
      text: current,
      hash: this.deps.observer.hash(current),
      action: pending.action,
    };
    this.deps.hint?.('Text changed \u2014 checking again');
    void this.decide(this.pending.text, this.pending.hash, this.pending.action);
    return false;
  }

  /** Overlay cancelled: nothing is sent, the text stays where it was. */
  cancel(): void {
    this.pending = null;
    this.token = null;
  }

  private replaceIfCurrent(composer: HTMLElement, expectedHash: string, text: string): boolean {
    if (this.deps.observer.hash(readComposerText(composer)) !== expectedHash) return false;

    const snapshot = this.deps.observer.getSnapshot();
    if (snapshot) {
      // Our own replacement must not look like typing and start a detection.
      this.deps.observer.suppressNext(snapshot.generation);
    }
    replaceComposerText(composer, text);
    this.deps.observer.markReviewed(this.deps.observer.hash(text));
    return true;
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.running) return;
    // Shift+Enter is a line break, IME Enter belongs to the composition.
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;

    const composer = this.deps.getComposer();
    if (!composer) {
      if (this.mode === 'block' && isEditableTarget(eventTarget(event))) {
        this.hintUnprotected();
      }
      return;
    }
    if (!targetInside(eventTarget(event), composer)) return;
    this.onSendAttempt(event, 'enter', composer);
  };

  private handleClick = (event: MouseEvent): void => {
    if (!this.running || event.button !== 0) return;
    const composer = this.deps.getComposer();
    if (!composer || !isSendButton(eventTarget(event), composer)) return;
    this.onSendAttempt(event, 'click', composer);
  };

  private handleSubmit = (event: Event): void => {
    if (!this.running) return;
    const composer = this.deps.getComposer();
    const form = event.target;
    if (!composer || !(form instanceof HTMLFormElement) || !form.contains(composer)) return;
    this.onSendAttempt(event, 'submit', composer);
  };

  private onSendAttempt(event: Event, action: SendAction, composer: HTMLElement): void {
    const text = readComposerText(composer);
    if (text.length === 0) return;

    // A second path for the same send (Enter then form submit): the review is
    // already running, so hold this one too instead of starting another.
    if (this.pending) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    const hash = this.deps.observer.hash(text);
    if (this.token && this.token.hash === hash && this.now() - this.token.at < TOKEN_TTL_MS) {
      // This event is our own replay. Consume the token exactly once.
      this.token = null;
      return;
    }
    if (this.isReviewed(text, hash)) return;

    event.preventDefault();
    event.stopPropagation();
    this.pending = { text, hash, action };
    void this.decide(text, hash, action);
  }

  private isReviewed(text: string, hash: string): boolean {
    const reviewed = this.lastReviewed;
    if (reviewed && reviewed.hash === hash && reviewed.text === text) return true;
    return snapshotsMatch(this.deps.observer.getSnapshot(), hash);
  }

  private async decide(text: string, hash: string, action: SendAction): Promise<void> {
    let detection: SendGateDetection | undefined;
    try {
      detection = await this.deps.scan(text);
    } catch {
      detection = undefined;
    }

    // Text changed while the check ran; that newer text owes its own check.
    if (this.pending?.hash !== hash) return;

    if (!detection) {
      this.failDetection(hash, action);
      return;
    }

    if (detection.spans.length === 0) {
      this.deps.observer.markReviewed(hash);
      this.release(hash, action);
      return;
    }

    if (this.mode === 'warn') {
      const confirmed = await this.deps.confirmSend({ text, spans: detection.spans });
      if (this.pending?.hash !== hash) return;
      if (!confirmed) {
        this.pending = null;
        this.deps.hint?.('Send held \u2014 personal data detected');
        return;
      }
      this.deps.audit?.({ reasonCode: 'send-override', severity: 'warning', blocked: false });
      this.release(hash, action);
      return;
    }

    this.deps.presentReview({
      text,
      hash,
      spans: detection.spans,
      timings: detection.timings,
      action,
    });
  }

  private failDetection(hash: string, action: SendAction): void {
    this.pending = null;
    if (this.mode === 'block') {
      this.deps.audit?.({ reasonCode: 'send-blocked', severity: 'critical', blocked: true });
      this.deps.hint?.('\u26D4 Send blocked \u2014 the check did not complete');
      return;
    }
    // assistive/warn are fail-open; block above is fail-closed.
    this.deps.hint?.('\u26A0 Could not check this message \u2014 sending anyway');
    this.release(hash, action);
  }

  /** Release a held send once, outside block mode (ADR 0020). */
  private release(hash: string, action: SendAction): void {
    this.pending = null;
    if (this.mode === 'block') {
      this.deps.hint?.('\u2713 Checked \u2014 press send again');
      return;
    }

    this.token = { hash, at: this.now() };
    const replayed = this.deps.replay?.(action) ?? false;
    if (!replayed) {
      this.token = null;
      this.deps.hint?.('\u2713 Checked \u2014 press send again');
    }
  }

  private hintUnprotected(): void {
    const now = this.now();
    if (now - this.lastUnprotectedHintAt < UNPROTECTED_HINT_INTERVAL_MS) return;
    this.lastUnprotectedHintAt = now;
    this.deps.hint?.('Privacy Guardrail could not find this message box \u2014 not protected');
  }
}

function snapshotsMatch(snapshot: ComposerSnapshot | null, hash: string): boolean {
  return snapshot !== null && snapshot.hash === hash && !snapshot.dirty;
}
