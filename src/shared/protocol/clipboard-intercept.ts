/**
 * The one message shape the main-world clipboard patch sends to the
 * isolated-world coordinator.
 *
 * Both sides run in different JavaScript worlds, so they cannot share a
 * runtime object — but they must agree on the wire format. webpack inlines
 * this module into each entry, so the contract has a single source while
 * each bundle stays self-contained.
 */

/** Marker that identifies a payload as coming from the clipboard patch. */
export const CLIPBOARD_INTERCEPT_SOURCE = 'pg-clipboard-intercept';

/** A copy observed by the page-world patch. */
export interface WriteInterceptedMessage {
  source: typeof CLIPBOARD_INTERCEPT_SOURCE;
  kind: 'WRITE_INTERCEPTED';
  text: string;
  requestId: string;
}
