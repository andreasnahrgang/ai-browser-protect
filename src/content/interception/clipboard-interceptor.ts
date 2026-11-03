/**
 * Privacy Guardrail — Clipboard Interceptor (isolated coordinator)
 *
 * Drives a singleton "Replace with originals" toast. Two trigger sources:
 *
 *   1. `WRITE_INTERCEPTED` postMessages forwarded by the main-world patch
 *      (covers code paths that call `navigator.clipboard.writeText`).
 *   2. Capture + bubble-phase `copy` DOM events on `document` — the path
 *      used by Ctrl+C / right-click → Copy and by copy implementations that
 *      stage text through `clipboardData.setData(...)`. Capture gives manual
 *      selection copies a reliable selection fallback; bubble sees text that
 *      page handlers staged during the event.
 *
 * Replacement always happens here, in the isolated world. Content scripts run
 * in a separate JS world, so `navigator.clipboard.writeText` in this file is
 * the pristine browser API even when the page's own view of it is patched —
 * de-anonymised text never has to be handed back to the page to be written.
 *
 * State is intentionally minimal: the entity-map / vault snapshot is
 * provided by an injected resolver callback, keeping this module
 * decoupled from storage and easily testable.
 */

import { ClipboardToast } from '../ui/clipboard-toast';
import type { ResolveResult } from '../../shared/detection/placeholder/placeholder-resolver';
import { createLogger, fireAndForget } from '../../shared/logging';
import {
  CLIPBOARD_INTERCEPT_SOURCE,
  type WriteInterceptedMessage,
} from '../../shared/protocol/clipboard-intercept';
import type { ThemeSetting } from '../../shared/protocol/settings-types';

const logger = createLogger('PG:clipboard');

export type ResolveCallback = (text: string) => ResolveResult | Promise<ResolveResult>;

export interface ClipboardInterceptorOptions {
  /** Returns the unified resolver decision for the just-copied text.
   *  Implementations are expected to load the latest conversation
   *  entity map + identity vault, augment, and call `resolveText`. */
  resolve: ResolveCallback;
  /** Theme to render the toast in. Updated via {@link setTheme}. */
  theme?: ThemeSetting;
  /** Whether the feature is currently enabled. Updated via
   *  {@link setEnabled}. */
  enabled?: boolean;
}

/** Function that performs the actual clipboard replacement when the
 *  user clicks "Replace with originals". A rejection is reported by the
 *  toast, so the click cannot silently no-op. */
type ReplaceFn = (deAnonText: string) => void | Promise<void>;

export class ClipboardInterceptor {
  private resolve: ResolveCallback;
  private theme: ThemeSetting;
  private enabled: boolean;
  private toast: ClipboardToast | null = null;
  /** Most recent "what we just saw copied" — used to suppress duplicate
   *  triggers when both the writeText patch and the `copy` DOM event
   *  fire for one logical user action. */
  private lastSeenText: string | null = null;
  private lastSeenAt = 0;
  /** Newest copy observed. A toast whose copy has already been superseded
   *  must not fire its Replace action — the clipboard now holds newer text. */
  private copySeq = 0;
  /** Request id of the newest main-world write; see {@link handleIntercepted}. */
  private latestRequestId: string | null = null;
  private messageListener: ((event: MessageEvent) => void) | null = null;
  private copyListener: ((event: ClipboardEvent) => void) | null = null;
  private started = false;

  constructor(opts: ClipboardInterceptorOptions) {
    this.resolve = opts.resolve;
    this.theme = opts.theme ?? 'dark';
    this.enabled = opts.enabled ?? true;
  }

  start(): void {
    if (this.started) return;
    this.started = true;

    this.messageListener = (event: MessageEvent) => this.onWindowMessage(event);
    window.addEventListener('message', this.messageListener);

    this.copyListener = (event: ClipboardEvent) => this.onCopy(event);
    // Capture phase covers manual selections early; bubble phase preserves
    // support for pages that populate clipboardData in their own handlers.
    document.addEventListener('copy', this.copyListener, true);
    document.addEventListener('copy', this.copyListener, false);
  }

  stop(): void {
    if (!this.started) return;
    if (this.messageListener) window.removeEventListener('message', this.messageListener);
    if (this.copyListener) {
      document.removeEventListener('copy', this.copyListener, true);
      document.removeEventListener('copy', this.copyListener, false);
    }
    this.messageListener = null;
    this.copyListener = null;
    this.started = false;
    this.disposeToast();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.disposeToast();
  }

