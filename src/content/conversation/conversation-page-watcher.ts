import { CONVERSATION_URL_POLL_MS, RESPONSE_DEBOUNCE_MS } from '../constants';

/** Strip query and hash so a URL change is a conversation change, not a scroll. */
export function normalizeConversationUrl(href: string): string {
  return href.split('?')[0].split('#')[0];
}

/**
 * Keep `currentUrl()` in step with same-document navigation.
 *
 * Content scripts run in an isolated world, so patching `history.pushState`
 * here would never observe the page's own calls. Polling the URL is the
 * dependable option; `popstate` is added so back/forward registers at once.
 */
export function watchConversationUrl(
  currentUrl: () => string,
  onChange: (next: string) => void,
): void {
  const check = (): void => {
    const next = normalizeConversationUrl(window.location.href);
    if (next === currentUrl()) return;
    onChange(next);
  };

  window.addEventListener('popstate', check);
  window.setInterval(check, CONVERSATION_URL_POLL_MS);
}

/**
 * Watch the whole page rather than the adapter's reply elements.
 *
 * Filing and observation must keep working when the reply selectors rot, so
 * neither may be driven by them. `document.body` is coarse; the debounce and
 * the early exits in the scan are what make it affordable.
 */
export function watchTranscript(scan: () => void): void {
  let timer: number | null = null;
  const schedule = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      scan();
    }, RESPONSE_DEBOUNCE_MS);
  };

  new MutationObserver(schedule).observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  schedule();
}
