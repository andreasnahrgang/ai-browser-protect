import type { Settings } from '../shared/protocol/settings-types';

/**
 * The supported-page URL rule: which origins count as a supported chat page.
 * The activity record and the message handler that writes it live in
 * `supported-page-activity.ts`.
 */

/**
 * True when `rawUrl` is an https page on one of the curated chat origins.
 *
 * Matching compares parsed origins rather than raw string prefixes: a prefix
 * test would accept `https://chatgpt.com.evil.example/` for the curated entry
 * `https://chatgpt.com`, and would treat a curated entry with a path as if it
 * only covered that path. Origin equality gives one rule for both the icon
 * and the Local AI activity gate.
 */
export function isSupportedPageUrl(rawUrl: string | undefined, settings: Settings): boolean {
  if (!rawUrl) return false;
  const origin = httpsOrigin(rawUrl);
  if (!origin) return false;
  return settings.curatedUrls.some((curatedUrl) => httpsOrigin(curatedUrl) === origin);
}

function httpsOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' ? parsed.origin : null;
  } catch {
    return null;
  }
}
