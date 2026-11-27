/**
 * Enforcement mode resolution.
 *
 * assistive: review, then allow the original on request.
 * warn:      review, but require an explicit confirmation before the original.
 * block:     review, never paste the original; the user must replace or cancel.
 */

export type EnforcementMode = 'assistive' | 'warn' | 'block';

export const ENFORCEMENT_MODES: readonly EnforcementMode[] = ['assistive', 'warn', 'block'];

const HOST_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function isEnforcementMode(value: unknown): value is EnforcementMode {
  return value === 'assistive' || value === 'warn' || value === 'block';
}

export function isValidSiteKey(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 253 && HOST_PATTERN.test(value);
}

export function normalizeSiteEnforcement(raw: unknown): Record<string, EnforcementMode> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, EnforcementMode> = {};
  for (const [host, mode] of Object.entries(raw as Record<string, unknown>)) {
    const key = host.trim().toLowerCase();
    if (isValidSiteKey(key) && isEnforcementMode(mode)) result[key] = mode;
  }
  return result;
}

/** Resolve the mode for a URL; exact hostname match, then the global mode. */
export function resolveEnforcementMode(
  url: string | undefined,
  settings: { enforcementMode?: unknown; siteEnforcement?: unknown },
): EnforcementMode {
  const fallback = isEnforcementMode(settings.enforcementMode) ? settings.enforcementMode : 'assistive';
  if (!url) return fallback;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return fallback;
  }
  const sites = normalizeSiteEnforcement(settings.siteEnforcement);
  return sites[host] ?? fallback;
}

/** A warn mode asks before pasting the original. */
export function requiresPasteConfirmation(mode: EnforcementMode): boolean {
  return mode === 'warn';
}

/** Block mode never pastes the original, regardless of confirmation. */
export function blocksOriginalPaste(mode: EnforcementMode): boolean {
  return mode === 'block';
}
