/**
 * Stable identity for the context behind a detection message.
 *
 * Request ids are caller-local, so the context that minted an id — a tab and
 * frame, or a specific extension document — is what the background and the
 * offscreen executor compare cancellations against. Tab-less senders are
 * identified by their document URL; a constant would collapse every extension
 * page into one owner.
 */
export function senderDetectionScope(sender: chrome.runtime.MessageSender): string {
  if (sender.tab) return `tab:${sender.tab.id}:${sender.frameId ?? 0}`;
  return `extension-page:${sender.url ?? sender.origin ?? 'unknown'}`;
}

/**
 * Owner scope for a detection the background starts on its own behalf, such as
 * the Local AI warmup. No caller is behind it and nothing cancels it, but a
 * forwarded request still has to name an owner.
 */
export const BACKGROUND_DETECTION_SCOPE = 'extension-page:background';
