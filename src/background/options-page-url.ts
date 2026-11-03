import { MAX_URL_LENGTH } from '../shared/protocol/constants';

/**
 * OPEN_OPTIONS_PAGE allowlist: the message's URL must be this extension's own
 * options page. The exact extension origin is resolved at call time from
 * chrome.runtime so the check stays valid across extension reloads (the
 * runtime id changes on unpacked builds).
 */
export function isAllowlistedOpenOptionsPageUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || rawUrl.length > MAX_URL_LENGTH || rawUrl.length === 0) {
    return false;
  }
  if (typeof chrome === 'undefined' || !chrome.runtime?.getURL) return false;
  try {
    const optionsPage = new URL(chrome.runtime.getURL('/options/options.html'));
    // Normalize away a possible double leading slash (getURL called with an
    // absolute path, or mocked URLs that concatenate the runtime origin by
    // simple string interpolation).
    const normalizedPath = (p: string): string => `/${p.replace(/^\/+/, '')}`;
    const requested = new URL(rawUrl);
    return (
      requested.protocol === optionsPage.protocol &&
      requested.host === optionsPage.host &&
      normalizedPath(requested.pathname) === normalizedPath(optionsPage.pathname)
    );
  } catch {
    return false;
  }
}