  setTheme(theme: ThemeSetting): void {
    this.theme = theme;
  }

  /** Trigger the toast pipeline for an arbitrary copied string. The
   *  `replace` callback is what actually performs the clipboard swap if
   *  the user clicks Replace. Public so tests can drive the coordinator
   *  without round-tripping through DOM events or postMessage. */
  async handleCopiedText(
    text: string,
    replace: ReplaceFn,
    isStale: () => boolean = () => false,
  ): Promise<void> {
    if (!this.enabled) return;
    if (!text) return;

    // Dedupe: if the same text was just observed within ~250 ms, skip.
    // Two trigger sources may fire for one user action (e.g. a button
    // that calls `writeText` AND dispatches a copy event); we only want
    // one toast per logical copy.
    const now = Date.now();
    if (this.lastSeenText === text && now - this.lastSeenAt < 250) return;
    this.lastSeenText = text;
    this.lastSeenAt = now;

    const seq = ++this.copySeq;

    let result: ResolveResult;
    try {
      result = await this.resolve(text);
    } catch (err) {
      // The toast is an offer, not a promise: a resolver failure costs this
      // copy its Replace affordance and leaves the clipboard untouched, so
      // there is nothing to tell the user. It is still logged because a page
      // gives no other sign that de-anonymisation has stopped working.
      logger.warn('Resolving copied text failed:', err);
      return;
    }
    // A newer copy landed while this one was resolving; its toast owns the UI.
    if (seq !== this.copySeq) return;
    // The session may have disabled the feature (unmet settings gate or a
    // failed activation) while the gated resolve waited; do not offer a
    // replacement after review has been switched off for the page.
    if (!this.enabled) return;
    if (result.matches.length === 0) return;

    this.disposeToast();
    this.toast = new ClipboardToast(this.theme, {
      onReplace: () => {
        if (isStale()) return;
        return replace(result.deAnonText);
      },
      onDispose: () => {
        this.toast = null;
      },
    });
    this.toast.show();
  }

  /** Native-copy path: the main-world patch reports each `writeText` call
   *  with a monotonic request id. Public so tests can drive the coordinator
   *  without a real page-world script. */
  handleIntercepted(text: string, requestId: string): Promise<void> {
    // Track the newest write so a Replace click that races a later copy is
    // dropped instead of clobbering the newer clipboard content.
    this.latestRequestId = requestId;
    return this.handleCopiedText(
      text,
      (deAnonText) => this.writeClipboard(deAnonText),
      () => this.latestRequestId !== requestId,
    );
  }

  private writeClipboard(text: string): Promise<void> {
    // A different JS world from the page, so navigator.clipboard.writeText
    // here is the unmodified browser implementation — no recursion.
    const clipboard = navigator.clipboard;
    if (!clipboard?.writeText) {
      return Promise.reject(new Error('Clipboard API unavailable'));
    }
    return clipboard.writeText(text);
  }

  private onWindowMessage(event: MessageEvent): void {
    if (event.source !== window) return;
    const data = event.data as WriteInterceptedMessage | undefined;
    if (!data || data.source !== CLIPBOARD_INTERCEPT_SOURCE) return;
    if (data.kind !== 'WRITE_INTERCEPTED') return;
    // The SOURCE marker is not a secret — any page script can post a message
    // that carries it. Only well-formed payloads may reach the resolver and
    // the clipboard write.
    if (typeof data.text !== 'string' || data.text.length === 0) return;
    if (typeof data.requestId !== 'string' || data.requestId.length === 0) return;
    void fireAndForget(
      this.handleIntercepted(data.text, data.requestId),
      'intercepted clipboard write',
      logger,
    );
  }

  private onCopy(event: ClipboardEvent): void {
    if (!this.enabled) return;
    // Prefer text already staged on the event. Fall back to the current
    // selection — needed for Ctrl+C / right-click copy paths where the
    // browser default action writes to the system clipboard after JS has
    // observed the event and does not expose that default text via
    // clipboardData.getData().
    let text = '';
    try {
      text = event.clipboardData?.getData('text/plain') ?? '';
    } catch {
      text = '';
    }
    if (!text) {
      const selection = window.getSelection?.();
      text = selection ? selection.toString() : '';
    }
    if (!text) return;

    void fireAndForget(
      this.handleCopiedText(text, (deAnonText) => this.writeClipboard(deAnonText)),
      'copied-text interception',
      logger,
    );
  }

  private disposeToast(): void {
    if (this.toast) {
      this.toast.dispose();
      this.toast = null;
    }
  }
}
